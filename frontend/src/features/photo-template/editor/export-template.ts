import { normalizeTemplateDocument } from '../document/template-document';
import type { TemplateDocument } from '../document/types';
import type { TemplateFont } from '../lib/photo-template.types';

/** Файл шаблона: документ со встроенными картинками и шрифтами — для переноса между серверами. */
export const TEMPLATE_FILE_FORMAT = 'platform-tir/photo-template';
export const TEMPLATE_FILE_VERSION = 1;

export interface EmbeddedTemplateFont {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  fileName: string;
  /** Содержимое файла, data URL */
  data: string;
}

export interface TemplateExportFile {
  format: typeof TEMPLATE_FILE_FORMAT;
  version: number;
  name: string;
  exportedAt: string;
  document: TemplateDocument;
  /** Картинки документа с содержимым прямо в файле: адрес в документе → data URL */
  assets: Record<string, string>;
  /** Файлы загруженных шрифтов, на которые ссылается документ */
  fonts: EmbeddedTemplateFont[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Адреса всех картинок документа: слои-картинки и фон. */
export function collectDocumentImages(document: TemplateDocument): string[] {
  const srcs = new Set<string>();
  const { background } = document.canvas;
  if (background.type === 'image' && background.src) srcs.add(background.src);
  for (const layer of document.layers) {
    if (layer.type === 'picture' && layer.src) srcs.add(layer.src);
  }
  return Array.from(srcs);
}

/** Подставляет новые адреса картинок (старый → новый) — после загрузки файлов на сервер. */
export function replaceDocumentImages(
  document: TemplateDocument,
  mapping: ReadonlyMap<string, string>
): TemplateDocument {
  const swap = (src: string): string => mapping.get(src) ?? src;
  const { background } = document.canvas;
  return {
    ...document,
    canvas: {
      ...document.canvas,
      background:
        background.type === 'image' ? { ...background, src: swap(background.src) } : background,
    },
    layers: document.layers.map((layer) =>
      layer.type === 'picture' ? { ...layer, src: swap(layer.src) } : layer
    ),
  };
}

/** Файлы шрифтов, без которых текст документа на другом сервере нарисуется запасным. */
export function collectDocumentFonts(
  document: TemplateDocument,
  available: readonly TemplateFont[]
): TemplateFont[] {
  // шрифты сайта и встроенной библиотеки есть в любой установке — их в файл не кладём
  const candidates = available.filter((font) => !font.id.startsWith('preset:'));
  const picked = new Map<string, TemplateFont>();
  for (const layer of document.layers) {
    if (layer.type !== 'text') continue;
    const font = candidates.find(
      (item) =>
        item.family === layer.fontFamily &&
        item.weight === layer.fontWeight &&
        item.style === (layer.italic ? 'italic' : 'normal')
    );
    if (font) picked.set(font.id, font);
  }
  return Array.from(picked.values());
}

async function readDataUrl(url: string, label: string): Promise<string> {
  // уже data URL — читать нечего, а fetch по нему политика безопасности и не пропустит
  if (url.startsWith('data:')) return url;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Не удалось прочитать ${label} (HTTP ${response.status})`);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Не удалось прочитать ${label}`));
    reader.readAsDataURL(blob);
  });
}

/** Собирает файл шаблона: скачивает картинки и шрифты и вкладывает их содержимое. */
export async function buildTemplateExport(
  document: TemplateDocument,
  name: string,
  fontFiles: readonly TemplateFont[]
): Promise<TemplateExportFile> {
  const images = collectDocumentImages(document);
  const fonts = collectDocumentFonts(document, fontFiles);
  const [assetData, fontData] = await Promise.all([
    Promise.all(images.map((src) => readDataUrl(src, 'картинку шаблона'))),
    Promise.all(fonts.map((font) => readDataUrl(font.url, 'файл шрифта'))),
  ]);

  const assets: Record<string, string> = {};
  images.forEach((src, index) => {
    assets[src] = assetData[index];
  });

  return {
    format: TEMPLATE_FILE_FORMAT,
    version: TEMPLATE_FILE_VERSION,
    name,
    exportedAt: new Date().toISOString(),
    document,
    assets,
    fonts: fonts.map((font, index) => ({
      family: font.family,
      weight: font.weight,
      style: font.style,
      fileName: font.fileName,
      data: fontData[index],
    })),
  };
}

/** Читает файл шаблона; бросает ошибку с понятным текстом, если файл чужой или битый. */
export function parseTemplateExport(text: string): TemplateExportFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Файл не читается как JSON — это не файл шаблона');
  }
  if (!isRecord(raw) || raw.format !== TEMPLATE_FILE_FORMAT) {
    throw new Error('Это не файл шаблона фото');
  }
  if (!isRecord(raw.assets) || !Array.isArray(raw.fonts)) {
    throw new Error('Файл шаблона повреждён: в нём нет вложенных файлов');
  }

  const document = normalizeTemplateDocument(raw.document);
  if (!document) throw new Error('Файл шаблона повреждён: документ не разобран');
  for (const src of collectDocumentImages(document)) {
    if (typeof raw.assets[src] !== 'string') {
      throw new Error(`В файле нет картинки, которая нужна шаблону: ${src}`);
    }
  }

  const fonts: EmbeddedTemplateFont[] = [];
  for (const item of raw.fonts) {
    if (
      !isRecord(item) ||
      typeof item.family !== 'string' ||
      typeof item.data !== 'string' ||
      typeof item.fileName !== 'string' ||
      !item.data.startsWith('data:')
    ) {
      continue;
    }
    fonts.push({
      family: item.family,
      weight: typeof item.weight === 'number' ? item.weight : 400,
      style: item.style === 'italic' ? 'italic' : 'normal',
      fileName: item.fileName,
      data: item.data,
    });
  }

  return {
    format: TEMPLATE_FILE_FORMAT,
    version: typeof raw.version === 'number' ? raw.version : TEMPLATE_FILE_VERSION,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Шаблон',
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    document,
    assets: raw.assets as Record<string, string>,
    fonts,
  };
}

/**
 * data URL → MIME-тип и байты; null — если это не data URL или он не читается.
 * Ждёт base64-запись: так вкладывает файлы выгрузка шаблона, другой в файле не бывает.
 */
export function parseDataUrl(
  dataUrl: string
): { type: string; bytes: Uint8Array<ArrayBuffer> } | null {
  const match = /^data:([^,;]*)([^,]*);base64,([\s\S]*)$/i.exec(dataUrl);
  if (!match) return null;
  try {
    const binary = atob(match[3].replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return { type: match[1].toLowerCase() || 'application/octet-stream', bytes };
  } catch {
    return null;
  }
}

/**
 * Из data URL — файл, который можно отправить на сервер как обычную загрузку.
 * Читается напрямую, без fetch: политика безопасности страницы разрешает запросы
 * только своим адресам, и на проде fetch по data:… блокируется.
 */
export async function dataUrlToFile(dataUrl: string, fileName: string): Promise<File> {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) throw new Error(`Файл шаблона повреждён: не читается вложенный файл «${fileName}»`);
  return new File([parsed.bytes], fileName, { type: parsed.type });
}

function fileNameOf(src: string): string {
  const name = src.split('?')[0].split('/').pop() ?? '';
  return name !== '' ? name : 'asset';
}

export interface TemplateImportDeps {
  uploadAsset(file: File): Promise<{ url: string }>;
  hasFont(font: { family: string; weight: number; style: 'normal' | 'italic' }): boolean;
  addFont(input: {
    family: string;
    weight: number;
    style: 'normal' | 'italic';
    url: string;
    fileName: string;
  }): Promise<unknown>;
}

/**
 * Переносит вложенные файлы на сервер и возвращает документ с новыми адресами.
 * Шрифты, которые уже есть в библиотеке, повторно не загружаются.
 */
export async function importTemplateExport(
  file: TemplateExportFile,
  deps: TemplateImportDeps
): Promise<TemplateDocument> {
  const mapping = new Map<string, string>();
  for (const [src, data] of Object.entries(file.assets)) {
    const { url } = await deps.uploadAsset(await dataUrlToFile(data, fileNameOf(src)));
    mapping.set(src, url);
  }

  for (const font of file.fonts) {
    if (deps.hasFont(font)) continue;
    const { url } = await deps.uploadAsset(await dataUrlToFile(font.data, font.fileName));
    await deps.addFont({
      family: font.family,
      weight: font.weight,
      style: font.style,
      url,
      fileName: font.fileName,
    });
  }

  return replaceDocumentImages(file.document, mapping);
}
