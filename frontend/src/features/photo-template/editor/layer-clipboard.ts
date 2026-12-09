import { normalizePastedLayer } from '../document/template-document';
import type { TemplateLayer } from '../document/types';
import { createTemplateId } from '../lib/photo-template-config';

/**
 * Слой в буфере обмена редактора: им переносят слои между шаблонами. Лежит в браузере:
 * картинки слоя лежат на том же сервере и доступны любому шаблону по своему адресу.
 */
export const LAYER_CLIPBOARD_FORMAT = 'platform-tir/photo-template-layer';
export const LAYER_CLIPBOARD_KEY = 'photo-template-editor.layer-clipboard';

export interface LayerClipboardRecord {
  format: typeof LAYER_CLIPBOARD_FORMAT;
  version: 1;
  /** Слой, как он записан в документе */
  layer: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Кладёт слой в буфер и возвращает ту же запись — её показывает редактор, где скопировали. */
export function writeLayerClipboard(layer: TemplateLayer): LayerClipboardRecord {
  const record: LayerClipboardRecord = { format: LAYER_CLIPBOARD_FORMAT, version: 1, layer };
  try {
    window.localStorage.setItem(LAYER_CLIPBOARD_KEY, JSON.stringify(record));
  } catch {
    throw new Error('Браузер не разрешил сохранить слой в буфере обмена');
  }
  return record;
}

/** Слой в буфере; null — буфер пуст или в нём чужая запись. */
export function readLayerClipboard(): LayerClipboardRecord | null {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(LAYER_CLIPBOARD_KEY) ?? 'null');
    if (!isRecord(raw) || raw.format !== LAYER_CLIPBOARD_FORMAT || !isRecord(raw.layer)) {
      return null;
    }
    return { format: LAYER_CLIPBOARD_FORMAT, version: 1, layer: raw.layer };
  } catch {
    // хранилище недоступно или запись повреждена — считаем буфер пустым
    return null;
  }
}

/** Название слоя в буфере — для подсказки у кнопки «Вставить слой». */
export function layerClipboardName(record: LayerClipboardRecord | null): string {
  const name = (record?.layer as Record<string, unknown> | undefined)?.name;
  return typeof name === 'string' ? name : '';
}

/**
 * Слой, который встанет в документ: новый id, видимый и разблокированный.
 * null — буфер пуст или место под фото: оно в шаблоне одно и не переносится.
 */
export function pastedLayer(
  record: LayerClipboardRecord | null,
  size: { width: number; height: number }
): TemplateLayer | null {
  const layer = record ? normalizePastedLayer(record.layer, size) : null;
  if (!layer) return null;
  return { ...layer, id: createTemplateId(layer.type), visible: true, locked: false };
}

/** Куда вставить слой: над выделенным, а если ничего не выделено — наверх. */
export function pasteLayerIndex(
  layers: readonly TemplateLayer[],
  selectedLayerId: string | null
): number {
  const selected = layers.findIndex((layer) => layer.id === selectedLayerId);
  return selected < 0 ? layers.length : selected + 1;
}
