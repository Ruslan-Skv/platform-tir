'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import type { FontMeta } from '@/features/photo-template/assets/font-sources';
import { findIcon } from '@/features/photo-template/assets/icons';
import {
  normalizeAnyDocument,
  templateCanvasSize,
  templateOwnFonts,
  toEditableDocument,
} from '@/features/photo-template/document/dispatch';
import {
  LAYER_TYPE_LABELS,
  createEmptyDocument,
  createLayer,
  duplicateLayer,
  findPhotoLayer,
  fitRectAspect,
  moveLayer,
  moveLayerTo,
  scaleDocumentToCanvas,
} from '@/features/photo-template/document/template-document';
import type {
  CanvasBackground,
  LayerType,
  PictureLayer,
  ShapeLayer,
  TemplateDocument,
  TemplateLayer,
} from '@/features/photo-template/document/types';
import { documentFingerprint } from '@/features/photo-template/editor/document-fingerprint';
import {
  type DocumentMutator,
  createEditorState,
  currentDocument,
  editorReducer,
} from '@/features/photo-template/editor/editor-reducer';
import {
  LAYER_CLIPBOARD_KEY,
  type LayerClipboardRecord,
  layerClipboardName,
  pasteLayerIndex,
  pastedLayer,
  readLayerClipboard,
  writeLayerClipboard,
} from '@/features/photo-template/editor/layer-clipboard';
import { rasterizeSvgToPngFile } from '@/features/photo-template/editor/svg-rasterize';
import {
  buildTemplateFile,
  buildTemplatePngBlob,
} from '@/features/photo-template/editor/template-files';
import { canvasToPngBlob } from '@/features/photo-template/engine/export-png';
import {
  type Alignment,
  alignRect,
  clampLayerRect,
  moveRect,
} from '@/features/photo-template/engine/layer-geometry';
import {
  constrainFragmentRect,
  extractPictureFragment,
  fragmentInsertIndex,
} from '@/features/photo-template/engine/picture-fragment';
import { collectPictureBackdrops } from '@/features/photo-template/engine/picture-pixels';
import { renderTemplate } from '@/features/photo-template/engine/render-template';
import { picturePixelAt, samplePictureColor } from '@/features/photo-template/engine/sample-color';
import { toErrorMessage, useReadyTemplate } from '@/features/photo-template/hooks/useReadyTemplate';
import { useTemplateFonts } from '@/features/photo-template/hooks/useTemplateFonts';
import { clamp, rgbToHex } from '@/features/photo-template/lib/color-utils';
import { downloadBlob, downloadJson, safeFileName } from '@/features/photo-template/lib/download';
import { defaultFraming } from '@/features/photo-template/lib/framing';
import { loadImageElement, loadImageFromFile } from '@/features/photo-template/lib/images';
import { type AnyReadyTemplate, isLayeredReady } from '@/features/photo-template/lib/load-template';
import type {
  TemplateFont,
  TemplateRect,
} from '@/features/photo-template/lib/photo-template.types';
import type { StageZoom } from '@/features/photo-template/lib/stage-zoom';
import {
  type AdminPhotoTemplateFont,
  addPhotoTemplateFont,
  deletePhotoTemplateFont,
  getPhotoTemplates,
  updatePhotoTemplate,
  uploadPhotoTemplateAsset,
} from '@/shared/api/admin-photo';
import type { PhotoFraming } from '@/shared/api/photo';
import { isLetterKey } from '@/shared/lib/keyboard';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';
import { useAdminSaveFeedback } from '@/shared/ui/admin/useAdminSaveFeedback';

import { useEditorWorkspace } from './useEditorWorkspace';

/** Тип слоя, который можно добавить: место под фото в шаблоне всегда одно. */
export type AddableLayerType = Exclude<LayerType, 'photo'>;

export interface EditorTestPhoto {
  image: HTMLImageElement;
  objectUrl: string;
}

/** Вырезание фрагмента из картинки слоя: рамка на холсте и что с фоном фрагмента. */
export interface FragmentSelection {
  /** Слой-картинка, из которой вырезают */
  layerId: string;
  /** Выделение в пикселях макета — внутри картинки слоя */
  rect: TemplateRect;
  /** Сделать фон фрагмента прозрачным — чтобы элемент остался без плашки */
  removeBackground: boolean;
}

const EMPTY_DOCUMENT = createEmptyDocument({ width: 1024, height: 1024 });
const TEMPLATE_FILE_SUFFIX = '.photo-template.json';
const FRAGMENT_NAME = 'Фрагмент';
/** Слой, которым вырезанное место закрывается в исходной картинке */
const FRAGMENT_COVER_NAME = 'Фрагмент (подложка)';

/**
 * Правки одного поля, идущие подряд чаще этого интервала, склеиваются в один шаг истории:
 * печать в поле и движение ползунка дают много мелких правок, а отменять их нужно одним шагом.
 */
const TYPING_MERGE_MS = 1000;

/** Какую загрузку ждём: кнопки загрузки на это время выключены. */
type UploadKind = 'picture' | 'background' | 'replace' | 'font' | 'fragment';

function layerOf(document: TemplateDocument, id: string): TemplateLayer | undefined {
  return document.layers.find((layer) => layer.id === id);
}

function withLayer(
  document: TemplateDocument,
  id: string,
  patch: Partial<TemplateLayer>
): TemplateDocument {
  return {
    ...document,
    layers: document.layers.map((layer) =>
      layer.id === id ? ({ ...layer, ...patch } as TemplateLayer) : layer
    ),
  };
}

function isSvgFile(file: File): boolean {
  return /\.svg$/i.test(file.name) || file.type === 'image/svg+xml';
}

function nameWithoutExtension(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').trim();
  return base !== '' ? base : 'Картинка';
}

/**
 * Состояние редактора шаблона: документ с историей, выделение, загрузка и сохранение,
 * тестовое фото, пипетка, скачивание и горячие клавиши.
 */
export function usePhotoTemplateEditor(templateId: string) {
  const fonts = useTemplateFonts();
  const feedback = useAdminSaveFeedback();
  const workspace = useEditorWorkspace();

  // ——— загрузка шаблона из библиотеки ———
  const [loaded, setLoaded] = useState<{
    name: string;
    initial: TemplateDocument;
    legacyFonts: TemplateFont[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    getPhotoTemplates().then(
      (list) => {
        if (cancelled) return;
        const template = list.find((item) => item.id === templateId);
        if (!template) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const document = normalizeAnyDocument(template.document);
        if (!document) {
          setLoadError('Шаблон повреждён или записан в неизвестном формате');
          setLoading(false);
          return;
        }
        setLoaded({
          name: template.name,
          initial: toEditableDocument(document),
          legacyFonts: templateOwnFonts(document),
        });
        setLoading(false);
      },
      (error: unknown) => {
        if (cancelled) return;
        setLoadError(toErrorMessage(error, 'Не удалось загрузить шаблон'));
        setLoading(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [templateId]);

  // ——— документ и история ———
  const [editor, dispatch] = useReducer(editorReducer, EMPTY_DOCUMENT, createEditorState);

  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState('');
  /** Снимок сохранённого документа: всё, что отличается от него, — несохранённые правки */
  const [savedJson, setSavedJson] = useState<string | null>(null);

  useEffect(() => {
    if (!loaded) return;
    dispatch({ type: 'reset', document: loaded.initial });
    setName(loaded.name);
    setSavedName(loaded.name);
    setSavedJson(documentFingerprint(loaded.initial));
    setFragment(null);
  }, [loaded]);

  const document = currentDocument(editor);
  // отпечаток, а не JSON: порядок ключей у слоя из редактора и у того же слоя после сервера разный
  const documentJson = useMemo(() => documentFingerprint(document), [document]);
  const dirty = savedJson !== null && (savedJson !== documentJson || name.trim() !== savedName);
  /** Документ на текущий момент — нужен после ожидания запроса, когда замыкание уже устарело */
  const documentRef = useRef(document);
  documentRef.current = document;

  const selectedIndex = editor.selectedLayerId
    ? document.layers.findIndex((layer) => layer.id === editor.selectedLayerId)
    : -1;
  const selectedLayer = selectedIndex >= 0 ? document.layers[selectedIndex] : null;
  const photoLayer = findPhotoLayer(document);

  // ——— готовый шаблон для холста ———
  const source = useMemo(
    () => ({ id: loaded ? templateId : null, name, document }),
    [loaded, templateId, name, document]
  );
  const fontFiles = useMemo(
    () => [...fonts.files, ...(loaded?.legacyFonts ?? [])],
    [fonts.files, loaded]
  );
  const ready = useReadyTemplate(source, fontFiles);

  // ——— прочее состояние ———
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<UploadKind | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [zoom, setZoom] = useState<StageZoom>('fit');
  const [snapping, setSnapping] = useState(true);
  const [testPhoto, setTestPhoto] = useState<EditorTestPhoto | null>(null);
  /** Пипетка: функция, которая получит цвет с холста */
  const [pickHandler, setPickHandler] = useState<((color: string) => void) | null>(null);
  /** Слой-картинка, из которой пипетка берёт исходный цвет (для замен цветов) */
  const [pickSourceId, setPickSourceId] = useState<string | null>(null);
  /** Слой иконки, для которого открыт выбор иконки */
  const [iconPickerLayerId, setIconPickerLayerId] = useState<string | null>(null);
  /** Идёт вырезание фрагмента: рамка выделения на холсте и её настройки */
  const [fragment, setFragment] = useState<FragmentSelection | null>(null);
  /** Слой из буфера обмена — скопирован в этом или в другом шаблоне */
  const [clipboard, setClipboard] = useState<LayerClipboardRecord | null>(readLayerClipboard);

  const showError = (error: unknown, fallback: string) =>
    feedback.showSaveError(toErrorMessage(error, fallback));

  // ——— базовые правки ———
  /** Поле, которое правят прямо сейчас: подряд идущие правки того же поля склеиваются в один шаг истории */
  const typingRef = useRef<{ key: string; until: number } | null>(null);

  // любое другое действие заканчивает печать — следующая правка поля начнёт новый шаг истории
  const edit = useCallback((mutate: DocumentMutator) => {
    typingRef.current = null;
    dispatch({ type: 'edit', mutate });
  }, []);
  const live = useCallback((mutate: DocumentMutator) => {
    typingRef.current = null;
    dispatch({ type: 'live', mutate });
  }, []);
  const commitGesture = useCallback(() => dispatch({ type: 'commit' }), []);
  const selectLayer = useCallback((id: string | null) => dispatch({ type: 'select', id }), []);
  const undo = useCallback(() => {
    typingRef.current = null;
    dispatch({ type: 'undo' });
  }, []);
  const redo = useCallback(() => {
    typingRef.current = null;
    dispatch({ type: 'redo' });
  }, []);

  /** Готовая правка слоя: сразу попадает в историю. */
  const patchLayer = useCallback(
    (id: string, patch: Partial<TemplateLayer>) => {
      // правка одного поля подряд (печать, движение ползунка) дописывает последний шаг истории
      const fields = Object.keys(patch);
      const key = fields.length === 1 ? `${id}:${fields[0]}` : null;
      const now = Date.now();
      const typing = typingRef.current;
      if (key && typing?.key === key && typing.until > now) {
        dispatch({ type: 'replace', mutate: (next) => withLayer(next, id, patch) });
      } else {
        edit((next) => withLayer(next, id, patch));
      }
      typingRef.current = key ? { key, until: now + TYPING_MERGE_MS } : null;
    },
    [edit]
  );
  /** Правка слоя внутри жеста (перетаскивание, растягивание): в истории будет одним шагом. */
  const patchLayerLive = useCallback(
    (id: string, patch: Partial<TemplateLayer>) => {
      live((next) => withLayer(next, id, patch));
    },
    [live]
  );

  const addLayer = (type: AddableLayerType, patch: Partial<TemplateLayer> = {}) => {
    const layer: TemplateLayer = {
      ...createLayer(type, document.canvas),
      ...patch,
    } as TemplateLayer;
    edit((next) => ({ ...next, layers: [...next.layers, layer] }));
    selectLayer(layer.id);
    return layer.id;
  };

  const removeLayer = (id: string) => {
    if (id === photoLayer?.id) return;
    edit((next) => ({ ...next, layers: next.layers.filter((layer) => layer.id !== id) }));
    selectLayer(null);
  };

  const duplicateLayerById = (id: string) => {
    const index = document.layers.findIndex((layer) => layer.id === id);
    const sourceLayer = document.layers[index];
    if (!sourceLayer || sourceLayer.type === 'photo') return;
    const copy = duplicateLayer(sourceLayer, document.canvas);
    edit((next) => {
      const at = next.layers.findIndex((layer) => layer.id === id);
      const layers = [...next.layers];
      layers.splice(at + 1, 0, copy);
      return { ...next, layers };
    });
    selectLayer(copy.id);
  };

  /** Слой выше по списку рисуется поверх — в документе он стоит позже. */
  const moveLayerUp = (id: string) =>
    edit((next) => ({ ...next, layers: moveLayer(next.layers, id, 1) }));
  const moveLayerDown = (id: string) =>
    edit((next) => ({ ...next, layers: moveLayer(next.layers, id, -1) }));

  /** Переставляет слой на место перед слоем с индексом targetIndex (индексы до перестановки). */
  const reorderLayer = (id: string, targetIndex: number) => {
    edit((next) => {
      const from = next.layers.findIndex((layer) => layer.id === id);
      if (from < 0 || targetIndex === from || targetIndex === from + 1) return next;
      // при съёме слоя все вышестоящие сдвигаются на один вниз
      const to = from < targetIndex ? targetIndex - 1 : targetIndex;
      return { ...next, layers: moveLayerTo(next.layers, id, to) };
    });
  };

  const nudgeLayer = (id: string, dx: number, dy: number) => {
    edit((next) => {
      const layer = layerOf(next, id);
      if (!layer) return next;
      return withLayer(next, id, clampLayerRect(moveRect(layer, dx, dy), next.canvas));
    });
  };

  const alignLayer = (id: string, alignment: Alignment) => {
    edit((next) => {
      const layer = layerOf(next, id);
      if (!layer) return next;
      return withLayer(next, id, alignRect(layer, next.canvas, alignment));
    });
  };

  const setLayerRectLive = (id: string, rect: TemplateRect, rotation?: number) => {
    patchLayerLive(id, rotation === undefined ? rect : { ...rect, rotation });
  };

  const setCanvasSize = (width: number, height: number) => {
    edit((next) => scaleDocumentToCanvas(next, width, height));
  };

  const setBackground = (background: CanvasBackground) => {
    edit((next) => ({ ...next, canvas: { ...next.canvas, background } }));
  };

  // ——— загрузка картинок ———
  const uploadImage = async (file: File): Promise<{ url: string; image: HTMLImageElement }> => {
    // сервер svg не принимает: свою иконку превращаем в PNG здесь, в браузере
    const uploadFile = isSvgFile(file) ? await rasterizeSvgToPngFile(file) : file;
    const { url } = await uploadPhotoTemplateAsset(uploadFile);
    const image = await loadImageElement(publicUploadUrl(url));
    return { url, image };
  };

  const uploadPicture = async (file: File) => {
    setUploading('picture');
    try {
      const { url, image } = await uploadImage(file);
      const base = createLayer('picture', document.canvas);
      const rect = fitRectAspect(base, image.naturalWidth / image.naturalHeight);
      addLayer('picture', { ...rect, src: url, name: nameWithoutExtension(file.name) });
    } catch (error) {
      showError(error, 'Не удалось загрузить картинку');
    } finally {
      setUploading(null);
    }
  };

  const replacePicture = async (layerId: string, file: File) => {
    setUploading('replace');
    try {
      const { url } = await uploadImage(file);
      patchLayer(layerId, { src: url });
    } catch (error) {
      showError(error, 'Не удалось загрузить картинку');
    } finally {
      setUploading(null);
    }
  };

  const uploadBackground = async (file: File) => {
    setUploading('background');
    try {
      const { url } = await uploadImage(file);
      setBackground({ type: 'image', src: url, fit: 'cover' });
    } catch (error) {
      showError(error, 'Не удалось загрузить фон');
    } finally {
      setUploading(null);
    }
  };

  // ——— вырезание фрагмента картинки ———
  const cancelFragment = useCallback(() => setFragment(null), []);

  /** Вырезание начинают с рамки: по умолчанию — половина картинки по центру. */
  const startFragment = (layerId: string) => {
    const layer = layerOf(document, layerId);
    if (!layer || layer.type !== 'picture') return;
    selectLayer(layerId);
    setFragment({
      layerId,
      rect: {
        x: Math.round(layer.x + layer.width / 4),
        y: Math.round(layer.y + layer.height / 4),
        width: Math.round(layer.width / 2),
        height: Math.round(layer.height / 2),
      },
      removeBackground: false,
    });
  };

  /** Рамку двигают и растягивают на холсте или задают числами; за пределы картинки она не выходит. */
  const setFragmentRect = (rect: TemplateRect) => {
    const layer = fragment ? layerOf(document, fragment.layerId) : undefined;
    if (!layer) return;
    setFragment((current) =>
      current ? { ...current, rect: constrainFragmentRect(rect, layer) } : current
    );
  };

  const setFragmentBackground = (removeBackground: boolean) =>
    setFragment((current) => (current ? { ...current, removeBackground } : current));

  // картинки не стало — удалили слой или отменили действие, которым его добавили
  useEffect(() => {
    if (fragment && !layerOf(document, fragment.layerId)) setFragment(null);
  }, [document, fragment]);

  /**
   * Вырезает выделенное в отдельный слой-картинку на том же месте, а в исходной картинке
   * закрывает это место подложкой — как подложка старого текста у прежнего макета.
   */
  const confirmFragment = async () => {
    const selection = fragment;
    const layer = selection ? layerOf(document, selection.layerId) : undefined;
    if (!selection) return;
    if (!layer || layer.type !== 'picture') {
      setFragment(null);
      return;
    }
    setUploading('fragment');
    try {
      const image =
        ready.status === 'ready' && isLayeredReady(ready.template)
          ? ready.template.images.get(layer.src)
          : undefined;
      if (!image) throw new Error('Картинка слоя ещё не загрузилась — подождите и повторите');
      const cut = extractPictureFragment(
        layer,
        image,
        collectPictureBackdrops(document.layers, document.layers.indexOf(layer)),
        selection.rect,
        { removeBackground: selection.removeBackground }
      );
      if (!cut) throw new Error('Выделение не задевает картинку слоя');
      const blob = await canvasToPngBlob(cut.canvas);
      const { url } = await uploadPhotoTemplateAsset(
        new File([blob], 'fragment.png', { type: 'image/png' })
      );

      // подложка — фигура без заливки: видна только тем, что закрашивает место в картинке ниже
      const cover = {
        ...createLayer('shape', document.canvas),
        ...cut.rect,
        name: FRAGMENT_COVER_NAME,
        shape: 'rect',
        fill: { type: 'none' },
        backdrop: { type: 'match' },
      } as ShapeLayer;
      const piece = {
        ...createLayer('picture', document.canvas),
        ...cut.rect,
        name: FRAGMENT_NAME,
        src: url,
        fit: 'contain',
      } as PictureLayer;
      edit((next) => {
        const layers = [...next.layers];
        layers.splice(fragmentInsertIndex(layers, layer.id), 0, cover, piece);
        return { ...next, layers };
      });
      setFragment(null);
      selectLayer(piece.id);
    } catch (error) {
      showError(error, 'Не удалось вырезать фрагмент');
    } finally {
      setUploading(null);
    }
  };

  // ——— буфер обмена слоем ———
  // скопировали в другой вкладке — здесь кнопка «Вставить слой» должна ожить
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key === LAYER_CLIPBOARD_KEY) {
        setClipboard(readLayerClipboard());
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  /** Кладёт слой в буфер: оттуда его вставляют в этот или любой другой шаблон. */
  const copyLayer = (id: string) => {
    const layer = layerOf(document, id);
    if (!layer || layer.type === 'photo') return;
    try {
      setClipboard(writeLayerClipboard(layer));
    } catch (error) {
      showError(error, 'Не удалось скопировать слой');
    }
  };

  /** Вставляет слой из буфера над выделенным слоем (без выделения — наверх) и выделяет его. */
  const pasteLayer = () => {
    const layer = pastedLayer(clipboard, document.canvas);
    if (!layer) return;
    const selectedId = editor.selectedLayerId;
    edit((next) => {
      const layers = [...next.layers];
      layers.splice(pasteLayerIndex(layers, selectedId), 0, layer);
      return { ...next, layers };
    });
    selectLayer(layer.id);
  };

  // ——— тестовое фото ———
  useEffect(
    () => () => {
      if (testPhoto) URL.revokeObjectURL(testPhoto.objectUrl);
    },
    [testPhoto]
  );

  const setTestPhotoFile = async (file: File | null) => {
    setTestPhoto(null);
    if (!file) return;
    try {
      setTestPhoto(await loadImageFromFile(file));
    } catch (error) {
      showError(error, 'Не удалось прочитать тестовое фото');
    }
  };

  /** Кадр тестового фото: по центру места под фото, как у новых снимков. */
  const testFraming: PhotoFraming | null = useMemo(() => {
    const area = photoLayer ?? document.canvas;
    return testPhoto ? defaultFraming(area.width, area.height, photoLayer?.fit ?? 'cover') : null;
  }, [testPhoto, photoLayer, document.canvas]);

  // ——— пипетка ———
  const startPick = (handler: (color: string) => void, sourceLayerId?: string) => {
    setPickHandler(() => handler);
    setPickSourceId(sourceLayerId ?? null);
  };
  const cancelPick = useCallback(() => setPickHandler(null), []);

  /** Цвет готового кадра (без снимка) в точке холста, px макета. */
  const sampleFrameColor = (
    template: AnyReadyTemplate,
    point: { x: number; y: number }
  ): string => {
    const { width, height } = templateCanvasSize(template.config);
    const scale = Math.min(1, 1600 / Math.max(width, height));
    const g = renderTemplate(template, scale).getContext('2d');
    if (!g) throw new Error('Canvas 2D недоступен в этом браузере');
    const pixel = g.getImageData(
      Math.floor(clamp(point.x, 0, width - 1) * scale),
      Math.floor(clamp(point.y, 0, height - 1) * scale),
      1,
      1
    ).data;
    return rgbToHex([pixel[0], pixel[1], pixel[2]]);
  };

  /**
   * Берёт цвет в точке холста и отдаёт его ждущей функции. Для замены цвета картинки берёт
   * исходный цвет её пикселя — до подложек и уже включённых замен.
   */
  const pickColorAt = (point: { x: number; y: number }) => {
    const handler = pickHandler;
    if (!handler || ready.status !== 'ready') return;
    setPickHandler(null);
    try {
      const template = ready.template;
      const source = pickSourceId
        ? document.layers.find((layer) => layer.id === pickSourceId)
        : undefined;
      let color: string | null = null;
      if (source?.type === 'picture' && source.rotation === 0 && isLayeredReady(template)) {
        const image = template.images.get(source.src);
        const pixel = image ? picturePixelAt(source, image, point) : null;
        if (image && pixel) color = samplePictureColor(image, pixel);
      }
      handler(color ?? sampleFrameColor(template, point));
    } catch (error) {
      showError(error, 'Не удалось взять цвет с холста');
    }
  };

  // ——— выбор иконки ———
  const openIconPicker = (layerId: string) => setIconPickerLayerId(layerId);

  const closeIconPicker = () => {
    // слой иконки, для которого ничего не выбрали, не оставляем
    const layer = iconPickerLayerId ? layerOf(document, iconPickerLayerId) : undefined;
    if (layer?.type === 'icon' && layer.iconId === '') removeLayer(layer.id);
    setIconPickerLayerId(null);
  };

  const pickIcon = (iconId: string) => {
    if (!iconPickerLayerId) return;
    const layer = layerOf(document, iconPickerLayerId);
    const icon = findIcon(iconId);
    // своё название слоя не трогаем — меняем только стандартное
    const unnamed = !layer || layer.name === LAYER_TYPE_LABELS.icon;
    patchLayer(iconPickerLayerId, {
      iconId,
      ...(unnamed && icon ? { name: icon.name } : {}),
    });
    setIconPickerLayerId(null);
  };

  // ——— шрифты ———
  /** Загружает файл шрифта на сервер и добавляет его в библиотеку шрифтов. */
  const uploadFont = async (file: File, meta: FontMeta): Promise<AdminPhotoTemplateFont> => {
    setUploading('font');
    try {
      const { url } = await uploadPhotoTemplateAsset(file);
      const created = await addPhotoTemplateFont({ ...meta, url, fileName: file.name });
      await fonts.reload();
      return created;
    } finally {
      setUploading(null);
    }
  };

  const removeFont = async (id: string) => {
    await deletePhotoTemplateFont(id);
    await fonts.reload();
  };

  // ——— сохранение ———
  const save = async (): Promise<boolean> => {
    if (!loaded || saving) return false;
    setSaving(true);
    try {
      dispatch({ type: 'commit' });
      const saved = await updatePhotoTemplate(templateId, {
        name: name.trim() !== '' ? name.trim() : savedName,
        document: { ...document },
      });
      const savedDocument = normalizeAnyDocument(saved.document);
      // сохранённый документ показываем в редакторе, если сервер привёл его к норме (например, обрезал значение)
      const nextSaved = savedDocument ? toEditableDocument(savedDocument) : document;
      const sentJson = documentFingerprint(document);
      if (
        // за время запроса ничего не поправили — иначе свежие правки затёрлись бы сохранённым документом
        documentFingerprint(documentRef.current) === sentJson &&
        documentFingerprint(nextSaved) !== sentJson
      ) {
        edit(() => nextSaved);
      }
      setName(saved.name);
      setSavedName(saved.name);
      // история остаётся: отменить можно и после сохранения (тогда снова появятся несохранённые правки)
      setSavedJson(documentFingerprint(nextSaved));
      feedback.showSaveSuccess();
      return true;
    } catch (error) {
      feedback.showSaveError(toErrorMessage(error, 'Не удалось сохранить шаблон'));
      return false;
    } finally {
      setSaving(false);
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  // ——— скачивание ———
  const downloadPng = async () => {
    setDownloading(true);
    try {
      const blob = await buildTemplatePngBlob(document, fonts.files);
      downloadBlob(blob, `${safeFileName(name, 'photo-template')}.png`);
    } catch (error) {
      showError(error, 'Не удалось скачать PNG');
    } finally {
      setDownloading(false);
    }
  };

  const downloadFile = async () => {
    setDownloading(true);
    try {
      const file = await buildTemplateFile(document, name, fonts.files);
      downloadJson(file, `${safeFileName(name, 'photo-template')}${TEMPLATE_FILE_SUFFIX}`);
    } catch (error) {
      showError(error, 'Не удалось скачать файл шаблона');
    } finally {
      setDownloading(false);
    }
  };

  // ——— горячие клавиши ———
  const shortcuts = {
    save,
    undo,
    redo,
    nudge: nudgeLayer,
    selectedLayerId: selectedLayer?.id ?? null,
    removeSelected: () => {
      if (selectedLayer) removeLayer(selectedLayer.id);
    },
    duplicateSelected: () => {
      if (selectedLayer) duplicateLayerById(selectedLayer.id);
    },
    deselect: () => selectLayer(null),
    cancelPick,
    focusMode: workspace.focusMode,
    toggleFocusMode: workspace.toggleFocusMode,
    // пока на холсте рамка вырезания, слой под ней не удаляют и не дублируют
    canDelete: Boolean(selectedLayer) && selectedLayer?.type !== 'photo' && fragment === null,
    canDuplicate: Boolean(selectedLayer) && selectedLayer?.type !== 'photo' && fragment === null,
    cancelFragment,
    fragmentActive: fragment !== null,
    copySelected: () => {
      if (selectedLayer) copyLayer(selectedLayer.id);
    },
    canCopy: Boolean(selectedLayer) && selectedLayer?.type !== 'photo',
    pasteLayer,
    canPaste: clipboard !== null,
    picking: pickHandler !== null,
  };
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
    };
    /** В открытом окне клавиши относятся к нему, а не к редактору за ним */
    const isInsideDialog = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement && Boolean(target.closest('[role="dialog"]'));

    const onKeyDown = (event: KeyboardEvent) => {
      const current = shortcutsRef.current;
      const mod = event.ctrlKey || event.metaKey;

      if (isInsideDialog(event.target)) return;
      if (mod && isLetterKey(event, 'S')) {
        event.preventDefault();
        current.save();
        return;
      }
      if (mod && isLetterKey(event, 'Z')) {
        event.preventDefault();
        if (event.shiftKey) current.redo();
        else current.undo();
        return;
      }
      if (mod && isLetterKey(event, 'Y')) {
        event.preventDefault();
        current.redo();
        return;
      }
      if (mod && isLetterKey(event, 'C')) {
        if (isTypingTarget(event.target) || !current.canCopy) return;
        event.preventDefault();
        current.copySelected();
        return;
      }
      if (mod && isLetterKey(event, 'V')) {
        if (isTypingTarget(event.target) || !current.canPaste) return;
        event.preventDefault();
        current.pasteLayer();
        return;
      }
      if (mod && isLetterKey(event, 'D')) {
        if (isTypingTarget(event.target) || !current.canDuplicate) return;
        event.preventDefault();
        current.duplicateSelected();
        return;
      }
      if (isTypingTarget(event.target)) return;

      if (event.key === 'Escape') {
        if (current.fragmentActive) current.cancelFragment();
        else if (current.picking) current.cancelPick();
        else if (current.focusMode) current.toggleFocusMode();
        else current.deselect();
        return;
      }
      if (!mod && !event.altKey && isLetterKey(event, 'F')) {
        event.preventDefault();
        current.toggleFocusMode();
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && current.canDelete) {
        event.preventDefault();
        current.removeSelected();
        return;
      }
      const step = event.shiftKey ? 10 : 1;
      const moves: Record<string, readonly [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const move = moves[event.key];
      if (move && current.selectedLayerId) {
        event.preventDefault();
        current.nudge(current.selectedLayerId, move[0], move[1]);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return {
    templateId,
    name,
    setName,
    loading,
    notFound,
    loadError,
    document,
    selectedLayer,
    selectedLayerId: editor.selectedLayerId,
    selectLayer,
    canUndo: editor.history.index > 0,
    canRedo: editor.history.index < editor.history.entries.length - 1,
    undo,
    redo,
    dirty,
    saving,
    save,
    busy: uploading !== null || downloading,
    saveNoticeVisible: feedback.saveNoticeVisible,
    errorMessage: feedback.errorMessage,
    // готовый шаблон
    ready,
    /** Все файлы шрифтов, по которым рисуется шаблон: библиотека и принесённые прежним макетом */
    fontFiles,
    fonts: { ...fonts, uploadFont, removeFont },
    // слои
    patchLayer,
    patchLayerLive,
    setLayerRectLive,
    commitGesture,
    addLayer,
    removeLayer,
    duplicateLayer: duplicateLayerById,
    moveLayerUp,
    moveLayerDown,
    reorderLayer,
    alignLayer,
    // холст
    setCanvasSize,
    setBackground,
    // загрузка картинок
    uploading,
    uploadPicture,
    replacePicture,
    uploadBackground,
    // вырезание фрагмента картинки в отдельный слой
    fragment,
    startFragment,
    setFragmentRect,
    setFragmentBackground,
    confirmFragment,
    cancelFragment,
    // буфер обмена слоем: название слоя в буфере — пустая строка, если буфер пуст
    clipboardName: clipboard ? layerClipboardName(clipboard) : '',
    copyLayer,
    pasteLayer,
    // тестовое фото
    testPhoto,
    testFraming,
    setTestPhotoFile,
    // холст: масштаб и привязка
    zoom,
    setZoom,
    snapping,
    setSnapping,
    // рабочая область: панели и режим «во весь экран»
    leftPanelOpen: workspace.leftPanelOpen,
    toggleLeftPanel: workspace.toggleLeftPanel,
    rightPanelOpen: workspace.rightPanelOpen,
    toggleRightPanel: workspace.toggleRightPanel,
    focusMode: workspace.focusMode,
    toggleFocusMode: workspace.toggleFocusMode,
    // пипетка
    picking: pickHandler !== null,
    startPick,
    cancelPick,
    pickColorAt,
    // иконки
    iconPickerLayerId,
    openIconPicker,
    closeIconPicker,
    pickIcon,
    // скачивание
    downloading,
    downloadPng,
    downloadFile,
  };
}

export type PhotoTemplateEditorModel = ReturnType<typeof usePhotoTemplateEditor>;
