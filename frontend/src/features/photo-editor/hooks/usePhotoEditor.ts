'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { canRedo, canUndo, createHistory } from '@/features/photo-template/editor/history';
import { createTemplateId } from '@/features/photo-template/lib/photo-template-config';
import { isLetterKey } from '@/shared/lib/keyboard';

import { type SeriesCopyOptions, copySeriesSettings } from '../engine/copy-settings';
import {
  cropFormatPhotoEdit,
  currentCropFormat,
  flipPhotoEdit,
  isPhotoEdited,
  photoEditEquals,
  rotatePhotoEdit,
  straightenPhotoEdit,
} from '../engine/edit-operations';
import { type PhotoInput, loadEditorPhoto, loadLogo, photoInputError } from '../engine/load-photo';
import {
  type EditedPhoto,
  commitDraft,
  currentEdit,
  pushEdit,
  redoEdit,
  undoEdit,
  withDraft,
  withEdit,
} from '../engine/photo-history';
import {
  DEFAULT_PHOTO_EDIT,
  createBlurStroke,
  createLogoOverlay,
  createTextOverlay,
} from '../model/photo-edit.defaults';
import type {
  CropFormatId,
  OverlayItem,
  PhotoEdit,
  PhotoTone,
  RelativeRect,
} from '../model/photo-edit.types';
import { TONE_PRESETS, type TonePresetId } from '../model/presets';

/** Картинка логотипа для надписи: PNG-data URL и её пропорции */
export interface LogoImage {
  src: string;
  aspect: number;
}

/** Снимок серии с его текущими правками — так серию передают в экспорт и отправку */
export interface SeriesItem {
  photo: EditorPhoto;
  edit: PhotoEdit;
}

/** Снимок серии с историей правок */
export interface EditorPhoto extends EditedPhoto<PhotoEdit> {
  id: string;
  name: string;
  source: HTMLImageElement;
  width: number;
  height: number;
  preview: HTMLImageElement;
  previewUrl: string;
  /** Временные адреса, которые отпускаются вместе с фото */
  objectUrls: string[];
}

/** Правки, которые видны на превью прямо сейчас */
export function photoEditOf(photo: EditorPhoto): PhotoEdit {
  return currentEdit(photo);
}

function toEditorPhoto(loaded: Awaited<ReturnType<typeof loadEditorPhoto>>): EditorPhoto {
  return {
    id: createTemplateId('photo'),
    name: loaded.name,
    source: loaded.source,
    width: loaded.width,
    height: loaded.height,
    preview: loaded.preview,
    previewUrl: loaded.previewUrl,
    objectUrls: loaded.objectUrls,
    history: createHistory(DEFAULT_PHOTO_EDIT),
    draft: null,
  };
}

function releasePhoto(photo: EditorPhoto): void {
  for (const url of photo.objectUrls) URL.revokeObjectURL(url);
}

function withOverlay(edit: PhotoEdit, id: string, patch: Partial<OverlayItem>): PhotoEdit {
  return {
    ...edit,
    overlays: edit.overlays.map((overlay) =>
      overlay.id === id ? ({ ...overlay, ...patch } as OverlayItem) : overlay
    ),
  };
}

/** Фокус в поле ввода: клавиши редактора не перехватываем — они нужны самому полю. */
export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
  );
}

export interface PhotoEditorApi {
  photos: EditorPhoto[];
  current: EditorPhoto | null;
  /** Правки текущего снимка; null — снимков нет */
  edit: PhotoEdit | null;
  /** Сколько снимков ещё читается */
  loading: number;
  /** Почему отдельные файлы не подошли */
  errors: string[];
  /** Число обработанных снимков — правки отличаются от исходных */
  editedCount: number;
  canUndo: boolean;
  canRedo: boolean;
  addFiles: (files: FileList | readonly File[]) => void;
  addPhotos: (inputs: PhotoInput[]) => Promise<void>;
  removePhoto: (id: string) => void;
  clearPhotos: () => void;
  select: (id: string) => void;
  dismissErrors: () => void;
  /** Разовая правка — сразу в историю */
  apply: (change: (edit: PhotoEdit) => PhotoEdit) => void;
  /** Правка во время жеста: видна сразу, в историю попадает после finishGesture */
  applyDraft: (change: (edit: PhotoEdit) => PhotoEdit) => void;
  finishGesture: () => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  applyPreset: (id: TonePresetId) => void;
  setTone: (patch: Partial<PhotoTone>) => void;
  rotate: (direction: 1 | -1) => void;
  flip: (axis: 'x' | 'y') => void;
  /** Выравнивание во время движения ползунка; после — finishGesture */
  draftStraighten: (degrees: number) => void;
  setCropFormat: (format: CropFormatId, templateAspect: number | null) => void;
  /** Кадр в долях выпрямленного снимка; null — автокадр */
  setCrop: (crop: RelativeRect | null) => void;
  /** Кадр во время перетаскивания рамки; после — finishGesture */
  draftCrop: (crop: RelativeRect | null) => void;
  currentCropFormat: (templateAspect: number | null) => CropFormatId;
  /** Добавляет надпись и возвращает её id */
  addText: () => string;
  /** Читает картинку логотипа; null — файл не прочитался (причина уже в errors) */
  loadLogoImage: (file: File) => Promise<LogoImage | null>;
  /** Добавляет логотип и возвращает его id; null — файл не прочитался */
  addLogo: (file: File) => Promise<string | null>;
  updateOverlay: (id: string, patch: Partial<OverlayItem>) => void;
  draftOverlay: (id: string, patch: Partial<OverlayItem>) => void;
  removeOverlay: (id: string) => void;
  /** Начинает мазок размытия; продолжается extendStroke, заканчивается finishGesture */
  startStroke: (point: { x: number; y: number }, size: number) => void;
  extendStroke: (point: { x: number; y: number }) => void;
  clearBlurs: () => void;
  /** Переносит настройки текущего снимка на остальные */
  applyToAll: (options: SeriesCopyOptions) => void;
}

/**
 * Состояние редактора: серия снимков, у каждого своя история правок.
 * Правки хранятся описанием — кадр каждый раз собирается из исходника.
 */
export function usePhotoEditor(rootRef: React.RefObject<HTMLElement | null>): PhotoEditorApi {
  const [photos, setPhotos] = useState<EditorPhoto[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const strokeRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const current = photos.find((photo) => photo.id === currentId) ?? photos[0] ?? null;
  const edit = current ? photoEditOf(current) : null;

  // актуальный список и текущий снимок — для действий, которые читают их между отрисовками;
  // текущим становится первый в списке, пока ничего не выбрано
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = current?.id ?? null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const commitPhotos = useCallback((next: EditorPhoto[]) => {
    photosRef.current = next;
    setPhotos(next);
  }, []);

  /** Меняет один снимок; тот же объект от apply означает, что менять нечего. */
  const change = useCallback(
    (id: string | null, apply: (photo: EditorPhoto) => EditorPhoto) => {
      const previous = photosRef.current;
      const photo = previous.find((item) => item.id === id);
      if (!photo) return;
      const updated = apply(photo);
      if (updated === photo) return;
      commitPhotos(previous.map((item) => (item === photo ? updated : item)));
    },
    [commitPhotos]
  );

  /** Готовое действие — шаг в историю снимка. */
  const apply = useCallback(
    (changeEdit: (edit: PhotoEdit) => PhotoEdit) => {
      change(activeIdRef.current, (photo) => withEdit(photo, changeEdit, photoEditEquals));
    },
    [change]
  );

  /** Правка во время жеста: видна на превью, в историю попадает после отпускания. */
  const applyDraft = useCallback(
    (changeEdit: (edit: PhotoEdit) => PhotoEdit) => {
      change(activeIdRef.current, (photo) => withDraft(photo, changeEdit));
    },
    [change]
  );

  /** Жест закончен: черновик становится одним шагом истории. */
  const finishGesture = useCallback(() => {
    strokeRef.current = null;
    change(activeIdRef.current, (photo) => commitDraft(photo, photoEditEquals));
  }, [change]);

  const addPhotos = useCallback(
    async (inputs: PhotoInput[]) => {
      if (inputs.length === 0) return;
      setLoading((count) => count + inputs.length);
      const results = await Promise.all(
        inputs.map(async (input) => {
          try {
            return { photo: await loadEditorPhoto(input), error: null };
          } catch (error) {
            return { photo: null, error: photoInputError(error, input) };
          }
        })
      );
      setLoading((count) => Math.max(0, count - inputs.length));
      const loaded = results.flatMap((result) =>
        result.photo ? [toEditorPhoto(result.photo)] : []
      );
      const failed = results.flatMap((result) => (result.error ? [result.error] : []));
      if (!mountedRef.current) {
        // редактор закрылся, пока читались файлы: временные адреса больше никому не нужны
        loaded.forEach(releasePhoto);
        return;
      }
      if (loaded.length) commitPhotos([...photosRef.current, ...loaded]);
      if (failed.length) setErrors((previous) => [...previous, ...failed].slice(-5));
    },
    [commitPhotos]
  );

  const addFiles = useCallback(
    (files: FileList | readonly File[]) => {
      void addPhotos(Array.from(files, (file) => ({ file, name: file.name })));
    },
    [addPhotos]
  );

  const removePhoto = useCallback(
    (id: string) => {
      const previous = photosRef.current;
      const index = previous.findIndex((photo) => photo.id === id);
      if (index < 0) return;
      releasePhoto(previous[index]);
      const next = previous.filter((photo) => photo.id !== id);
      commitPhotos(next);
      // сосед по ленте становится текущим
      if (activeIdRef.current === id) {
        setCurrentId(next[Math.min(index, next.length - 1)]?.id ?? null);
      }
    },
    [commitPhotos]
  );

  const clearPhotos = useCallback(() => {
    photosRef.current.forEach(releasePhoto);
    commitPhotos([]);
    setCurrentId(null);
    setErrors([]);
  }, [commitPhotos]);

  const dismissErrors = useCallback(() => setErrors([]), []);

  const undo = useCallback(() => {
    change(activeIdRef.current, undoEdit);
  }, [change]);

  const redo = useCallback(() => {
    change(activeIdRef.current, redoEdit);
  }, [change]);

  const reset = useCallback(() => apply(() => DEFAULT_PHOTO_EDIT), [apply]);

  const applyPreset = useCallback(
    (id: TonePresetId) => {
      const preset = TONE_PRESETS.find((item) => item.id === id);
      if (!preset) return;
      apply((edit) =>
        id === 'original'
          ? { ...edit, tone: preset.tone, sharpen: 0, vignette: 0 }
          : { ...edit, tone: preset.tone }
      );
    },
    [apply]
  );

  const setTone = useCallback(
    (patch: Partial<PhotoTone>) => {
      apply((edit) => ({ ...edit, tone: { ...edit.tone, ...patch } }));
    },
    [apply]
  );

  const sizeOf = (photo: EditorPhoto): { width: number; height: number } => ({
    width: photo.width,
    height: photo.height,
  });

  const rotate = useCallback(
    (direction: 1 | -1) => {
      change(activeIdRef.current, (photo) =>
        withEdit(photo, (edit) => rotatePhotoEdit(edit, sizeOf(photo), direction), photoEditEquals)
      );
    },
    [change]
  );

  const flip = useCallback(
    (axis: 'x' | 'y') => {
      change(activeIdRef.current, (photo) =>
        withEdit(photo, (edit) => flipPhotoEdit(edit, axis), photoEditEquals)
      );
    },
    [change]
  );

  const draftStraighten = useCallback(
    (degrees: number) => {
      change(activeIdRef.current, (photo: EditorPhoto) =>
        withDraft(photo, (edit: PhotoEdit) => straightenPhotoEdit(edit, sizeOf(photo), degrees))
      );
    },
    [change]
  );

  const setCropFormat = useCallback(
    (format: CropFormatId, templateAspect: number | null) => {
      change(activeIdRef.current, (photo) =>
        withEdit(
          photo,
          (edit) => cropFormatPhotoEdit(edit, sizeOf(photo), format, templateAspect),
          photoEditEquals
        )
      );
    },
    [change]
  );

  const setCrop = useCallback(
    (crop: RelativeRect | null) => {
      apply((edit) => ({ ...edit, crop }));
    },
    [apply]
  );

  const draftCrop = useCallback(
    (crop: RelativeRect | null) => {
      applyDraft((edit) => ({ ...edit, crop }));
    },
    [applyDraft]
  );

  const currentCropFormatValue = useCallback((templateAspect: number | null): CropFormatId => {
    const photo =
      photosRef.current.find((item) => item.id === activeIdRef.current) ?? photosRef.current[0];
    return photo ? currentCropFormat(photoEditOf(photo), sizeOf(photo), templateAspect) : 'free';
  }, []);

  const addText = useCallback((): string => {
    const overlay = createTextOverlay();
    apply((edit) => ({ ...edit, overlays: [...edit.overlays, overlay] }));
    return overlay.id;
  }, [apply]);

  const loadLogoImage = useCallback(async (file: File): Promise<LogoImage | null> => {
    try {
      return await loadLogo(file);
    } catch {
      if (mountedRef.current) {
        const reason = `${file.name}: не удалось прочитать логотип — сохраните его как PNG`;
        setErrors((previous) => [...previous, reason].slice(-5));
      }
      return null;
    }
  }, []);

  const addLogo = useCallback(
    async (file: File): Promise<string | null> => {
      const loaded = await loadLogoImage(file);
      if (!loaded || !mountedRef.current) return null;
      const overlay = createLogoOverlay(loaded.src, loaded.aspect);
      apply((edit) => ({ ...edit, overlays: [...edit.overlays, overlay] }));
      return overlay.id;
    },
    [apply, loadLogoImage]
  );

  const updateOverlay = useCallback(
    (id: string, patch: Partial<OverlayItem>) => {
      apply((edit) => withOverlay(edit, id, patch));
    },
    [apply]
  );

  const draftOverlay = useCallback(
    (id: string, patch: Partial<OverlayItem>) => {
      applyDraft((edit) => withOverlay(edit, id, patch));
    },
    [applyDraft]
  );

  const removeOverlay = useCallback(
    (id: string) => {
      apply((edit) => ({
        ...edit,
        overlays: edit.overlays.filter((overlay) => overlay.id !== id),
      }));
    },
    [apply]
  );

  const startStroke = useCallback(
    (point: { x: number; y: number }, size: number) => {
      const stroke = createBlurStroke(point, size);
      strokeRef.current = stroke.id;
      applyDraft((edit) => ({ ...edit, blurs: [...edit.blurs, stroke] }));
    },
    [applyDraft]
  );

  const extendStroke = useCallback(
    (point: { x: number; y: number }) => {
      const strokeId = strokeRef.current;
      if (!strokeId) return;
      applyDraft((edit) => ({
        ...edit,
        blurs: edit.blurs.map((stroke) =>
          stroke.id === strokeId ? { ...stroke, points: [...stroke.points, point] } : stroke
        ),
      }));
    },
    [applyDraft]
  );

  const clearBlurs = useCallback(() => {
    apply((edit) => ({ ...edit, blurs: [] }));
  }, [apply]);

  const applyToAll = useCallback(
    (options: SeriesCopyOptions) => {
      const previous = photosRef.current;
      const source = previous.find((photo) => photo.id === activeIdRef.current) ?? previous[0];
      if (!source) return;
      const sourceEdit = photoEditOf(source);
      let changed = false;
      const next = previous.map((photo) => {
        if (photo === source) return photo;
        const edit = photoEditOf(photo);
        const applied = copySeriesSettings(edit, sourceEdit, options, {
          target: sizeOf(photo),
          source: sizeOf(source),
        });
        if (photoEditEquals(applied, edit)) return photo;
        changed = true;
        return pushEdit(photo, applied, photoEditEquals);
      });
      if (changed) commitPhotos(next);
    },
    [commitPhotos]
  );

  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y — отмена и повтор правок текущего снимка
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      // клавишу узнаём по физической кнопке: на русской раскладке Z даёт «я», а Ctrl+Z должно отменять
      const key = isLetterKey(event, 'Z') ? 'z' : isLetterKey(event, 'Y') ? 'y' : '';
      if (key !== 'z' && key !== 'y') return;
      if (isEditableTarget(event.target)) return;
      // в окне, открытом поверх редактора (экспорт, отправка), клавиши — его собственные
      const dialog =
        event.target instanceof HTMLElement ? event.target.closest('[role="dialog"]') : null;
      if (dialog && rootRef.current && !dialog.contains(rootRef.current)) return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, rootRef]);

  return useMemo(
    () => ({
      photos,
      current,
      edit,
      loading,
      errors,
      editedCount: photos.filter((photo) => isPhotoEdited(photoEditOf(photo))).length,
      canUndo: current ? canUndo(current.history) : false,
      canRedo: current ? canRedo(current.history) : false,
      addFiles,
      addPhotos,
      removePhoto,
      clearPhotos,
      select: setCurrentId,
      dismissErrors,
      apply,
      applyDraft,
      finishGesture,
      undo,
      redo,
      reset,
      applyPreset,
      setTone,
      rotate,
      flip,
      draftStraighten,
      setCropFormat,
      setCrop,
      draftCrop,
      currentCropFormat: currentCropFormatValue,
      addText,
      loadLogoImage,
      addLogo,
      updateOverlay,
      draftOverlay,
      removeOverlay,
      startStroke,
      extendStroke,
      clearBlurs,
      applyToAll,
    }),
    [
      photos,
      current,
      edit,
      loading,
      errors,
      addFiles,
      addPhotos,
      removePhoto,
      clearPhotos,
      dismissErrors,
      apply,
      applyDraft,
      finishGesture,
      undo,
      redo,
      reset,
      applyPreset,
      setTone,
      rotate,
      flip,
      draftStraighten,
      setCropFormat,
      setCrop,
      draftCrop,
      currentCropFormatValue,
      addText,
      loadLogoImage,
      addLogo,
      updateOverlay,
      draftOverlay,
      removeOverlay,
      startStroke,
      extendStroke,
      clearBlurs,
      applyToAll,
    ]
  );
}
