'use client';

import { type Dispatch, type SetStateAction, useCallback, useMemo, useState } from 'react';

import type { PhotoInput } from '@/features/photo-editor/engine/load-photo';
import { type FrameTemplateOption } from '@/features/photo-template/components/FramePhotoDialog';
import {
  templateCanvasSize,
  templateDefaultFit,
} from '@/features/photo-template/document/dispatch';
import {
  type TemplateSource,
  useReadyTemplate,
} from '@/features/photo-template/hooks/useReadyTemplate';
import { useTemplateFonts } from '@/features/photo-template/hooks/useTemplateFonts';
import { renderFrameUploadJpeg } from '@/features/photo-template/lib/frame-photo';
import { defaultFraming } from '@/features/photo-template/lib/framing';
import { canvasToUploadJpeg } from '@/features/photo-template/lib/render';
import { updatePhoto, uploadFramedPhoto, uploadPhoto } from '@/shared/api/admin-photo';
import { publicUploadUrl, uploadImageUrl } from '@/shared/lib/public-upload-url';

import type { PhotoProjectFormPhoto } from '../photo-project-form-page.types';
import { makeFramePreviewUrl } from '../photo-project-form-page.utils';

/** Фото, которое открыто в редакторе обработки. */
export type PhotoEditTarget = {
  photoId: string;
  /** Исходник для редактора: файл в памяти или адрес на сервере */
  input: PhotoInput;
  /** Фото вставлено в рамку: после обработки кадр пересоберётся тем же шаблоном */
  framed: boolean;
  templateId: string | null;
};

export interface UsePhotoEditInFormOptions {
  projectId?: string;
  getPhoto: (photoId: string) => PhotoProjectFormPhoto | undefined;
  setPhotos: Dispatch<SetStateAction<PhotoProjectFormPhoto[]>>;
  /** Шаблоны, доступные для вставки: ими пересобирается кадр обработанного фото */
  dialogTemplates: readonly FrameTemplateOption[];
  showMessage: (type: 'success' | 'error', text: string) => void;
}

function fileNameFromUrl(url: string): string {
  const last = url.split('?')[0].split('#')[0].split('/').pop() ?? '';
  try {
    return decodeURIComponent(last) || 'photo';
  } catch {
    return last || 'photo';
  }
}

/** Чем редактору пользоваться: файл в памяти, оригинал с сервера или само фото без рамки. */
function photoEditInput(photo: PhotoProjectFormPhoto): PhotoInput | null {
  if (photo.file) return { file: photo.file, name: photo.file.name };
  const framed = Boolean(photo.framing);
  const url = framed ? publicUploadUrl(photo.originalImageUrl) : publicUploadUrl(photo.imageUrl);
  return url ? { url, name: fileNameFromUrl(url) } : null;
}

/**
 * Обработка готового фото объекта в редакторе: открывает редактор для одного снимка
 * и заменяет фото обработанным — в рамке кадр пересобирается тем же шаблоном.
 */
export function usePhotoEditInForm({
  projectId,
  getPhoto,
  setPhotos,
  dialogTemplates,
  showMessage,
}: UsePhotoEditInFormOptions) {
  const [editTarget, setEditTarget] = useState<PhotoEditTarget | null>(null);
  const fonts = useTemplateFonts();

  // шаблон рамки обрабатываемого фото: им пересоберётся кадр.
  // Шаблон фото недоступен (выключен, удалён) — как в «Подогнать кадр», берём первый доступный.
  const frameSource = useMemo<TemplateSource | null>(() => {
    if (!editTarget?.framed) return null;
    return (
      dialogTemplates.find((item) => item.id === editTarget.templateId) ??
      dialogTemplates[0] ??
      null
    );
  }, [editTarget, dialogTemplates]);
  const frame = useReadyTemplate(frameSource, fonts.files);

  const canEditPhoto = useCallback(
    (photo: PhotoProjectFormPhoto) => photo.state === 'ready' && photoEditInput(photo) !== null,
    []
  );

  const openEditDialog = useCallback(
    (photoId: string) => {
      const photo = getPhoto(photoId);
      if (!photo) return;
      const input = photoEditInput(photo);
      if (!input) return;
      setEditTarget({
        photoId,
        input,
        framed: Boolean(photo.framing),
        templateId: photo.templateId ?? null,
      });
    },
    [getPhoto]
  );

  const closeEditDialog = useCallback(() => setEditTarget(null), []);

  /**
   * Обработанный снимок заменяет фото. В рамке кадр пересобирается тем же шаблоном:
   * положение снимка в нём сохраняется, пока не менялись кадр (обрезка, поворот).
   * Ошибки показывает редактор — окно остаётся открытым, правки не теряются.
   */
  const handleEditApply = async (
    render: () => HTMLCanvasElement,
    geometryChanged: boolean
  ): Promise<void> => {
    const target = editTarget;
    const photo = target ? getPhoto(target.photoId) : undefined;
    if (!target || !photo) return;
    const canvas = render();
    // оригиналом хранится обработанный снимок: «Подогнать кадр» дальше работает уже с ним
    const original = new File([await canvasToUploadJpeg(canvas)], 'photo-edited.jpg', {
      type: 'image/jpeg',
    });

    if (photo.framing) {
      const template = frame.status === 'ready' ? frame.template : null;
      if (!template) {
        throw new Error(
          frame.status === 'error'
            ? `Шаблон рамки не загрузился: ${frame.message}`
            : 'Шаблон рамки ещё загружается — повторите через несколько секунд'
        );
      }
      // после обрезки или поворота прежнее положение снимка в рамке ни о чём не говорит
      const size = templateCanvasSize(template.config);
      const framing = geometryChanged
        ? defaultFraming(size.width, size.height, templateDefaultFit(template.config))
        : photo.framing;
      const templateId = frameSource?.id ?? null;
      const job = { template, photo: canvas, framing };
      const previewUrl = makeFramePreviewUrl(job);
      // прежний кадр передаём серверу: у сохранённого фото его удалит updatePhoto после смены адреса
      const uploaded = await uploadFramedPhoto({
        framed: await renderFrameUploadJpeg(job),
        original,
        framing,
        replaceUrl: photo.imageUrl,
      });
      const next = {
        imageUrl: uploaded.imageUrl,
        originalImageUrl: uploaded.originalImageUrl,
        framing,
        templateId,
        previewUrl,
        file: undefined,
      };
      if (!photo.pending && projectId) {
        await updatePhoto(photo.id, {
          imageUrl: uploaded.imageUrl,
          originalImageUrl: uploaded.originalImageUrl ?? undefined,
          framing,
          templateId: templateId ?? undefined,
        });
      }
      setPhotos((prev) => prev.map((item) => (item.id === photo.id ? { ...item, ...next } : item)));
      showMessage(
        'success',
        geometryChanged
          ? 'Фото обработано. Кадр менялся — подгоните положение снимка кнопкой «Подогнать кадр»'
          : 'Фото обработано'
      );
    } else {
      const { imageUrl } = await uploadPhoto(original);
      const next = { imageUrl, previewUrl: uploadImageUrl(imageUrl, 480), file: undefined };
      if (!photo.pending && projectId) await updatePhoto(photo.id, { imageUrl });
      setPhotos((prev) => prev.map((item) => (item.id === photo.id ? { ...item, ...next } : item)));
      showMessage('success', 'Фото обработано');
    }
    setEditTarget(null);
  };

  return {
    editTarget,
    /** Шаблоны для показа «В рамке» и формата кадра в редакторе */
    editFrames: dialogTemplates,
    canEditPhoto,
    openEditDialog,
    closeEditDialog,
    handleEditApply,
  };
}

export type PhotoEditInFormModel = ReturnType<typeof usePhotoEditInForm>;
