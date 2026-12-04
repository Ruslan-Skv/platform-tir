'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAdminSectionPermission } from '@/features/admin/hooks/useAdminSectionPermission';
import { toErrorMessage } from '@/features/photo-template/hooks/useReadyPhotoTemplate';
import { rgbToHex } from '@/features/photo-template/lib/color-utils';
import { detectTransparentWindow } from '@/features/photo-template/lib/detect-window';
import { ensureTextFontReady, loadTemplateFonts } from '@/features/photo-template/lib/fonts';
import { defaultFraming } from '@/features/photo-template/lib/framing';
import { loadImageElement, loadImageFromFile } from '@/features/photo-template/lib/images';
import {
  type ReadyPhotoTemplate,
  fetchPhotoTemplateConfig,
} from '@/features/photo-template/lib/load-template';
import {
  createColorRule,
  createDefaultPhotoWindow,
  createImageZone,
  createTextZone,
  getTemplateFontFamilies,
  normalizePhotoTemplateConfig,
} from '@/features/photo-template/lib/photo-template-config';
import type {
  ColorReplacementRule,
  ImageZone,
  PhotoTemplateConfig,
  PhotoWindowSettings,
  TemplateFont,
  TemplateRect,
  TemplateZone,
  TextZone,
} from '@/features/photo-template/lib/photo-template.types';
import { savePhotoTemplateConfig, uploadPhotoTemplateAsset } from '@/shared/api/admin-photo';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';

import { PHOTO_WINDOW_ITEM_ID, type StageItem } from '../editor/TemplateZoneLayer';

export interface PhotoTemplateMessage {
  type: 'success' | 'error';
  text: string;
}

/** Куда попадёт цвет, взятый пипеткой с макета */
export type PickTarget = 'background' | 'rule-from';

export interface TestPhoto {
  image: HTMLImageElement;
  objectUrl: string;
}

type DraftMutator = (prev: PhotoTemplateConfig) => PhotoTemplateConfig;
type ZonePatch = Partial<Omit<TextZone, 'id' | 'type'>> & Partial<Omit<ImageZone, 'id' | 'type'>>;

// Кэши уровня модуля: переживают повторные заходы на страницу
const imageCache = new Map<string, Promise<HTMLImageElement>>();
const draftBaseCache = new Map<string, HTMLCanvasElement>();

function loadImageCached(url: string): Promise<HTMLImageElement> {
  const src = publicUploadUrl(url);
  let pending = imageCache.get(src);
  if (!pending) {
    pending = loadImageElement(src);
    imageCache.set(src, pending);
    // неудачную загрузку не запоминаем — после исправления файл должен загрузиться заново
    pending.catch(() => imageCache.delete(src));
  }
  return pending;
}

function isActiveTextZone(zone: TemplateZone): zone is TextZone {
  return zone.type === 'text' && zone.enabled;
}

function hasSource(zone: TemplateZone): zone is ImageZone & { src: string } {
  return zone.type === 'image' && zone.enabled && typeof zone.src === 'string' && zone.src !== '';
}

function clampRectToBounds(
  rect: TemplateRect,
  bounds: { width: number; height: number }
): TemplateRect {
  return {
    x: Math.min(bounds.width, Math.max(-bounds.width, rect.x)),
    y: Math.min(bounds.height, Math.max(-bounds.height, rect.y)),
    width: Math.min(bounds.width * 2, Math.max(1, rect.width)),
    height: Math.min(bounds.height * 2, Math.max(1, rect.height)),
  };
}

/** Прозрачное окно под фото: PNG рисуется на canvas 1:1 и проверяется по альфе. */
function detectWindowFromImage(image: HTMLImageElement): TemplateRect | null {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(image, 0, 0);
  const data = g.getImageData(0, 0, width, height).data;
  return detectTransparentWindow(data, width, height);
}

/**
 * ReadyPhotoTemplate для черновика: подгружает PNG, картинки зон и шрифты,
 * когда конфиг меняется. Базовый слой кэшируется по содержимому конфига.
 */
function useDraftRenderTemplate(draft: PhotoTemplateConfig | null) {
  const [ready, setReady] = useState<ReadyPhotoTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    let cancelled = false;
    setError(null);
    (async () => {
      const image = await loadImageCached(draft.image.url);
      const failedFonts = await loadTemplateFonts(draft.fonts);
      const zoneImages = new Map<string, HTMLImageElement>();
      await Promise.all(
        draft.zones.filter(hasSource).map(async (zone) => {
          try {
            zoneImages.set(zone.id, await loadImageCached(zone.src));
          } catch {
            // картинка зоны не загрузилась — зона остаётся закрашенной подложкой
          }
        })
      );
      await Promise.all(
        draft.zones
          .filter(isActiveTextZone)
          .map((zone) => ensureTextFontReady(zone.fontFamily, zone.fontWeight, zone.italic))
      );
      if (cancelled) return;
      setReady({
        config: draft,
        assets: { image, zoneImages },
        baseCache: draftBaseCache,
        failedFonts,
      });
    })().catch((reason: unknown) => {
      if (!cancelled) setError(toErrorMessage(reason, 'Не удалось загрузить файлы шаблона'));
    });
    return () => {
      cancelled = true;
    };
  }, [draft]);

  return { template: ready, error };
}

export function usePhotoTemplatePage() {
  const { canEdit } = useAdminSectionPermission();
  const [savedConfig, setSavedConfig] = useState<PhotoTemplateConfig | null>(null);
  const [draft, setDraft] = useState<PhotoTemplateConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [message, setMessage] = useState<PhotoTemplateMessage | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [picking, setPicking] = useState<PickTarget | null>(null);
  const [testPhoto, setTestPhoto] = useState<TestPhoto | null>(null);

  const { template: draftTemplate, error: draftError } = useDraftRenderTemplate(draft);

  useEffect(() => {
    let cancelled = false;
    fetchPhotoTemplateConfig()
      .then((config) => {
        if (cancelled) return;
        const normalized = normalizePhotoTemplateConfig(config) ?? config;
        setSavedConfig(normalized);
        setDraft(normalized);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(toErrorMessage(error, 'Не удалось загрузить шаблон'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // тестовое фото живёт только в памяти страницы
  useEffect(
    () => () => {
      if (testPhoto) URL.revokeObjectURL(testPhoto.objectUrl);
    },
    [testPhoto]
  );

  const show = useCallback((type: PhotoTemplateMessage['type'], text: string) => {
    setMessage({ type, text });
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  const updateDraft = useCallback((mutator: DraftMutator) => {
    setDraft((prev) => (prev ? mutator(prev) : prev));
  }, []);

  const updateConfig = useCallback(
    (patch: Partial<PhotoTemplateConfig>) => {
      if (!canEdit) return;
      updateDraft((prev) => ({ ...prev, ...patch }));
    },
    [canEdit, updateDraft]
  );

  const updatePhotoWindow = useCallback(
    (patch: Partial<PhotoWindowSettings>) => {
      if (!canEdit) return;
      updateDraft((prev) => ({ ...prev, photoWindow: { ...prev.photoWindow, ...patch } }));
    },
    [canEdit, updateDraft]
  );

  const updateRule = useCallback(
    (id: string, patch: Partial<ColorReplacementRule>) => {
      if (!canEdit) return;
      updateDraft((prev) => ({
        ...prev,
        colorReplacements: prev.colorReplacements.map((rule) =>
          rule.id === id ? { ...rule, ...patch } : rule
        ),
      }));
    },
    [canEdit, updateDraft]
  );

  const addRule = useCallback(() => {
    if (!canEdit) return;
    const rule = createColorRule({ name: 'Цвет' });
    updateDraft((prev) => ({ ...prev, colorReplacements: [...prev.colorReplacements, rule] }));
    setSelectedRuleId(rule.id);
  }, [canEdit, updateDraft]);

  const removeRule = useCallback(
    (id: string) => {
      if (!canEdit) return;
      updateDraft((prev) => ({
        ...prev,
        colorReplacements: prev.colorReplacements.filter((rule) => rule.id !== id),
      }));
      setSelectedRuleId((current) => (current === id ? null : current));
    },
    [canEdit, updateDraft]
  );

  const addTextZone = useCallback(() => {
    if (!canEdit || !draft) return;
    const zone = createTextZone(draft.image);
    updateDraft((prev) => ({ ...prev, zones: [...prev.zones, zone] }));
    setSelectedZoneId(zone.id);
  }, [canEdit, draft, updateDraft]);

  const addImageZone = useCallback(() => {
    if (!canEdit || !draft) return;
    const zone = createImageZone(draft.image);
    updateDraft((prev) => ({ ...prev, zones: [...prev.zones, zone] }));
    setSelectedZoneId(zone.id);
  }, [canEdit, draft, updateDraft]);

  const updateZone = useCallback(
    (id: string, patch: ZonePatch) => {
      if (!canEdit) return;
      updateDraft((prev) => ({
        ...prev,
        zones: prev.zones.map((zone) => {
          if (zone.id !== id) return zone;
          const next = { ...zone, ...patch };
          // правка текста выключенной зоны включает её: иначе непонятно, почему ничего не меняется
          if (
            zone.type === 'text' &&
            !zone.enabled &&
            patch.text !== undefined &&
            patch.enabled === undefined
          ) {
            return { ...next, enabled: true };
          }
          return next;
        }),
      }));
    },
    [canEdit, updateDraft]
  );

  const removeZone = useCallback(
    (id: string) => {
      if (!canEdit) return;
      updateDraft((prev) => ({ ...prev, zones: prev.zones.filter((zone) => zone.id !== id) }));
      setSelectedZoneId((current) => (current === id ? null : current));
    },
    [canEdit, updateDraft]
  );

  const moveZone = useCallback(
    (id: string, direction: -1 | 1) => {
      if (!canEdit) return;
      updateDraft((prev) => {
        const index = prev.zones.findIndex((zone) => zone.id === id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= prev.zones.length) return prev;
        const zones = [...prev.zones];
        [zones[index], zones[target]] = [zones[target], zones[index]];
        return { ...prev, zones };
      });
    },
    [canEdit, updateDraft]
  );

  const changeItemRect = useCallback(
    (id: string, rect: TemplateRect) => {
      if (!canEdit || !draft) return;
      const bounds = draft.image;
      const next = clampRectToBounds(rect, bounds);
      if (id === PHOTO_WINDOW_ITEM_ID) {
        updatePhotoWindow({
          x: Math.max(0, Math.round(next.x)),
          y: Math.max(0, Math.round(next.y)),
          width: Math.round(Math.min(next.width, bounds.width - Math.max(0, next.x))),
          height: Math.round(Math.min(next.height, bounds.height - Math.max(0, next.y))),
        });
        return;
      }
      updateZone(id, {
        x: Math.round(next.x),
        y: Math.round(next.y),
        width: Math.round(next.width),
        height: Math.round(next.height),
      });
    },
    [canEdit, draft, updatePhotoWindow, updateZone]
  );

  const handleUploadTemplateImage = useCallback(
    async (file: File) => {
      if (!canEdit || !draft) return;
      setUploading('image');
      try {
        const { url } = await uploadPhotoTemplateAsset(file);
        const image = await loadImageElement(publicUploadUrl(url));
        const size = { width: image.naturalWidth, height: image.naturalHeight };
        const detected = detectWindowFromImage(image);
        updateDraft((prev) => ({
          ...prev,
          image: { url, ...size },
          // в новом файле прямоугольник окна определяется по прозрачности,
          // режим снимка переносится из прежней настройки
          photoWindow: detected
            ? {
                ...prev.photoWindow,
                x: detected.x,
                y: detected.y,
                width: detected.width,
                height: detected.height,
              }
            : createDefaultPhotoWindow(size),
        }));
        show('success', 'Макет загружен');
      } catch (error) {
        show('error', toErrorMessage(error, 'Не удалось загрузить макет'));
      } finally {
        setUploading(null);
      }
    },
    [canEdit, draft, show, updateDraft]
  );

  const handleDetectWindow = useCallback(() => {
    if (!canEdit || !draftTemplate) return;
    const detected = detectWindowFromImage(draftTemplate.assets.image);
    if (detected) {
      // режим снимка не трогаем — меняем только прямоугольник
      updatePhotoWindow({
        x: detected.x,
        y: detected.y,
        width: detected.width,
        height: detected.height,
      });
      show('success', `Окно под фото: ${detected.width}×${detected.height}`);
    } else {
      show('error', 'Прозрачного окна в макете не нашлось — задайте прямоугольник вручную');
    }
  }, [canEdit, draftTemplate, show, updatePhotoWindow]);

  const handleWindowFullSize = useCallback(() => {
    if (!draft) return;
    updatePhotoWindow({ x: 0, y: 0, width: draft.image.width, height: draft.image.height });
  }, [draft, updatePhotoWindow]);

  const handleZoneImageUpload = useCallback(
    async (zoneId: string, file: File) => {
      if (!canEdit) return;
      setUploading(zoneId);
      try {
        const { url } = await uploadPhotoTemplateAsset(file);
        updateZone(zoneId, { src: url, enabled: true });
      } catch (error) {
        show('error', toErrorMessage(error, 'Не удалось загрузить картинку'));
      } finally {
        setUploading(null);
      }
    },
    [canEdit, show, updateZone]
  );

  const handleFontUpload = useCallback(
    async (file: File, meta: { family: string; weight: number; style: TemplateFont['style'] }) => {
      if (!canEdit) return;
      setUploading('font');
      try {
        const { url } = await uploadPhotoTemplateAsset(file);
        const font: TemplateFont = {
          id: `font-${Date.now().toString(36)}`,
          family: meta.family.trim(),
          weight: meta.weight,
          style: meta.style,
          url,
          fileName: file.name,
        };
        // файл, который браузер не смог прочитать, в шаблон не берём
        const failed = await loadTemplateFonts([font]);
        if (failed.length > 0)
          throw new Error(`Браузер не смог прочитать шрифт «${font.family}» из файла ${file.name}`);
        updateDraft((prev) => ({ ...prev, fonts: [...prev.fonts, font] }));
        show('success', `Шрифт «${font.family}» подключён`);
      } catch (error) {
        show('error', toErrorMessage(error, 'Не удалось загрузить шрифт'));
      } finally {
        setUploading(null);
      }
    },
    [canEdit, show, updateDraft]
  );

  const removeFont = useCallback(
    (id: string) => {
      if (!canEdit) return;
      updateDraft((prev) => ({ ...prev, fonts: prev.fonts.filter((font) => font.id !== id) }));
    },
    [canEdit, updateDraft]
  );

  const handleTestPhotoSelect = useCallback(async (file: File | null) => {
    if (file === null) {
      setTestPhoto(null);
      return;
    }
    try {
      setTestPhoto(await loadImageFromFile(file));
    } catch {
      setTestPhoto(null);
    }
  }, []);

  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  /** Цвет пикселя исходного PNG (до замен) — для пипетки. */
  const pickColorAt = useCallback(
    (point: { x: number; y: number }): string | null => {
      const image = draftTemplate?.assets.image;
      if (!image) return null;
      let canvas = sampleCanvasRef.current;
      if (!canvas || canvas.width !== image.naturalWidth || canvas.height !== image.naturalHeight) {
        canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const g = canvas.getContext('2d', { willReadFrequently: true });
        if (!g) return null;
        g.drawImage(image, 0, 0);
        sampleCanvasRef.current = canvas;
      }
      const g = canvas.getContext('2d', { willReadFrequently: true });
      if (!g) return null;
      const data = g.getImageData(
        Math.min(canvas.width - 1, Math.max(0, Math.floor(point.x))),
        Math.min(canvas.height - 1, Math.max(0, Math.floor(point.y))),
        1,
        1
      ).data;
      return rgbToHex([data[0], data[1], data[2]]);
    },
    [draftTemplate]
  );

  const handlePickColor = useCallback(
    (point: { x: number; y: number }) => {
      const color = pickColorAt(point);
      if (!color) return;
      if (picking === 'background') updateConfig({ backgroundColor: color });
      if (picking === 'rule-from' && selectedRuleId) updateRule(selectedRuleId, { from: color });
      setPicking(null);
    },
    [picking, pickColorAt, selectedRuleId, updateConfig, updateRule]
  );

  useEffect(() => {
    if (!picking) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPicking(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [picking]);

  /** Включает/выключает пипетку для конкретной цели; повторный клик по той же цели отменяет. */
  const startPick = useCallback(
    (target: PickTarget, ruleId?: string) => {
      if (!canEdit) return;
      setPicking((current) => (current === target ? null : target));
      if (ruleId) setSelectedRuleId(ruleId);
    },
    [canEdit]
  );

  /** Пипетка с панели инструментов: работает с выбранной заменой, а если её нет — с фоном. */
  const togglePicking = useCallback(() => {
    if (selectedRuleId) startPick('rule-from', selectedRuleId);
    else startPick('background');
  }, [selectedRuleId, startPick]);

  const handleSave = useCallback(async () => {
    if (!canEdit || !draft) return;
    const normalized = normalizePhotoTemplateConfig(draft);
    if (!normalized) {
      show('error', 'В шаблоне нет макета — загрузите PNG');
      return;
    }
    setSaving(true);
    try {
      const response = await savePhotoTemplateConfig(
        normalized as unknown as Record<string, unknown>
      );
      const saved = normalizePhotoTemplateConfig(response.config) ?? normalized;
      setSavedConfig(saved);
      setDraft(saved);
      show('success', 'Шаблон сохранён');
    } catch (error) {
      show('error', toErrorMessage(error, 'Не удалось сохранить шаблон'));
    } finally {
      setSaving(false);
    }
  }, [canEdit, draft, show]);

  const handleReset = useCallback(() => {
    if (savedConfig) setDraft(savedConfig);
    setSelectedZoneId(null);
    setSelectedRuleId(null);
    setPicking(null);
  }, [savedConfig]);

  const selectedZone = useMemo(
    () => draft?.zones.find((zone) => zone.id === selectedZoneId) ?? null,
    [draft, selectedZoneId]
  );
  const selectedRule = useMemo(
    () => draft?.colorReplacements.find((rule) => rule.id === selectedRuleId) ?? null,
    [draft, selectedRuleId]
  );

  const stageItems = useMemo<StageItem[]>(() => {
    if (!draft) return [];
    const { photoWindow } = draft;
    return [
      {
        id: PHOTO_WINDOW_ITEM_ID,
        kind: 'window',
        rect: photoWindow,
        label: 'Окно под фото',
        enabled: true,
      },
      ...draft.zones.map((zone) => ({
        id: zone.id,
        kind: zone.type,
        rect: zone,
        label: zone.name || (zone.type === 'text' ? 'Текст' : 'Картинка'),
        enabled: zone.enabled,
      })),
    ];
  }, [draft]);

  const testFraming = useMemo(
    () =>
      draft ? defaultFraming(draft.image.width, draft.image.height, draft.photoWindow.fit) : null,
    [draft]
  );

  return {
    loading,
    loadError,
    draftError,
    canEdit,
    draft,
    draftTemplate,
    dirty: Boolean(draft && savedConfig && JSON.stringify(draft) !== JSON.stringify(savedConfig)),
    saving,
    uploading,
    message,
    fontWarnings: draftTemplate?.failedFonts ?? [],
    selectedZone,
    selectedZoneId,
    selectedRule,
    selectedRuleId,
    picking,
    stageItems,
    fontFamilies: draft ? getTemplateFontFamilies(draft) : [],
    testPhoto,
    testFraming,
    // действия
    selectZone: setSelectedZoneId,
    selectRule: setSelectedRuleId,
    startPick,
    togglePicking,
    updateConfig,
    updatePhotoWindow,
    updateRule,
    addRule,
    removeRule,
    addTextZone,
    addImageZone,
    updateZone,
    removeZone,
    moveZone,
    changeItemRect,
    uploadTemplateImage: handleUploadTemplateImage,
    detectWindow: handleDetectWindow,
    windowFullSize: handleWindowFullSize,
    uploadZoneImage: handleZoneImageUpload,
    uploadFont: handleFontUpload,
    removeFont,
    selectTestPhoto: handleTestPhotoSelect,
    pickColor: handlePickColor,
    save: handleSave,
    reset: handleReset,
  };
}

export type PhotoTemplatePageModel = ReturnType<typeof usePhotoTemplatePage>;
