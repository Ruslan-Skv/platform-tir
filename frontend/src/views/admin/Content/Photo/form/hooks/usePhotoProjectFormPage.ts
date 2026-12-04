'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

import {
  toErrorMessage,
  useReadyPhotoTemplate,
} from '@/features/photo-template/hooks/useReadyPhotoTemplate';
import {
  type FramedPhotoJob,
  renderFramePreview,
  renderFrameUploadJpeg,
} from '@/features/photo-template/lib/frame-photo';
import { defaultFraming, normalizeFraming } from '@/features/photo-template/lib/framing';
import { loadImageElement, loadImageFromFile } from '@/features/photo-template/lib/images';
import type { ReadyPhotoTemplate } from '@/features/photo-template/lib/load-template';
import type {
  AdminPhotoCategory,
  AdminPhotoProject,
  CreatePhotoBatchItem,
  PhotoDisplayMode,
} from '@/shared/api/admin-photo';
import {
  createPhotoProject,
  createPhotos,
  deletePhoto,
  getAdminPhotoCategories,
  getAdminProject,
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
import { fromDatetimeLocalToIso, toDatetimeLocalValue } from '../photo-project-form-page.utils';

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
  /** photoSrc создан как object URL из локального файла — освобождаем при закрытии */
  ownsPhotoSrc: boolean;
};

/** Высота превью кадра в сетке формы: хватает для миниатюр, весит десятки килобайт. */
const GRID_PREVIEW_HEIGHT = 640;

function createPendingId(): string {
  return `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makePreviewUrl(job: FramedPhotoJob): string {
  return renderFramePreview(job, { maxHeight: GRID_PREVIEW_HEIGHT }).toDataURL('image/jpeg', 0.82);
}

function toBatchItem(photo: PhotoProjectFormPhoto): CreatePhotoBatchItem {
  return {
    imageUrl: photo.imageUrl,
    originalImageUrl: photo.originalImageUrl ?? undefined,
    framing: photo.framing ?? undefined,
  };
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
  const template = useReadyPhotoTemplate();
  const [frameDialog, setFrameDialog] = useState<PhotoFrameDialogState | null>(null);
  const frameDialogRef = useRef<PhotoFrameDialogState | null>(null);
  frameDialogRef.current = frameDialog;

  const readyTemplate = template.status === 'ready' ? template.template : null;
  const framingEnabled = readyTemplate !== null && readyTemplate.config.enabled;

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
  }, [loadCategories]);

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

  /** Прежний путь — без рамки, когда шаблон выключен. */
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
  const uploadWithFrame = async (files: File[], ready: ReadyPhotoTemplate) => {
    const size = ready.config.image;
    const attached: PhotoProjectFormPhoto[] = [];
    let failed = 0;

    for (const file of files) {
      const id = createPendingId();
      const framing = defaultFraming(size.width, size.height, ready.config.photoWindow.fit);
      const base: PhotoProjectFormPhoto = {
        id,
        imageUrl: '',
        previewUrl: '',
        framing,
        pending: true,
      };
      try {
        const loaded = await loadImageFromFile(file);
        // превью делаем сами — object URL больше не нужен
        URL.revokeObjectURL(loaded.objectUrl);
        const job: FramedPhotoJob = { template: ready, photo: loaded.image, framing };
        const previewUrl = makePreviewUrl(job);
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

    // шаблон включён, но не готов — не отдаём фото молча без рамки
    if (template.status === 'loading') {
      showMessage('error', 'Шаблон рамки ещё загружается — повторите через несколько секунд');
      return;
    }
    if (template.status === 'error') {
      showMessage('error', `Шаблон рамки не загрузился: ${template.message}`);
      return;
    }

    setUploading(true);
    try {
      if (readyTemplate && readyTemplate.config.enabled) {
        await uploadWithFrame(files, readyTemplate);
      } else {
        await uploadWithoutFrame(files);
        showMessage('success', `Загружено ${files.length} фото`);
      }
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
      ownsPhotoSrc: fromFile !== null,
    });
  };

  const closeFrameDialog = () => {
    if (frameDialog?.ownsPhotoSrc) URL.revokeObjectURL(frameDialog.photoSrc);
    setFrameDialog(null);
  };

  /** Новый кадр: собираем заново и заменяем готовый файл; оригинал на сервере уже лежит. */
  const handleFrameApply = async (framing: PhotoFraming) => {
    const dialog = frameDialog;
    if (!dialog || !readyTemplate) return;
    const photo = photos.find((item) => item.id === dialog.photoId);
    if (!photo) return;

    const loaded = photo.file
      ? await loadImageFromFile(photo.file)
      : { image: await loadImageElement(dialog.photoSrc), objectUrl: null };
    try {
      const job: FramedPhotoJob = { template: readyTemplate, photo: loaded.image, framing };
      const blob = await renderFrameUploadJpeg(job);
      const previewUrl = makePreviewUrl(job);
      // прежний кадр передаём серверу: пока фото не записано в базе, старый файл уже никому не нужен;
      // у сохранённого его удалит updatePhoto после смены адреса
      const { imageUrl } = await uploadFramedPhoto({
        framed: blob,
        original: null,
        framing,
        replaceUrl: photo.imageUrl,
      });
      if (photo.pending || !projectId) {
        setPhotos((prev) =>
          prev.map((item) =>
            item.id === photo.id ? { ...item, imageUrl, framing, previewUrl } : item
          )
        );
      } else {
        await updatePhoto(photo.id, { imageUrl, framing });
        setPhotos((prev) =>
          prev.map((item) =>
            item.id === photo.id ? { ...item, imageUrl, framing, previewUrl } : item
          )
        );
      }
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
    // шаблон рамки
    templateStatus: template.status,
    templateError: template.status === 'error' ? template.message : null,
    framingEnabled,
    retryTemplate: template.reload,
    frameDialog,
    framingDialogTemplate: readyTemplate,
    openFrameDialog,
    closeFrameDialog,
    handleFrameApply,
    handleSave,
    handleFileSelect,
    handleRemovePhoto,
  };
}

export type PhotoProjectFormPageModel = ReturnType<typeof usePhotoProjectFormPage>;
