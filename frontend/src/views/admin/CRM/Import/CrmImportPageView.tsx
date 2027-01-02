'use client';

import { CRM_IMPORT_KINDS } from '@/shared/api/crm/admin-crm-import';

import styles from './CrmImportPage.module.css';
import { CrmImportPreviewTable } from './CrmImportPreviewTable';
import { CrmImportResults, CrmImportRuns } from './CrmImportResults';
import { CRM_IMPORT_PAGE_LABELS as L } from './crm-import-page.constants';
import type { CrmImportPageModel } from './hooks/useCrmImportPage';

type Props = { model: CrmImportPageModel };

export function CrmImportPageView({ model }: Props) {
  const {
    kind,
    meta,
    metaError,
    file,
    fileInputKey,
    preview,
    previewError,
    busy,
    result,
    applyError,
  } = model;
  const kindLabel = L.kinds[kind];
  const kindMeta = meta?.kinds.find((k) => k.id === kind) ?? null;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{L.title}</h1>
          <p className={styles.subtitle}>{L.subtitle}</p>
        </div>
      </div>

      <div className={styles.tabs} role="tablist" aria-label={L.title}>
        {CRM_IMPORT_KINDS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === kind}
            className={id === kind ? styles.tabActive : styles.tab}
            onClick={() => model.selectKind(id)}
            disabled={busy !== null}
          >
            {L.kinds[id]}
          </button>
        ))}
      </div>

      {metaError ? <p className={styles.error}>{metaError}</p> : null}

      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2 className={styles.subtitle}>{kindLabel}</h2>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void model.downloadTemplate()}
            disabled={busy !== null}
          >
            {busy === 'template' ? '…' : L.template}
          </button>
        </div>
        {kindMeta ? (
          <p className={styles.hint}>
            Колонки:{' '}
            {kindMeta.columns.map((c) => (c.required ? `${c.label} *` : c.label)).join(', ')}.
            Звёздочкой — обязательные.
          </p>
        ) : null}

        <div className={styles.fileRow}>
          <label className={styles.fileLabel}>
            <span className={styles.fileLabelText}>{L.fileLabel}</span>
            <input
              key={fileInputKey}
              type="file"
              accept=".xlsx,.xls,.csv,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              disabled={busy !== null}
              onChange={(e) => model.chooseFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <span className={styles.hint}>{L.fileHint}</span>
        </div>
        {file ? <p className={styles.file}>{file.name}</p> : null}

        {previewError ? <p className={styles.error}>{previewError}</p> : null}

        {preview && meta ? (
          <>
            <CrmImportPreviewTable preview={preview} meta={meta} />
            <OptionsRow model={model} />
            <div className={styles.actions}>
              <button
                data-admin-mutation
                type="button"
                className={styles.primaryButton}
                disabled={busy !== null || model.importableCount === 0}
                onClick={() => void model.runApply()}
              >
                {busy === 'apply' ? L.applying : L.apply(model.importableCount)}
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => model.chooseFile(null)}
                disabled={busy !== null}
              >
                {L.newFile}
              </button>
            </div>
          </>
        ) : (
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={!model.canPreview}
              onClick={() => void model.runPreview()}
            >
              {busy === 'preview' ? L.previewing : L.preview}
            </button>
          </div>
        )}
      </section>

      {applyError ? <p className={styles.error}>{applyError}</p> : null}
      {result ? <CrmImportResults result={result} /> : null}

      <CrmImportRuns runs={model.runs} />
    </div>
  );
}

function OptionsRow({ model }: Props) {
  return (
    <div className={styles.options}>
      <h3 className={styles.subtitleSmall}>{L.options.title}</h3>
      {model.preview?.kind === 'customers' ? (
        <label className={styles.optionLabel}>
          {L.options.existingCustomers}:{' '}
          <select
            value={model.existingCustomers}
            onChange={(e) => model.setExistingCustomers(e.target.value as 'update' | 'skip')}
            disabled={model.busy !== null}
          >
            <option value="update">{L.options.existingUpdate}</option>
            <option value="skip">{L.options.existingSkip}</option>
          </select>
        </label>
      ) : null}
      {model.preview && model.preview.kind !== 'customers' ? (
        <label className={styles.optionLabel}>
          <input
            type="checkbox"
            checked={model.createCustomers}
            onChange={(e) => model.setCreateCustomers(e.target.checked)}
            disabled={model.busy !== null}
          />{' '}
          {L.options.createCustomers}
        </label>
      ) : null}
    </div>
  );
}
