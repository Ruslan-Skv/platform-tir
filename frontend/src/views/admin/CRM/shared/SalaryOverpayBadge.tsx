'use client';

import { Fragment } from 'react';

import type { RepairScheduleSalarySummary } from '@/shared/api/crm/admin-repair-schedules';

import styles from './salary-overpay-badge.module.css';
import {
  formatInstallerSurname,
  formatSalaryOverpayAmount,
  isSalaryOverpaid,
} from './salaryOverpay';

/**
 * Бейдж «переплата» в колонке «З/п» план-графиков ремонта и ОДПЖ: авансы превысили
 * полную з/п мастеров (выдано больше 100%). Рядом с бейджем — фамилия каждого
 * переплаченного мастера и сумма. Без переплаты не рисуется.
 */
export function SalaryOverpayBadge({
  salary,
}: {
  salary: RepairScheduleSalarySummary | null | undefined;
}) {
  if (!isSalaryOverpaid(salary)) return null;
  const overpaid = salary?.overpaidMasters ?? [];
  return (
    <>
      <span className={styles.badge} title="Выдано авансов больше полной з/п мастеров">
        переплата
      </span>
      {overpaid.length > 0 ? (
        <span className={styles.overpaid}>
          {overpaid.map((master, index) => (
            <Fragment key={master.installerId ?? `deleted-${index}`}>
              {index > 0 ? ', ' : ' '}
              <span
                title={`${master.installerName}: выдано на ${formatSalaryOverpayAmount(master.amount)} больше начисленного`}
              >
                {formatInstallerSurname(master.installerName, master.installerId)}{' '}
                {formatSalaryOverpayAmount(master.amount)}
              </span>
            </Fragment>
          ))}
        </span>
      ) : null}
    </>
  );
}
