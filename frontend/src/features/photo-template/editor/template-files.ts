import {
  type AnyTemplateDocument,
  templateOwnFonts,
  toEditableDocument,
} from '../document/dispatch';
import { canvasToPngBlob } from '../engine/export-png';
import { renderTemplate } from '../engine/render-template';
import { loadAnyTemplate } from '../lib/load-template';
import type { TemplateFont } from '../lib/photo-template.types';
import { type TemplateExportFile, buildTemplateExport } from './export-template';

function allFonts(
  document: AnyTemplateDocument,
  libraryFonts: readonly TemplateFont[]
): TemplateFont[] {
  return [...libraryFonts, ...templateOwnFonts(document)];
}

/**
 * PNG-макет шаблона в полном разрешении холста: без снимка, окно под фото прозрачное.
 * Прежний макет переводится в слои — иначе окно окажется закрашенным цветом подложки.
 */
export async function buildTemplatePngBlob(
  document: AnyTemplateDocument,
  libraryFonts: readonly TemplateFont[]
): Promise<Blob> {
  const editable = toEditableDocument(document);
  const ready = await loadAnyTemplate(editable, allFonts(document, libraryFonts));
  return canvasToPngBlob(renderTemplate(ready, 1, { erasePhoto: true }));
}

/** Файл шаблона с вложенными картинками и шрифтами — для переноса на другой сервер. */
export async function buildTemplateFile(
  document: AnyTemplateDocument,
  name: string,
  libraryFonts: readonly TemplateFont[]
): Promise<TemplateExportFile> {
  return buildTemplateExport(toEditableDocument(document), name, allFonts(document, libraryFonts));
}
