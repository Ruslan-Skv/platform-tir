'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

import type { BuiltinTemplate } from '@/features/photo-template/document/builtin-templates';
import { normalizeAnyDocument } from '@/features/photo-template/document/dispatch';
import { createEmptyDocument } from '@/features/photo-template/document/template-document';
import {
  importTemplateExport,
  parseTemplateExport,
} from '@/features/photo-template/editor/export-template';
import {
  buildTemplateFile,
  buildTemplatePngBlob,
} from '@/features/photo-template/editor/template-files';
import { useTemplateFonts } from '@/features/photo-template/hooks/useTemplateFonts';
import { downloadBlob, downloadJson, safeFileName } from '@/features/photo-template/lib/download';
import {
  type AdminPhotoTemplate,
  addPhotoTemplateFont,
  createPhotoTemplate,
  deletePhotoTemplate,
  getPhotoTemplates,
  setDefaultPhotoTemplate,
  updatePhotoTemplate,
  uploadPhotoTemplateAsset,
} from '@/shared/api/admin-photo';

import { editorPath, toConfigRecord, uniqueName } from '../photo-template-library.utils';

export interface LibraryMessage {
  type: 'success' | 'error';
  text: string;
}

export interface CreateBlankInput {
  name: string;
  width: number;
  height: number;
}

const MESSAGE_DURATION_MS = 5000;

/** Состояние страницы «Фотошоп»: список и действия над шаблонами. */
export function usePhotoTemplateLibrary() {
  const router = useRouter();
  const fonts = useTemplateFonts();

  const [templates, setTemplates] = useState<AdminPhotoTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  /** Список загружается заново по кнопке перезагрузки: кнопка в это время крутится */
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<LibraryMessage | null>(null);
  /** Ключ действия, которое выполняется: кнопки с ним выключены и показывают ход работы */
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminPhotoTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showMessage = useCallback((type: LibraryMessage['type'], text: string) => {
    setMessage({ type, text });
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(null), MESSAGE_DURATION_MS);
  }, []);

  useEffect(
    () => () => {
      if (messageTimer.current) clearTimeout(messageTimer.current);
    },
    []
  );

  const toText = (error: unknown, fallback: string): string =>
    error instanceof Error && error.message ? error.message : fallback;

  const load = useCallback(async () => {
    try {
      setTemplates(await getPhotoTemplates());
      setLoadError(null);
    } catch (error) {
      setLoadError(toText(error, 'Не удалось загрузить шаблоны'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Заново загружает список шаблонов — кнопка перезагрузки в шапке раздела. */
  const reload = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  /** Выполняет действие с индикацией и сообщением об ошибке. */
  const run = async (key: string, fallback: string, action: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await action();
    } catch (error) {
      showMessage('error', toText(error, fallback));
    } finally {
      setBusyKey(null);
    }
  };

  const names = () => templates.map((template) => template.name);

  const createBlank = (input: CreateBlankInput) =>
    run('create', 'Не удалось создать шаблон', async () => {
      const created = await createPhotoTemplate({
        name: input.name.trim(),
        document: toConfigRecord(createEmptyDocument({ width: input.width, height: input.height })),
      });
      setCreateOpen(false);
      router.push(editorPath(created.id));
    });

  const createFromBuiltin = (builtin: BuiltinTemplate) =>
    run(`builtin:${builtin.id}`, 'Не удалось создать шаблон из заготовки', async () => {
      const created = await createPhotoTemplate({
        name: uniqueName(builtin.name, names()),
        document: toConfigRecord(builtin.document),
      });
      router.push(editorPath(created.id));
    });

  const duplicate = (template: AdminPhotoTemplate) =>
    run(`duplicate:${template.id}`, 'Не удалось дублировать шаблон', async () => {
      const created = await createPhotoTemplate({
        name: uniqueName(`${template.name} (копия)`, names()),
        document: template.document,
      });
      await load();
      showMessage('success', `Создана копия: «${created.name}»`);
    });

  const rename = (template: AdminPhotoTemplate, name: string) => {
    const trimmed = name.trim();
    if (trimmed === '' || trimmed === template.name) return;
    return run(`rename:${template.id}`, 'Не удалось переименовать шаблон', async () => {
      await updatePhotoTemplate(template.id, { name: trimmed });
      await load();
    });
  };

  const toggleEnabled = (template: AdminPhotoTemplate) =>
    run(`toggle:${template.id}`, 'Не удалось изменить состояние шаблона', async () => {
      await updatePhotoTemplate(template.id, { isEnabled: !template.isEnabled });
      await load();
      showMessage('success', template.isEnabled ? 'Шаблон выключен' : 'Шаблон включён');
    });

  const makeDefault = (template: AdminPhotoTemplate) =>
    run(`default:${template.id}`, 'Не удалось назначить основной шаблон', async () => {
      await setDefaultPhotoTemplate(template.id);
      await load();
      showMessage('success', `Основной шаблон — «${template.name}»`);
    });

  const remove = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      await deletePhotoTemplate(target.id);
      setDeleteTarget(null);
      await load();
      showMessage('success', 'Шаблон удалён. Вставленные раньше фото не изменились');
    } catch (error) {
      showMessage('error', toText(error, 'Не удалось удалить шаблон'));
    } finally {
      setDeleting(false);
    }
  };

  const editableDocument = (template: AdminPhotoTemplate) => {
    const document = normalizeAnyDocument(template.document);
    if (!document) throw new Error('Шаблон повреждён или записан в неизвестном формате');
    return document;
  };

  const downloadPng = (template: AdminPhotoTemplate) =>
    run(`png:${template.id}`, 'Не удалось скачать PNG', async () => {
      const blob = await buildTemplatePngBlob(editableDocument(template), fonts.files);
      downloadBlob(blob, `${safeFileName(template.name)}.png`);
    });

  const downloadFile = (template: AdminPhotoTemplate) =>
    run(`file:${template.id}`, 'Не удалось скачать файл шаблона', async () => {
      const file = await buildTemplateFile(editableDocument(template), template.name, fonts.files);
      downloadJson(file, `${safeFileName(template.name)}.photo-template.json`);
    });

  const importFile = (file: File) =>
    run('import', 'Не удалось импортировать шаблон', async () => {
      const parsed = parseTemplateExport(await file.text());
      const document = await importTemplateExport(parsed, {
        uploadAsset: uploadPhotoTemplateAsset,
        hasFont: (font) =>
          fonts.uploaded.some(
            (item) =>
              item.family === font.family &&
              item.weight === font.weight &&
              item.style === font.style
          ),
        addFont: addPhotoTemplateFont,
      });
      const created = await createPhotoTemplate({
        name: uniqueName(parsed.name, names()),
        document: toConfigRecord(document),
      });
      await Promise.all([fonts.reload(), load()]);
      showMessage('success', `Шаблон «${created.name}» импортирован`);
    });

  return {
    templates,
    loading,
    refreshing,
    loadError,
    reload,
    message,
    busyKey,
    createOpen,
    setCreateOpen,
    createBlank,
    createFromBuiltin,
    duplicate,
    rename,
    toggleEnabled,
    makeDefault,
    deleteTarget,
    setDeleteTarget,
    deleting,
    remove,
    downloadPng,
    downloadFile,
    importFile,
  };
}

export type PhotoTemplateLibraryModel = ReturnType<typeof usePhotoTemplateLibrary>;
