'use client';

import type { CrmImportApplyResult, CrmImportRun } from '@/shared/api/crm/admin-crm-import';

import styles from './CrmImportPage.module.css';
import { CRM_IMPORT_PAGE_LABELS as L } from './crm-import-page.constants';

const RESULT_STATUS_CLASS: Record<CrmImportApplyResult['rows'][number]['status'], string> = {
  created: styles.statusReady,
  updated: styles.statusExisting,
  skipped: styles.statusDuplicate,
  error: styles.statusError,
};

/** Итог применения: счётчики и ошибки по строкам. */
export function CrmImportResults({ result }: { result: CrmImportApplyResult }) {
  const errors = result.rows.filter((row) => row.status === 'error');
  return (
    <div className={styles.results}>
      <h2 className={styles.subtitle}>{L.results.title}</h2>
      <div className={styles.summary}>
        <span className={styles.summaryReady}>
          <strong>{result.summary.created}</strong> {L.results.created}
        </span>
        <span className={styles.summaryExisting}>
          <strong>{result.summary.updated}</strong> {L.results.updated}
        </span>
        <span className={styles.summaryDuplicate}>
          <strong>{result.summary.skipped}</strong> {L.results.skipped}
        </span>
        <span className={styles.summaryError}>
          <strong>{result.summary.failed}</strong> {L.results.failed}
        </span>
      </div>
      {errors.length > 0 ? (
        <>
          <h3 className={styles.subtitleSmall}>{L.results.errorsTitle}</h3>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.colNumber}>{L.rowNumber}</th>
                <th>{L.results.errorsTitle}</th>
              </tr>
            </thead>
            <tbody>
              {errors.map((row) => (
                <tr key={row.number}>
                  <td className={styles.colNumber}>{row.number}</td>
                  <td className={styles.cell}>
                    <span className={`${styles.status} ${RESULT_STATUS_CLASS[row.status]}`}>
                      {L.resultStatuses[row.status]}
                    </span>{' '}
                    {row.message}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </div>
  );
}

/** Последние импорты: кто, когда и с каким результатом. */
export function CrmImportRuns({ runs }: { runs: CrmImportRun[] }) {
  return (
    <div className={styles.runs}>
      <h2 className={styles.subtitle}>{L.runsTitle}</h2>
      {runs.length === 0 ? (
        <p className={styles.notice}>{L.runsEmpty}</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Когда</th>
              <th>Что</th>
              <th>Файл</th>
              <th>Результат</th>
              <th>Кто</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.id}>
                <td className={styles.cell}>{formatRunDate(run.createdAt)}</td>
                <td className={styles.cell}>{run.kindLabel}</td>
                <td className={styles.cell} title={run.fileName}>
                  {run.fileName}
                </td>
                <td className={styles.cell}>
                  +{run.created} / ~{run.updated} / −{run.skipped}
                  {run.failed > 0 ? ` / !${run.failed}` : ''}
                </td>
                <td className={styles.cell}>{L.runBy(run.createdBy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function formatRunDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
}
