import { getPhotoTemplateConfig } from '@/shared/api/admin-photo';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';

import { ensureTextFontReady, loadTemplateFonts } from './fonts';
import { loadImageElement } from './images';
import { normalizePhotoTemplateConfig } from './photo-template-config';
import { createPskPresetConfig } from './photo-template-psk-preset';
import type {
  ImageZone,
  PhotoTemplateConfig,
  TemplateFont,
  TemplateZone,
  TextZone,
} from './photo-template.types';
import type { TemplateAssets } from './render';

/** Шаблон, готовый к отрисовке: конфиг, загруженный PNG, картинки зон и подключённые шрифты. */
export interface ReadyPhotoTemplate {
  config: PhotoTemplateConfig;
  assets: TemplateAssets;
  /** Кэш базовых слоёв движка рендера (см. createRenderContext) */
  baseCache: Map<string, HTMLCanvasElement>;
  /** Файлы шрифтов, которые не удалось прочитать — их зоны рисуются запасным шрифтом */
  failedFonts: TemplateFont[];
}

function isImageZoneWithSource(zone: TemplateZone): zone is ImageZone & { src: string } {
  return zone.type === 'image' && zone.enabled && typeof zone.src === 'string' && zone.src !== '';
}

function isActiveTextZone(zone: TemplateZone): zone is TextZone {
  return zone.type === 'text' && zone.enabled;
}

/** Конфиг с сервера; пока шаблон ни разу не сохраняли — преднастройка макета ПСК. */
export async function fetchPhotoTemplateConfig(): Promise<PhotoTemplateConfig> {
  const { config } = await getPhotoTemplateConfig();
  const normalized = normalizePhotoTemplateConfig(config);
  return normalized ?? createPskPresetConfig();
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
