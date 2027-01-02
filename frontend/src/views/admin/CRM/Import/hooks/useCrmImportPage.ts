'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  type CrmImportApplyOptions,
  type CrmImportApplyResult,
  type CrmImportKind,
  type CrmImportMeta,
  type CrmImportPreview,
  type CrmImportRun,
  applyCrmImport,
  downloadBlob,
  fetchCrmImportMeta,
  fetchCrmImportRuns,
  fetchCrmImportTemplate,
  previewCrmImport,
} from '@/shared/api/crm/admin-crm-import';

const TEMPLATE_NAMES: Record<CrmImportKind, string> = {
  customers: 'Шаблон импорта — Клиенты.xlsx',
  measurements: 'Шаблон импорта — Замеры.xlsx',
  contracts: 'Шаблон импорта — Договоры.xlsx',
};

export type CrmImportPageModel = {
  kind: CrmImportKind;
  meta: CrmImportMeta | null;
  metaError: string | null;
  file: File | null;
  fileInputKey: number;
  preview: CrmImportPreview | null;
  previewError: string | null;
  busy: 'template' | 'preview' | 'apply' | null;
  existingCustomers: 'update' | 'skip';
  createCustomers: boolean;
  result: CrmImportApplyResult | null;
  applyError: string | null;
  runs: CrmImportRun[];
  canPreview: boolean;
  importableCount: number;
  selectKind: (kind: CrmImportKind) => void;
  downloadTemplate: () => Promise<void>;
  chooseFile: (file: File | null) => void;
  runPreview: () => Promise<void>;
  runApply: () => Promise<void>;
  setExistingCustomers: (value: 'update' | 'skip') => void;
  setCreateCustomers: (value: boolean) => void;
};

export function useCrmImportPage(): CrmImportPageModel {
  const [kind, setKind] = useState<CrmImportKind>('customers');
  const [meta, setMeta] = useState<CrmImportMeta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  // Сброс <input type="file"> после выбора другого вида: тот же файл можно выбрать заново.
  const [fileInputKey, setFileInputKey] = useState(0);
  const [preview, setPreview] = useState<CrmImportPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [busy, setBusy] = useState<CrmImportPageModel['busy']>(null);
  const [existingCustomers, setExistingCustomers] = useState<'update' | 'skip'>('update');
  const [createCustomers, setCreateCustomers] = useState(true);
  const [result, setResult] = useState<CrmImportApplyResult | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [runs, setRuns] = useState<CrmImportRun[]>([]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [loaded, loadedRuns] = await Promise.all([
          fetchCrmImportMeta(),
          fetchCrmImportRuns().catch(() => [] as CrmImportRun[]),
        ]);
        if (!alive) return;
        setMeta(loaded);
        setRuns(loadedRuns);
      } catch {
        if (alive) setMetaError('Не удалось загрузить справочник импорта');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const resetPreview = useCallback(() => {
    setPreview(null);
    setPreviewError(null);
    setResult(null);
    setApplyError(null);
  }, []);

  const selectKind = useCallback(
    (next: CrmImportKind) => {
      setKind(next);
      setFile(null);
      setFileInputKey((key) => key + 1);
      resetPreview();
    },
    [resetPreview]
  );

  const chooseFile = useCallback(
    (next: File | null) => {
      setFile(next);
      resetPreview();
    },
    [resetPreview]
  );

  const downloadTemplate = useCallback(async () => {
    setBusy('template');
    try {
      const blob = await fetchCrmImportTemplate(kind);
      downloadBlob(blob, TEMPLATE_NAMES[kind]);
    } catch {
      setMetaError('Не удалось скачать шаблон');
    } finally {
      setBusy(null);
    }
  }, [kind]);

  const runPreview = useCallback(async () => {
    if (!file) return;
    setBusy('preview');
    setPreviewError(null);
    try {
      setPreview(await previewCrmImport(kind, file));
    } catch (err) {
      setPreview(null);
      setPreviewError(err instanceof Error ? err.message : 'Не удалось прочитать файл');
    } finally {
      setBusy(null);
    }
  }, [file, kind]);

  const importableCount = useMemo(() => {
    if (!preview) return 0;
    const { ready, existing } = preview.summary;
    // Повторы в файле обрабатываются как повторы (пропуск или дополнение) — в счётчик не входят.
    return ready + existing;
  }, [preview]);

  const runApply = useCallback(async () => {
    if (!file || !preview) return;
    setBusy('apply');
    setApplyError(null);
    const options: CrmImportApplyOptions =
      kind === 'customers' ? { existingCustomers } : { createCustomers };
    try {
      const applied = await applyCrmImport(kind, file, options);
      setResult(applied);
      // После импорта карточки существуют — предпросмотр того же файла покажет другое состояние.
      setPreview(null);
      setFileInputKey((key) => key + 1);
      setFile(null);
      try {
        setRuns(await fetchCrmImportRuns());
      } catch {
        // журнал — вспомогательный, ошибку не показываем
      }
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : 'Не удалось применить импорт');
    } finally {
      setBusy(null);
    }
  }, [file, preview, kind, existingCustomers, createCustomers]);

  const canPreview = file != null && busy == null;

  return {
    kind,
    meta,
    metaError,
    file,
    fileInputKey,
    preview,
    previewError,
    busy,
    existingCustomers,
    createCustomers,
    result,
    applyError,
    runs,
    canPreview,
    importableCount,
    selectKind,
    downloadTemplate,
    chooseFile,
    runPreview,
    runApply,
    setExistingCustomers,
    setCreateCustomers,
  };
}
