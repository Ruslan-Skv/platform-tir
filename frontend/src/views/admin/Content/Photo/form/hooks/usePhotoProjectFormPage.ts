'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

import {
  type FrameApplyInput,
  type FrameTemplateOption,
} from '@/features/photo-template/components/FramePhotoDialog';
import {
  templateCanvasSize,
  templateDefaultFit,
} from '@/features/photo-template/document/dispatch';
import {
  type TemplateSource,
  toErrorMessage,
  useReadyTemplate,
} from '@/features/photo-template/hooks/useReadyTemplate';
import { useTemplateFonts } from '@/features/photo-template/hooks/useTemplateFonts';
import {
  type FramedPhotoJob,
  renderFrameUploadJpeg,
} from '@/features/photo-template/lib/frame-photo';
import { defaultFraming, normalizeFraming } from '@/features/photo-template/lib/framing';
import { loadImageElement, loadImageFromFile } from '@/features/photo-template/lib/images';
import type { AnyReadyTemplate } from '@/features/photo-template/lib/load-template';
import { createPskPresetConfig } from '@/features/photo-template/lib/photo-template-psk-preset';
import type {
  AdminPhotoCategory,
  AdminPhotoProject,
  AdminPhotoTemplate,
  CreatePhotoBatchItem,
  PhotoDisplayMode,
} from '@/shared/api/admin-photo';
import {
  createPhotoProject,
  createPhotos,
  deletePhoto,
  getAdminPhotoCategories,
  getAdminProject,
  getPhotoTemplates,
  updatePhoto,
  updatePhotoProject,
  uploadFramedPhoto,
  uploadPhoto,
} from '@/shared/api/admin-photo';
import type { PhotoFraming } from '@/shared/api/photo';
import { publicUploadUrl, uploadImageUrl } from '@/shared/lib/public-upload-url';

import type {
  PhotoProjectFormPageMessage,
  PhotoProjectFormPhoto,
} from '../photo-project-form-page.types';
import {
  fromDatetimeLocalToIso,
  makeFramePreviewUrl,
  toDatetimeLocalValue,
} from '../photo-project-form-page.utils';
import { usePhotoEditInForm } from './usePhotoEditInForm';

export type UsePhotoProjectFormPageOptions = {
  projectId?: string;
};

/** Состояние диалога подгонки кадра. */
export type PhotoFrameDialogState = {
  photoId: string;
  /** Оригинал в полном разрешении: файл из памяти или оригинал с сервера */
  photoSrc: string;
  /** Уменьшенная серверная копия для превью; для локального файла — null */
  previewSrc: string | null;
  framing: PhotoFraming;
  /** Шаблон, в который вставлено фото */
  templateId: string | null;
  /** photoSrc создан как object URL из локального файла — освобождаем при закрытии */
  ownsPhotoSrc: boolean;
};

export type TemplateLibraryStatus = 'loading' | 'ready' | 'error';

/** Значение селектора шаблона: рамка не применяется. */
export const NO_FRAME_VALUE = '';
/** Значение селектора для фирменного макета, когда в библиотеке нет ни одного шаблона. */
export const PSK_FALLBACK_VALUE = '__psk__';

/** Выбранный шаблон помним во вкладке: следующий объект грузится в ту же рамку. */
const TEMPLATE_STORAGE_KEY = 'photo-project-form.template-id';

/** Когда в библиотеке нет ни одного шаблона, работает фирменный макет — как до библиотеки. */
const PSK_FALLBACK_NAME = 'Фирменный макет ПСК';

function createPendingId(): string {
  return `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toBatchItem(photo: PhotoProjectFormPhoto): CreatePhotoBatchItem {
  return {
    imageUrl: photo.imageUrl,
    originalImageUrl: photo.originalImageUrl ?? undefined,
    framing: photo.framing ?? undefined,
    templateId: photo.templateId ?? undefined,
  };
}

function readStoredTemplateId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(TEMPLATE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeTemplateId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (id === NO_FRAME_VALUE) window.sessionStorage.removeItem(TEMPLATE_STORAGE_KEY);
    else window.sessionStorage.setItem(TEMPLATE_STORAGE_KEY, id);
  } catch {
    // хранилище недоступно (приватный режим) — просто не запомним выбор
  }
}

export function usePhotoProjectFormPage({ projectId }: UsePhotoProjectFormPageOptions) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [categories, setCategories] = useState<AdminPhotoCategory[]>([]);
  const [project, setProject] = useState<AdminPhotoProject | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [displayMode, setDisplayMode] = useState<PhotoDisplayMode>('grid');
  const [displayModeMobile, setDisplayModeMobile] = useState<PhotoDisplayMode>('grid');
  const [publishedAtLocal, setPublishedAtLocal] = useState(() =>
    toDatetimeLocalValue(new Date().toISOString())
  );
  const [photos, setPhotos] = useState<PhotoProjectFormPhoto[]>([]);
  const [loading, setLoading] = useState(Boolean(projectId));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<PhotoProjectFormPageMessage | null>(null);
  const [frameDialog, setFrameDialog] = useState<PhotoFrameDialogState | null>(null);
  const frameDialogRef = useRef<PhotoFrameDialogState | null>(null);
  frameDialogRef.current = frameDialog;

  // ——— шаблоны рамки ———
  const [templates, setTemplates] = useState<AdminPhotoTemplate[]>([]);
  const [templatesStatus, setTemplatesStatus] = useState<TemplateLibraryStatus>('loading');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(NO_FRAME_VALUE);
  const fonts = useTemplateFonts();

  const enabledTemplates = useMemo(
    () => templates.filter((template) => template.isEnabled),
    [templates]
  );
  const libraryEmpty = templatesStatus === 'ready' && templates.length === 0;

  /** Фирменный макет как запасной шаблон без id — пока в библиотеке ничего нет. */
  const pskFallback = useMemo<FrameTemplateOption>(
    () => ({ id: null, name: PSK_FALLBACK_NAME, document: createPskPresetConfig() }),
    []
  );

  /** Что можно выбрать в диалоге подгонки: доступные шаблоны или один фирменный макет. */
  const dialogTemplates = useMemo<readonly FrameTemplateOption[]>(
    () =>
      libraryEmpty
        ? [pskFallback]
        : enabledTemplates.map((template) => ({
            id: template.id,
            name: template.name,
            document: template.document,
          })),
    [libraryEmpty, pskFallback, enabledTemplates]
  );

  const templateOptions = useMemo(
    () => [
      { value: NO_FRAME_VALUE, label: 'Без рамки' },
      ...(libraryEmpty
        ? [{ value: PSK_FALLBACK_VALUE, label: PSK_FALLBACK_NAME }]
        : enabledTemplates.map((template) => ({ value: template.id, label: template.name }))),
    ],
    [libraryEmpty, enabledTemplates]
  );

  const loadTemplates = useCallback(async () => {
    setTemplatesStatus('loading');
    try {
      setTemplates(await getPhotoTemplates());
      setTemplatesStatus('ready');
    } catch {
      setTemplatesStatus('error');
    }
  }, []);

  const showMessage = useCallback((type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3000);
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const data = await getAdminPhotoCategories();
      setCategories(data);
      if (data.length > 0) {
        setCategoryId((prev) => prev || data[0].id);
      }
    } catch {
      showMessage('error', 'Ошибка загрузки категорий');
    }
  }, [showMessage]);

  const loadProject = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const data = await getAdminProject(projectId);
      setProject(data);
      setCategoryId(data.categoryId);
      setTitle(data.title);
      setDescription(data.description ?? '');
      setDisplayMode(data.displayMode);
      setDisplayModeMobile(data.displayModeMobile ?? data.displayMode);
      setPublishedAtLocal(toDatetimeLocalValue(data.publishedAt ?? data.createdAt));
      setPhotos(
        data.photos.map((photo) => ({
          id: photo.id,
          imageUrl: photo.imageUrl,
          previewUrl: uploadImageUrl(photo.imageUrl, 480),
          framing: normalizeFraming(photo.framing, { width: 0, height: 0 }),
          originalImageUrl: photo.originalImageUrl ?? null,
          templateId: photo.templateId ?? null,
          state: 'ready' as const,
        }))
      );
    } catch {
      showMessage('error', 'Ошибка загрузки объекта');
    } finally {
      setLoading(false);
    }
  }, [projectId, showMessage]);

  useEffect(() => {
    void loadCategories();
    void loadTemplates();
  }, [loadCategories, loadTemplates]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  // при размонтировании освобождаем object URL открытого диалога
  useEffect(
    () => () => {
      const dialog = frameDialogRef.current;
      if (dialog?.ownsPhotoSrc) URL.revokeObjectURL(dialog.photoSrc);
    },
    []
  );

  // выбор шаблона: прошлый выбор → основной → первый доступный; «без рамки» не подменяем
  useEffect(() => {
    if (templatesStatus !== 'ready') return;
    setSelectedTemplateId((prev) => {
      if (libraryEmpty) return prev === NO_FRAME_VALUE ? prev : PSK_FALLBACK_VALUE;
      const available = (id: string) => enabledTemplates.some((template) => template.id === id);
      if (prev === NO_FRAME_VALUE || available(prev)) return prev;
      const remembered = readStoredTemplateId();
      if (remembered && available(remembered)) return remembered;
      return enabledTemplates.find((template) => template.isDefault)?.id ?? NO_FRAME_VALUE;
    });
  }, [templatesStatus, enabledTemplates, libraryEmpty]);

  const selectTemplate = (id: string) => {
    setSelectedTemplateId(id);
    // фирменный макет — не выбор из библиотеки, запоминать нечего
    if (id !== PSK_FALLBACK_VALUE) storeTemplateId(id);
  };

  /** Шаблон, в который встанут новые фото. */
  const uploadSource = useMemo<TemplateSource | null>(() => {
    if (selectedTemplateId === NO_FRAME_VALUE) return null;
    if (selectedTemplateId === PSK_FALLBACK_VALUE) return libraryEmpty ? pskFallback : null;
    const template = enabledTemplates.find((item) => item.id === selectedTemplateId);
    return template ? { id: template.id, name: template.name, document: template.document } : null;
  }, [selectedTemplateId, libraryEmpty, pskFallback, enabledTemplates]);

  const getPhoto = useCallback(
    (photoId: string) => photos.find((item) => item.id === photoId),
    [photos]
  );
  const photoEdit = usePhotoEditInForm({
    projectId,
    getPhoto,
    setPhotos,
    dialogTemplates,
    showMessage,
  });

  const template = useReadyTemplate(uploadSource, fonts.files);

  const readyTemplate = template.status === 'ready' ? template.template : null;
  const frameSelected = uploadSource !== null;
  const selectedTemplateName = uploadSource?.name ?? '';
  const selectedTemplate = enabledTemplates.find((item) => item.id === selectedTemplateId);

  const handleSave = async () => {
    if (!title.trim()) {
      showMessage('error', 'Введите название объекта');
      return;
    }
    if (!categoryId) {
      showMessage('error', 'Выберите категорию');
      return;
    }
    if (photos.some((photo) => photo.state === 'processing')) {
      showMessage('error', 'Дождитесь окончания обработки фото');
      return;
    }
    setSaving(true);
    try {
      let publishedAtIso: string;
      try {
        publishedAtIso = fromDatetimeLocalToIso(publishedAtLocal);
      } catch (err) {
        showMessage('error', err instanceof Error ? err.message : 'Некорректная дата публикации');
        setSaving(false);
        return;
      }
      if (projectId) {
        await updatePhotoProject(projectId, {
          categoryId,
          title: title.trim(),
          description: description.trim() || undefined,
          displayMode,
          displayModeMobile,
          publishedAt: publishedAtIso,
        });
        showMessage('success', 'Объект обновлён');
      } else {
        const created = await createPhotoProject({
          categoryId,
          title: title.trim(),
          description: description.trim() || undefined,
          displayMode,
          displayModeMobile,
          publishedAt: publishedAtIso,
        });
        showMessage('success', 'Объект создан');
        const readyPhotos = photos.filter((photo) => photo.imageUrl !== '');
        if (readyPhotos.length > 0) {
          await createPhotos(created.id, readyPhotos.map(toBatchItem));
        }
        router.push(`/admin/content/photo/projects/${created.id}/edit`);
        return;
      }
    } catch (e) {
      showMessage('error', e instanceof Error ? e.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  /** Прежний путь — без рамки, когда шаблон не выбран. */
  const uploadWithoutFrame = async (files: File[]) => {
    const urls: string[] = [];
    for (const file of files) {
      const { imageUrl } = await uploadPhoto(file);
      urls.push(imageUrl);
    }
    if (!projectId) {
      setPhotos((prev) => [
        ...prev,
        ...urls.map((imageUrl) => ({
          id: createPendingId(),
          imageUrl,
          previewUrl: uploadImageUrl(imageUrl, 480),
        })),
      ]);
      return;
    }
    await createPhotos(projectId, urls);
    await loadProject();
  };

  /** Каждое фото сразу вставляется в рамку: кадр собирается в браузере и грузится парой с оригиналом. */
  const uploadWithFrame = async (
    files: File[],
    ready: AnyReadyTemplate,
    templateId: string | null
  ) => {
    // у кадра сохраняем размер всего холста: по нему публичная страница понимает пропорцию плитки
    const size = templateCanvasSize(ready.config);
    const fit = templateDefaultFit(ready.config);
    const attached: PhotoProjectFormPhoto[] = [];
    let failed = 0;

    for (const file of files) {
      const id = createPendingId();
      const framing = defaultFraming(size.width, size.height, fit);
      const base: PhotoProjectFormPhoto = {
        id,
        imageUrl: '',
        previewUrl: '',
        framing,
        templateId,
        pending: true,
      };
      try {
        const loaded = await loadImageFromFile(file);
        // превью делаем сами — object URL больше не нужен
        URL.revokeObjectURL(loaded.objectUrl);
        const job: FramedPhotoJob = { template: ready, photo: loaded.image, framing };
        const previewUrl = makeFramePreviewUrl(job);
        setPhotos((prev) => [...prev, { ...base, previewUrl, state: 'processing' }]);

        const blob = await renderFrameUploadJpeg(job);
        const uploaded = await uploadFramedPhoto({ framed: blob, original: file, framing });
        const done: PhotoProjectFormPhoto = {
          ...base,
          imageUrl: uploaded.imageUrl,
          originalImageUrl: uploaded.originalImageUrl,
          previewUrl,
          file,
          state: 'ready',
        };
        attached.push(done);
        setPhotos((prev) => prev.map((photo) => (photo.id === id ? done : photo)));
      } catch (error) {
        failed += 1;
        setPhotos((prev) => [
          ...prev,
          { ...base, state: 'error', error: toErrorMessage(error, 'Ошибка обработки фото') },
        ]);
      }
    }

    if (projectId && attached.length > 0) {
      await createPhotos(projectId, attached.map(toBatchItem));
      await loadProject();
    }

    if (failed > 0) {
      showMessage('error', `Не удалось вставить в рамку: ${failed} из ${files.length}`);
    } else {
      showMessage('success', `Вставлено в рамку: ${files.length}`);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploading(true);
    try {
      if (!frameSelected) {
        await uploadWithoutFrame(files);
        showMessage('success', `Загружено ${files.length} фото`);
        return;
      }
      // шаблон выбран, но не готов — не отдаём фото молча без рамки
      if (template.status === 'loading' || template.status === 'idle') {
        showMessage('error', 'Шаблон рамки ещё загружается — повторите через несколько секунд');
        return;
      }
      if (template.status === 'error' || !readyTemplate) {
        showMessage(
          'error',
          `Шаблон рамки не загрузился: ${template.status === 'error' ? template.message : 'неизвестная ошибка'}. Выберите другой шаблон или «Без рамки».`
        );
        return;
      }
      await uploadWithFrame(files, readyTemplate, selectedTemplate?.id ?? null);
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePhoto = async (photoId: string) => {
    if (photoId.startsWith('temp-') || photoId.startsWith('new-')) {
      setPhotos((prev) => prev.filter((photo) => photo.id !== photoId));
      return;
    }
    try {
      await deletePhoto(photoId);
      setPhotos((prev) => prev.filter((photo) => photo.id !== photoId));
      showMessage('success', 'Фото удалено');
    } catch {
      showMessage('error', 'Ошибка удаления');
    }
  };

  const openFrameDialog = (photoId: string) => {
    const photo = photos.find((item) => item.id === photoId);
    if (!photo?.framing) return;
    const fromFile = photo.file ?? null;
    const photoSrc = fromFile
      ? URL.createObjectURL(fromFile)
      : publicUploadUrl(photo.originalImageUrl ?? '');
    if (!photoSrc) return;
    setFrameDialog({
      photoId,
      photoSrc,
      previewSrc: fromFile ? null : uploadImageUrl(photo.originalImageUrl, 1600),
      framing: photo.framing,
      templateId: photo.templateId ?? null,
      ownsPhotoSrc: fromFile !== null,
    });
  };

  const closeFrameDialog = () => {
    if (frameDialog?.ownsPhotoSrc) URL.revokeObjectURL(frameDialog.photoSrc);
    setFrameDialog(null);
  };

  /** Новый кадр: собираем заново — тем шаблоном, что выбран в диалоге — и заменяем готовый файл. */
  const handleFrameApply = async ({
    framing,
    template: frameTemplate,
    templateId,
  }: FrameApplyInput) => {
    const dialog = frameDialog;
    if (!dialog) return;
    const photo = photos.find((item) => item.id === dialog.photoId);
    if (!photo) return;

    const loaded = photo.file
      ? await loadImageFromFile(photo.file)
      : { image: await loadImageElement(dialog.photoSrc), objectUrl: null };
    try {
      const job: FramedPhotoJob = { template: frameTemplate, photo: loaded.image, framing };
      const blob = await renderFrameUploadJpeg(job);
      const previewUrl = makeFramePreviewUrl(job);
      // прежний кадр передаём серверу: пока фото не записано в базе, старый файл уже никому не нужен;
      // у сохранённого его удалит updatePhoto после смены адреса
      const { imageUrl } = await uploadFramedPhoto({
        framed: blob,
        original: null,
        framing,
        replaceUrl: photo.imageUrl,
      });
      const next = { imageUrl, framing, templateId, previewUrl };
      if (!photo.pending && projectId) {
        await updatePhoto(photo.id, { imageUrl, framing, templateId });
      }
      setPhotos((prev) => prev.map((item) => (item.id === photo.id ? { ...item, ...next } : item)));
    } finally {
      if (loaded.objectUrl) URL.revokeObjectURL(loaded.objectUrl);
    }
  };

  return {
    projectId,
    project,
    categories,
    categoryId,
    setCategoryId,
    title,
    setTitle,
    description,
    setDescription,
    displayMode,
    setDisplayMode,
    displayModeMobile,
    setDisplayModeMobile,
    publishedAtLocal,
    setPublishedAtLocal,
    photos,
    loading,
    saving,
    uploading,
    message,
    fileInputRef,
    // шаблон рамки при загрузке
    templatesStatus,
    retryTemplates: loadTemplates,
    templateOptions,
    selectedTemplateId,
    selectTemplate,
    frameSelected,
    selectedTemplateName,
    /** id выбранного шаблона для ссылки на редактор; null — фирменный макет или «без рамки» */
    selectedTemplateEditorId: selectedTemplate?.id ?? null,
    templateStatus: template.status,
    templateError: template.status === 'error' ? template.message : null,
    retryTemplate: template.reload,
    // подгонка кадра
    frameDialog,
    dialogTemplates,
    openFrameDialog,
    closeFrameDialog,
    handleFrameApply,
    // обработка готового фото в редакторе
    editTarget: photoEdit.editTarget,
    editFrames: photoEdit.editFrames,
    canEditPhoto: photoEdit.canEditPhoto,
    openEditDialog: photoEdit.openEditDialog,
    closeEditDialog: photoEdit.closeEditDialog,
    handleEditApply: photoEdit.handleEditApply,
    handleSave,
    handleFileSelect,
    handleRemovePhoto,
  };
}

export type PhotoProjectFormPageModel = ReturnType<typeof usePhotoProjectFormPage>;
