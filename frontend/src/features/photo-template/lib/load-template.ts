import { publicUploadUrl } from '@/shared/lib/public-upload-url';

import type { TemplateDocument, TextLayer } from '../document/types';
import { ensureTextFontReady, loadTemplateFonts } from './fonts';
import { loadImageElement } from './images';
import type {
  ImageZone,
  PhotoTemplateConfig,
  TemplateFont,
  TemplateZone,
  TextZone,
} from './photo-template.types';
import type { TemplateAssets } from './render';

/** Шаблон прежнего формата (PNG-макет), готовый к отрисовке. */
export interface ReadyPhotoTemplate {
  config: PhotoTemplateConfig;
  assets: TemplateAssets;
  /** Кэш базовых слоёв движка рендера (см. createRenderContext) */
  baseCache: Map<string, HTMLCanvasElement>;
  /** Файлы шрифтов, которые не удалось прочитать — их зоны рисуются запасным шрифтом */
  failedFonts: TemplateFont[];
}

/** Шаблон в формате слоёв, готовый к отрисовке. */
export interface ReadyLayeredTemplate {
  config: TemplateDocument;
  /** Картинки слоёв и фона по адресу src; что не загрузилось — отсутствует */
  images: Map<string, HTMLImageElement>;
  /** Кэш собранных картинок слоёв с подложками и заменами цветов */
  baseCache: Map<string, HTMLCanvasElement>;
  failedFonts: TemplateFont[];
}

/** Любой шаблон, готовый к отрисовке; движок выбирается по версии конфига. */
export type AnyReadyTemplate = ReadyPhotoTemplate | ReadyLayeredTemplate;

export function isLayeredReady(ready: AnyReadyTemplate): ready is ReadyLayeredTemplate {
  return ready.config.version === 2;
}

function isImageZoneWithSource(zone: TemplateZone): zone is ImageZone & { src: string } {
  return zone.type === 'image' && zone.enabled && typeof zone.src === 'string' && zone.src !== '';
}

function isActiveTextZone(zone: TemplateZone): zone is TextZone {
  return zone.type === 'text' && zone.enabled;
}

export async function loadPhotoTemplate(config: PhotoTemplateConfig): Promise<ReadyPhotoTemplate> {
  const [image, failedFonts] = await Promise.all([
    loadImageElement(publicUploadUrl(config.image.url)),
    loadTemplateFonts(config.fonts),
  ]);

  // картинки зон: что не загрузилось, остаётся закрашенным подложкой — пусть зона не пропадает молча
  const zoneImages = new Map<string, HTMLImageElement>();
  await Promise.all(
    config.zones.filter(isImageZoneWithSource).map(async (zone) => {
      try {
        zoneImages.set(zone.id, await loadImageElement(publicUploadUrl(zone.src)));
      } catch {
        // зона без картинки: в превью видно, что подложка пустая
      }
    })
  );

  await Promise.all(
    config.zones
      .filter(isActiveTextZone)
      .map((zone) => ensureTextFontReady(zone.fontFamily, zone.fontWeight, zone.italic))
  );

  return {
    config,
    assets: { image, zoneImages },
    baseCache: new Map(),
    failedFonts,
  };
}

/** Файлы шрифтов, которые нужны текстовым слоям документа, из переданного списка доступных. */
export function pickDocumentFonts(
  document: TemplateDocument,
  available: readonly TemplateFont[]
): TemplateFont[] {
  const wanted = new Set<string>();
  for (const layer of document.layers) {
    if (layer.type !== 'text' || !layer.visible) continue;
    wanted.add(`${layer.fontFamily}|${layer.fontWeight}|${layer.italic ? 'italic' : 'normal'}`);
  }
  return available.filter((font) => wanted.has(`${font.family}|${font.weight}|${font.style}`));
}

// Кэш уровня модуля: переживает повторные заходы на страницу и переключение шаблонов
const imageCache = new Map<string, Promise<HTMLImageElement>>();

function loadImageCached(src: string): Promise<HTMLImageElement> {
  let pending = imageCache.get(src);
  if (!pending) {
    pending = loadImageElement(src);
    imageCache.set(src, pending);
    // неудачную загрузку не запоминаем — после исправления файл должен загрузиться заново
    pending.catch(() => imageCache.delete(src));
  }
  return pending;
}

export async function loadLayeredTemplate(
  document: TemplateDocument,
  fontFiles: readonly TemplateFont[]
): Promise<ReadyLayeredTemplate> {
  const srcs = new Set<string>();
  if (document.canvas.background.type === 'image' && document.canvas.background.src) {
    srcs.add(document.canvas.background.src);
  }
  for (const layer of document.layers) {
    if (layer.type === 'picture' && layer.src) srcs.add(layer.src);
  }

  const [images, failedFonts] = await Promise.all([
    (async () => {
      const loaded = new Map<string, HTMLImageElement>();
      await Promise.all(
        Array.from(srcs).map(async (src) => {
          try {
            loaded.set(src, await loadImageCached(publicUploadUrl(src)));
          } catch {
            // картинка слоя не загрузилась — слой останется закрашенным подложкой
          }
        })
      );
      return loaded;
    })(),
    (async () => {
      const failed = await loadTemplateFonts(pickDocumentFonts(document, fontFiles));
      await Promise.all(
        document.layers
          .filter((layer): layer is TextLayer => layer.type === 'text' && layer.visible)
          .map((layer) => ensureTextFontReady(layer.fontFamily, layer.fontWeight, layer.italic))
      );
      return failed;
    })(),
  ]);

  return { config: document, images, baseCache: new Map(), failedFonts };
}

/** Готовит к отрисовке документ любого формата. */
export async function loadAnyTemplate(
  document: PhotoTemplateConfig | TemplateDocument,
  fontFiles: readonly TemplateFont[] = []
): Promise<AnyReadyTemplate> {
  return document.version === 2
    ? loadLayeredTemplate(document, fontFiles)
    : loadPhotoTemplate(document);
}
