'use client';

import type {
  CrmImportIssue,
  CrmImportPreviewRow,
  CrmImportRowStatus,
} from '@/shared/api/crm/admin-crm-import';

import styles from './CrmImportPage.module.css';
import { CRM_IMPORT_PAGE_LABELS as L } from './crm-import-page.constants';
import type { CrmImportPageModel } from './hooks/useCrmImportPage';

const STATUS_CLASS: Record<CrmImportRowStatus, string> = {
  ready: styles.statusReady,
  existing: styles.statusExisting,
  duplicate: styles.statusDuplicate,
  error: styles.statusError,
};

/** Таблица предпросмотра: прочитанные значения, замечания и связь с существующими записями. */
export function CrmImportPreviewTable({
  preview,
  meta,
}: {
  preview: NonNullable<CrmImportPageModel['preview']>;
  meta: NonNullable<CrmImportPageModel['meta']>;
}) {
  const columns = meta.kinds.find((k) => k.id === preview.kind)?.columns ?? [];
  const usedKeys = preview.mapping.map((m) => m.key).filter((key): key is string => key != null);
  const orderedColumns = columns.filter((column) => usedKeys.includes(column.key));

  return (
    <div className={styles.previewBlock}>
      <div className={styles.summary}>
        <span>
          <strong>{preview.summary.total}</strong> {L.summary.total}
        </span>
        <span className={styles.summaryReady}>
          <strong>{preview.summary.ready}</strong> {L.summary.ready}
        </span>
        <span className={styles.summaryExisting}>
          <strong>{preview.summary.existing}</strong> {L.summary.existing}
        </span>
        <span className={styles.summaryDuplicate}>
          <strong>{preview.summary.duplicate}</strong> {L.summary.duplicate}
        </span>
        <span className={styles.summaryError}>
          <strong>{preview.summary.error}</strong> {L.summary.error}
        </span>
        <span>
          <strong>{preview.summary.warnings}</strong> {L.summary.warnings}
        </span>
        {preview.summary.newCustomers > 0 ? (
          <span>{L.summary.newCustomers(preview.summary.newCustomers)}</span>
        ) : null}
      </div>

      {preview.truncated ? <p className={styles.notice}>{L.truncated}</p> : null}
      {preview.unmapped.length > 0 ? (
        <p className={styles.notice}>{L.unmapped(preview.unmapped)}</p>
      ) : null}

      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.colNumber}>{L.rowNumber}</th>
              <th className={styles.colStatus}>{L.columnsHint}</th>
              {orderedColumns.map((column) => (
                <th key={column.key}>{column.label}</th>
              ))}
              <th className={styles.colIssues}>{L.issuesHint}</th>
            </tr>
          </thead>
          <tbody>
            {preview.rows.map((row) => (
              <PreviewRow key={row.number} row={row} columns={orderedColumns.map((c) => c.key)} />
            ))}
          </tbody>
        </table>
      </div>
      {preview.rows.length < preview.summary.total ? (
        <p className={styles.notice}>
          Показаны первые {preview.rows.length} из {preview.summary.total} строк; при импорте
          обрабатываются все строки файла.
        </p>
      ) : null}
    </div>
  );
}

function PreviewRow({ row, columns }: { row: CrmImportPreviewRow; columns: string[] }) {
  const issues = row.issues;
  return (
    <tr className={row.status === 'error' ? styles.rowError : undefined}>
      <td className={styles.colNumber}>{row.number}</td>
      <td className={styles.colStatus}>
        <span className={`${styles.status} ${STATUS_CLASS[row.status]}`}>
          {L.statuses[row.status]}
        </span>
      </td>
      {columns.map((key) => (
        <td key={key} className={styles.cell} title={row.values[key] ?? undefined}>
          {row.values[key] ?? ''}
        </td>
      ))}
      <td className={styles.colIssues}>
        <IssueList issues={issues} />
        {row.match.label ? <span className={styles.match}>{row.match.label}</span> : null}
      </td>
    </tr>
  );
}

function IssueList({ issues }: { issues: CrmImportIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className={styles.issues}>
      {issues.map((issue, index) => (
        <li
          key={`${issue.severity}-${index}`}
          className={issue.severity === 'error' ? styles.issueError : styles.issueWarning}
        >
          {issue.text}
        </li>
      ))}
    </ul>
  );
}
