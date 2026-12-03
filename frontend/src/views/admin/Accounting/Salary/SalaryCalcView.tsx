'use client';

import { useId, useMemo, useState } from 'react';

import type {
  SalaryCalcResult,
  SalaryFundPart,
  SalarySettlementListItem,
} from '@/shared/api/accounting/admin-salary';
import { netAmount } from '@/shared/api/accounting/admin-salary';
import type { CrmUser, Office } from '@/shared/api/admin-crm';
import { ConfirmModal } from '@/shared/ui/ConfirmModal/ConfirmModal';
import { DataTable } from '@/shared/ui/admin/DataTable';
import dpStyles from '@/views/admin/CRM/MoneyMovements/MoneyMovements.module.css';
import cdHub from '@/views/admin/ContractDocuments/styles/contracts-list-hub.module.css';

import { CollapsedBlocksProvider, CollapsibleSection } from './CollapsibleSection';
import styles from './SalaryPage.module.css';
import type { SalaryCalcModel } from './hooks/useSalaryCalc';
import {
  formatDate,
  formatDayBasis,
  formatMoney,
  formatMoneyShort,
  formatPercent,
} from './salary-page.constants';

type CalcViewProps = {
  model: SalaryCalcModel;
  offices: Office[];
  users: CrmUser[];
  canEdit: boolean;
};

/**
 * Фонд по получателям из разреза (leads / brigadiers) — получатель на дату события.
 * В старых зафиксированных ведомостях разреза нет: тогда весь фонд — один получатель.
 */
export function fundRecipients(
  split: SalaryFundPart[] | undefined,
  totals: { amount: number; amountNet: number },
  single: { userId: string | null; userName: string | null }
): SalaryFundPart[] {
  if (split && split.length > 0) return split;
  if (!single.userId || (totals.amount === 0 && totals.amountNet === 0)) return [];
  return [
    {
      userId: single.userId,
      userName: single.userName,
      amount: totals.amount,
      amountNet: totals.amountNet,
    },
  ];
}

/** Подпись получателей фонда: «Иванов Иван» либо «Иванов → Петров» при смене внутри периода. */
export function describeRecipients(recipients: SalaryFundPart[]): string {
  if (recipients.length === 0) return 'не назначен';
  return recipients.map((r) => r.userName ?? 'Сотрудник').join(' → ');
}

/** Фонд ВС «Материалов» по получателям — ведущим по «Материалам» на дату каждой оплаты.
 *  В старых ведомостях получателя в строках нет — берётся ведущий из итога (один на период). */
export function materialsRecipients(
  materials: NonNullable<SalaryCalcResult['materials']>
): SalaryFundPart[] {
  const byLead = new Map<string, SalaryFundPart>();
  for (const row of materials.rows ?? []) {
    const key = row.leadUserId ?? materials.leadSpecialistUserId;
    if (!key) continue;
    const group = byLead.get(key) ?? {
      userId: key,
      userName: row.leadUserName ?? materials.leadSpecialistName,
      amount: 0,
      amountNet: 0,
    };
    group.amount += row.vsAmount;
    group.amountNet += row.vsAmountNet;
    byLead.set(key, group);
  }
  return [...byLead.values()].filter((part) => part.amountNet !== 0 || part.amount !== 0);
}

function chipClass(active: boolean): string {
  return `${cdHub.contractsListChip}${active ? ` ${cdHub.contractsListChipActive}` : ''}`;
}

function filterFieldClass(base: string, active: boolean): string {
  return active ? `${base} ${cdHub.contractsListFilterActive}` : base;
}

function userName(user: CrmUser): string {
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

/** Вкладка «Расчёт за период»: фонды, итоги по офисам/сотрудникам, договоры в расчёте. */
export function SalaryCalcView({ model, offices, users, canEdit }: CalcViewProps) {
  const { isSnapshot } = model;
  const shown = model.activeSettlement?.snapshot ?? model.result;
  const filtersContentId = useId();
  const sortedUsers = useMemo(
    () => users.slice().sort((a, b) => userName(a).localeCompare(userName(b))),
    [users]
  );
  const selectedEmployee = users.find((u) => u.id === model.employeeId) ?? null;

  const filtersSummary = [
    {
      key: 'period',
      label: `Период: ${formatDate(model.dateFrom)} — ${formatDate(model.dateTo)}`,
    },
    {
      key: 'office',
      label: model.officeId
        ? `Офис: ${offices.find((o) => o.id === model.officeId)?.name ?? '—'}`
        : 'Все офисы',
    },
    {
      key: 'employee',
      label: selectedEmployee ? `Сотрудник: ${userName(selectedEmployee)}` : 'Все сотрудники',
    },
  ];

  return (
    <div className={`${styles.tabSection}${isSnapshot ? ` ${styles.tabSectionSnapshot}` : ''}`}>
      <CollapsedBlocksProvider>
        {isSnapshot && model.activeSettlement ? (
          <div className={styles.snapshotBanner} role="status">
            <span>
              Зафиксированная ведомость за {formatDate(model.activeSettlement.dateFrom)} —{' '}
              {formatDate(model.activeSettlement.dateTo)} ·{' '}
              {model.activeSettlement.status === 'CONFIRMED' ? 'подтверждена' : 'черновик'}
            </span>
            <span className={styles.snapshotBannerActions}>
              {model.activeSettlement.status === 'DRAFT' && canEdit ? (
                <button
                  data-admin-mutation
                  type="button"
                  className={styles.bannerBtn}
                  onClick={() => void model.confirmSettlement(model.activeSettlement!.id)}
                  disabled={model.saving}
                >
                  Подтвердить
                </button>
              ) : null}
              {model.activeSettlement.status === 'DRAFT' && canEdit ? (
                <button
                  data-admin-mutation
                  type="button"
                  className={styles.bannerBtnDanger}
                  onClick={() => model.setDeleteTarget(model.activeSettlement!)}
                  disabled={model.deleting}
                >
                  Удалить черновик
                </button>
              ) : null}
              <button type="button" className={styles.bannerBtn} onClick={model.closeSettlement}>
                ← К живому расчёту
              </button>
            </span>
          </div>
        ) : null}

        <section className={cdHub.contractsListFiltersPanel} aria-label="Период расчёта зарплаты">
          <div className={cdHub.contractsListFiltersPanelHeader}>
            <button
              type="button"
              className={cdHub.contractsListFiltersPanelToggle}
              onClick={model.toggleFiltersCollapsed}
              aria-expanded={!model.filtersCollapsed}
              aria-controls={filtersContentId}
              disabled={isSnapshot}
            >
              <span className={cdHub.contractsListFiltersPanelChevron} aria-hidden>
                {model.filtersCollapsed ? '▸' : '▾'}
              </span>
              <span className={cdHub.contractsListFiltersPanelTitle}>
                {model.filtersCollapsed ? 'Период и офис' : 'Свернуть'}
              </span>
            </button>
            {model.filtersCollapsed ? (
              <button
                type="button"
                className={cdHub.contractsListFiltersPanelExpandLink}
                onClick={model.toggleFiltersCollapsed}
                disabled={isSnapshot}
              >
                Изменить
              </button>
            ) : null}
          </div>

          {model.filtersCollapsed ? (
            <div className={cdHub.contractsListFiltersSummary}>
              {filtersSummary.map((item) => (
                <span
                  key={item.key}
                  className={cdHub.contractsListFiltersSummaryChip}
                  data-filter-key={item.key}
                  title={item.label}
                >
                  {item.label}
                </span>
              ))}
            </div>
          ) : (
            <div id={filtersContentId} className={cdHub.contractsListFiltersPanelBody}>
              <div className={cdHub.contractsListFiltersStack}>
                <div className={cdHub.contractsListChipRow} role="group" aria-label="Офис">
                  <span className={cdHub.contractsListChipRowLabel}>Офис</span>
                  <button
                    type="button"
                    disabled={isSnapshot}
                    className={chipClass(!model.officeId)}
                    onClick={() => model.setOfficeId('')}
                  >
                    Все
                  </button>
                  {offices.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      disabled={isSnapshot}
                      className={chipClass(model.officeId === o.id)}
                      onClick={() => model.setOfficeId(o.id)}
                    >
                      {o.name}
                    </button>
                  ))}
                </div>

                <div
                  className={cdHub.contractsListChipRow}
                  role="group"
                  aria-label="Быстрый период"
                >
                  <span className={cdHub.contractsListChipRowLabel}>Период</span>
                  <button
                    type="button"
                    disabled={isSnapshot}
                    className={cdHub.contractsListChip}
                    onClick={() => model.setPeriod('month')}
                  >
                    Текущий месяц
                  </button>
                  <button
                    type="button"
                    disabled={isSnapshot}
                    className={cdHub.contractsListChip}
                    onClick={() => model.setPeriod('prevMonth')}
                  >
                    Прошлый месяц
                  </button>
                </div>

                <div className={cdHub.contractsListFilters}>
                  <div className={cdHub.contractsListDateFilters}>
                    <label className={cdHub.contractsListDateLabel}>
                      <span className={cdHub.contractsListDateLabelText}>Период с</span>
                      <input
                        type="date"
                        value={model.dateFrom}
                        onChange={(e) => model.setDateFrom(e.target.value)}
                        disabled={isSnapshot}
                        className={filterFieldClass(
                          cdHub.contractsListDateInput,
                          Boolean(model.dateFrom)
                        )}
                        aria-label="Дата начала периода"
                      />
                    </label>
                    <label className={cdHub.contractsListDateLabel}>
                      <span className={cdHub.contractsListDateLabelText}>по</span>
                      <input
                        type="date"
                        value={model.dateTo}
                        onChange={(e) => model.setDateTo(e.target.value)}
                        disabled={isSnapshot}
                        className={filterFieldClass(
                          cdHub.contractsListDateInput,
                          Boolean(model.dateTo)
                        )}
                        aria-label="Дата конца периода"
                      />
                    </label>
                  </div>
                  <select
                    value={model.employeeId}
                    onChange={(e) => model.setEmployeeId(e.target.value)}
                    disabled={isSnapshot}
                    className={filterFieldClass(
                      cdHub.contractsListSelect,
                      Boolean(model.employeeId)
                    )}
                    aria-label="Сотрудник"
                  >
                    <option value="">Все сотрудники</option>
                    {sortedUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {userName(u)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={dpStyles.resetBtn}
                    onClick={model.resetFilters}
                    disabled={isSnapshot}
                  >
                    Сбросить
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {!shown ? (
          <div className={styles.hintBlock}>
            {model.loading
              ? 'Расчёт…'
              : 'Укажите период — расчёт выполнится автоматически. Договоры для расчёта заполняются на вкладке «Договоры».'}
          </div>
        ) : (
          <>
            <EmployeeTotalsRow result={shown} />
            <FundsTable result={shown} />
            <OfficesTable result={shown} />
            <PeopleTables result={shown} />
            <SalariesTable result={shown} />
            <TransportAllowancesTable result={shown} />
            <MaterialsPaymentsTable result={shown} />
            <ContractsTable result={shown} />
          </>
        )}

        <SettlementsTable model={model} canEdit={canEdit} />

        <ConfirmModal
          isOpen={model.deleteTarget != null}
          onClose={() => model.setDeleteTarget(null)}
          onConfirm={() => void model.handleDeleteSettlement()}
          title="Удалить черновик ведомости"
          message={
            model.deleteTarget
              ? `Черновик ведомости за ${formatDate(model.deleteTarget.dateFrom)} — ${formatDate(model.deleteTarget.dateTo)} будет удалён безвозвратно. Продолжить?`
              : ''
          }
          confirmText="Удалить"
          variant="danger"
          closeOnConfirm={false}
          confirmLoading={model.deleting}
        />
      </CollapsedBlocksProvider>
    </div>
  );
}

type EmployeeTotalsRowItem = {
  key: string;
  name: string;
  manager: number;
  /** К выплате (налог уже удержан). */
  surveyor: number;
  brigadier: number;
  vs: number;
  salary: number;
  /** Доплата «транспортные». */
  transport: number;
  bonus: number;
  gross: number;
};

/** Разрез плиток итогов по сотрудникам: личные начисления + фонды бригадира и ВС. */
function employeeTotalsRows(result: SalaryCalcResult): EmployeeTotalsRowItem[] {
  const byKey = new Map<string, EmployeeTotalsRowItem>();
  const acc = (key: string, name: string): EmployeeTotalsRowItem => {
    const existing = byKey.get(key);
    if (existing) return existing;
    const created: EmployeeTotalsRowItem = {
      key,
      name,
      manager: 0,
      surveyor: 0,
      brigadier: 0,
      vs: 0,
      salary: 0,
      transport: 0,
      bonus: 0,
      gross: 0,
    };
    byKey.set(key, created);
    return created;
  };
  for (const m of result.byManager) {
    acc(m.managerId ?? `name:${m.managerName}`, m.managerName).manager += m.amount;
  }
  for (const s of result.bySurveyor) {
    acc(s.surveyorId ?? `name:${s.surveyorName}`, s.surveyorName).surveyor += netAmount(
      s.amount,
      s.amountNet,
      result.settings.netFactor
    );
  }
  if (result.brigadier?.userId) {
    const fund = result.brigadier;
    for (const part of fundRecipients(
      fund.brigadiers,
      { amount: fund.total, amountNet: fund.totalNet },
      fund
    )) {
      if (part.amountNet !== 0)
        acc(part.userId, part.userName ?? 'Бригадир').brigadier += part.amountNet;
    }
  }
  // Фонды ВС — получателям на дату события (смена ведущего внутри периода делит фонд направления).
  // Возвраты — с минусом тому, кто вёл на дату возврата: они уже в итоге «К выплате всего»
  // и не должны пропадать из плиток.
  for (const v of result.vsByCategory) {
    for (const part of fundRecipients(v.leads, { amount: v.gross, amountNet: v.net }, v)) {
      if (part.amountNet !== 0)
        acc(part.userId, part.userName ?? 'Ведущий специалист').vs += part.amountNet;
    }
  }
  // Фонд ВС «Материалов» — ведущему по «Материалам» на дату каждой оплаты
  const materials = result.materials;
  if (materials) {
    for (const part of materialsRecipients(materials)) {
      if (part.amountNet !== 0) {
        acc(part.userId, part.userName ?? 'Ведущий специалист').vs += part.amountNet;
      }
    }
  }
  // Оклады за период — сотрудникам с установленным окладом.
  for (const s of result.salaries ?? []) {
    acc(s.userId, s.userName ?? 'Сотрудник').salary += s.amount;
  }
  // Доплата «транспортные» за период — сотрудникам, у кого она установлена.
  for (const t of result.transportAllowances ?? []) {
    acc(t.userId, t.userName ?? 'Сотрудник').transport += t.amount;
  }
  // Премии за места по итогам продаж (журнал ДП).
  for (const b of result.salesBonuses ?? []) {
    acc(b.userId, b.userName ?? 'Менеджер').bonus += b.amount;
  }
  // Премии за выполнение плана продаж.
  for (const b of result.salesPlanBonuses ?? []) {
    acc(b.userId, b.userName ?? 'Менеджер').bonus += b.amount;
  }
  // Премии «QR + Н».
  for (const b of result.cashQrBonuses ?? []) {
    acc(b.userId, b.userName ?? 'Менеджер').bonus += b.amount;
  }
  // Сотрудник с отрицательным итогом (в периоде одни возвраты) тоже показывается —
  // его минус входит в «К выплате всего»
  return [...byKey.values()]
    .map((e) => ({
      ...e,
      gross: e.manager + e.surveyor + e.brigadier + e.vs + e.salary + e.transport + e.bonus,
    }))
    .filter((e) => e.gross !== 0)
    .sort((a, b) => b.gross - a.gross);
}

/** Части, из которых сложилась з/п сотрудника: оклад первой строкой, далее роли (к выплате).
 *  Отрицательная часть (возвраты) показывается с минусом — иначе не объяснить итог плитки. */
function employeePartsList(
  e: EmployeeTotalsRowItem,
  penalty = 0,
  autoClosePenalty = 0,
  truancyDeduction = 0
): string[] {
  const retention = penalty + autoClosePenalty + truancyDeduction;
  return [
    e.salary !== 0 ? `оклад ${formatMoneyShort(e.salary)}` : null,
    e.salary > 0 && retention > 0 ? `удержание −${formatMoneyShort(retention)}` : null,
    e.transport !== 0 ? `транспортные ${formatMoneyShort(e.transport)}` : null,
    e.bonus !== 0 ? `премия ${formatMoneyShort(e.bonus)}` : null,
    e.manager !== 0 ? `менеджер ${formatMoneyShort(e.manager)}` : null,
    e.surveyor !== 0 ? `замеры ${formatMoneyShort(e.surveyor)}` : null,
    e.vs !== 0 ? `ВС ${formatMoneyShort(e.vs)}` : null,
    e.brigadier !== 0 ? `бригадир ${formatMoneyShort(e.brigadier)}` : null,
  ].filter((p): p is string => !!p);
}

/** Итог сотрудника к выплате: з/п менеджера — целиком, остальные роли — за вычетом налога. */
function employeePayout(e: EmployeeTotalsRowItem): number {
  return e.manager + e.surveyor + e.vs + e.brigadier + e.salary + e.transport + e.bonus;
}

/** Плитки итогов по сотрудникам: к выплате по всем ролям. */
function EmployeeTotalsRow({ result }: { result: SalaryCalcResult }) {
  const { totals } = result;
  const netTotal =
    totals.brigadierTotalNet +
    totals.surveyorFundNet +
    totals.managerPersonalNet +
    result.vsByCategory.reduce((sum, v) => sum + v.net, 0) +
    (result.materials?.vsAmountNet ?? 0) +
    (totals.salariesTotal ?? 0) +
    (totals.transportAllowancesTotal ?? 0) +
    (totals.salesBonusesTotal ?? 0) +
    (totals.salesPlanBonusesTotal ?? 0) +
    (totals.cashQrBonusesTotal ?? 0);
  const employees = employeeTotalsRows(result);

  return (
    <div className={dpStyles.totalsRow} aria-label="Итоги по сотрудникам за период">
      <div
        className={`${dpStyles.totalsTile} ${dpStyles.totalsTileTotal}`}
        title="Все начисления к выплате за период"
      >
        <span className={dpStyles.totalsTileLabel}>К выплате всего</span>
        <strong className={dpStyles.totalsTileValue}>{formatMoney(netTotal)}</strong>
        <span className={dpStyles.totalsTileCash}>сотрудников: {employees.length}</span>
      </div>
      {employees.map((e) => {
        const salaryRow = (result.salaries ?? []).find((s) => s.userId === e.key);
        const penalty = salaryRow?.penalty ?? 0;
        const autoClosePenalty = salaryRow?.autoClosePenalty ?? 0;
        const truancyDeduction = salaryRow?.truancyDeduction ?? 0;
        const parts = employeePartsList(e, penalty, autoClosePenalty, truancyDeduction);
        return (
          <div key={e.key} className={dpStyles.totalsTile} title={parts.join(' · ')}>
            <span className={dpStyles.totalsTileLabel}>{e.name}</span>
            <span className={dpStyles.totalsTileValueRow}>
              <strong className={dpStyles.totalsTileValue}>{formatMoney(employeePayout(e))}</strong>
            </span>
            <span className={`${dpStyles.totalsTileCash} ${styles.tilePartsColumn}`}>
              {parts.map((p) => (
                <span key={p}>{p}</span>
              ))}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Детализация фондов — аналог листа «Д» таблицы; суммы сразу к выплате. */
function FundsTable({ result }: { result: SalaryCalcResult }) {
  const { totals, settings } = result;

  // З/п замерщиков в разрезе направлений (считаем из договоров расчёта).
  const surveyorAggs = new Map<string, { net: number; surveyors: Set<string> }>();
  for (const r of result.rows) {
    if (r.surveyorAmount === 0) continue;
    const agg = surveyorAggs.get(r.categoryId) ?? { net: 0, surveyors: new Set<string>() };
    agg.net =
      Math.round(
        (agg.net + netAmount(r.surveyorAmount, r.surveyorAmountNet, settings.netFactor)) * 100
      ) / 100;
    if (r.surveyorName) agg.surveyors.add(r.surveyorName);
    surveyorAggs.set(r.categoryId, agg);
  }
  const surveyorRow = (categoryId: string, categoryName: string) => {
    const agg = surveyorAggs.get(categoryId);
    const names = agg ? [...agg.surveyors].sort((a, b) => a.localeCompare(b)) : [];
    return {
      id: `surveyor-${categoryId}`,
      name: `Замеры (${categoryName})`,
      amount: agg?.net ?? 0,
      comment: names.length > 0 ? `замерщики: ${names.join(', ')}` : 'замеров в периоде не было',
      kind: 'total' as const,
    };
  };
  // Замеры по ремонту показываем всегда — сразу после бригадира.
  const repairCategory = result.vsByCategory.find((v) => v.categoryCode === 'REPAIR');

  return (
    <CollapsibleSection
      blockKey="funds"
      title={
        <>
          Детализация фондов за {formatDate(result.period.from)} — {formatDate(result.period.to)}
        </>
      }
    >
      <DataTable
        data={[
          {
            id: 'brigadier',
            name: 'Бригадир (без замеров)',
            amount: totals.brigadierTotalNet,
            comment: `получатель: ${describeRecipients(
              fundRecipients(
                result.brigadier?.brigadiers,
                { amount: totals.brigadierTotal, amountNet: totals.brigadierTotalNet },
                {
                  userId: result.brigadier?.userId ?? null,
                  userName: result.brigadier?.userName ?? null,
                }
              )
            )}`,
            kind: 'total' as const,
          },
          ...(repairCategory
            ? [surveyorRow(repairCategory.categoryId, repairCategory.categoryName)]
            : []),
          ...result.vsByCategory.map((v) => ({
            id: `vs-${v.categoryId}`,
            name: `ВС — ${v.categoryName}`,
            amount: v.net,
            comment: `ставка ВС ${formatPercent(v.vsPercent)} · получатель: ${describeRecipients(
              fundRecipients(v.leads, { amount: v.gross, amountNet: v.net }, v)
            )}`,
            kind: 'total' as const,
          })),
          // «Материалы» — не направление договоров: фонд ВС с оплат журнала ДП
          ...(result.materials && result.materials.vsAmount !== 0
            ? [
                {
                  id: 'vs-materials',
                  name: 'ВС — Материалы (оплаты ДП)',
                  amount: result.materials.vsAmountNet,
                  comment: `ставка ВС ${formatPercent(
                    result.materials.vsPercent
                  )} от оплат · налог ${
                    result.materials.taxEnforced ? 'удерживается' : 'не удерживается'
                  } · получатель: ${describeRecipients(materialsRecipients(result.materials))}`,
                  kind: 'total' as const,
                },
              ]
            : []),
          ...result.vsByCategory
            .filter((v) => v.categoryCode !== 'REPAIR' && surveyorAggs.has(v.categoryId))
            .map((v) => surveyorRow(v.categoryId, v.categoryName)),
          {
            id: 'manager',
            name: 'Менеджеры',
            amount: totals.managerPersonalTotal,
            // З/п менеджеров: по договорам и (если были) оплаты «Материалов» — без вычета налога
            comment:
              result.materials && result.materials.managerAmount !== 0
                ? `личные начисления по договорам и оплаты «Материалы» (${formatMoney(
                    result.materials.managerAmount
                  )})`
                : 'личные начисления по договорам',
            kind: 'total' as const,
          },
        ]}
        columns={[
          {
            key: 'name',
            title: 'Фонд / получатель',
            render: (r) => <span className={styles.nameCell}>{r.name}</span>,
          },
          {
            key: 'amount',
            title: 'К выплате',
            render: (r) => (
              <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                {formatMoney(r.amount)}
              </span>
            ),
          },
          {
            key: 'comment',
            title: 'Комментарий',
            render: (r) => <span className={styles.mutedCell}>{r.comment}</span>,
          },
        ]}
        keyExtractor={(r) => r.id}
        getRowClassName={(r) => (r.kind === 'total' ? styles.rowStrong : styles.rowIndented)}
        emptyMessage="Нет данных"
      />
    </CollapsibleSection>
  );
}

type OfficeRow = {
  id: string;
  officeName: string;
  categoryName: string;
  vsAmount: number;
  brigadierAmount: number;
  signed: string;
  closed: string;
  kind: 'cat' | 'total';
};

/** Разрез офис × направление с итогами по офису; суммы к выплате. */
function OfficesTable({ result }: { result: SalaryCalcResult }) {
  if (result.byOffice.length === 0) return null;
  const toNet = (value: number, net?: number) => netAmount(value, net, result.settings.netFactor);
  const rows: OfficeRow[] = result.byOffice.flatMap((office) => [
    ...office.byCategory.map<OfficeRow>((cat) => ({
      id: `${office.officeId}-${cat.categoryId}`,
      officeName: office.officeName,
      categoryName: cat.categoryName,
      vsAmount: toNet(cat.vsAmount, cat.vsAmountNet),
      brigadierAmount: toNet(cat.brigadierAmount, cat.brigadierAmountNet),
      signed: `${cat.signedCount} / ${formatMoneyShort(cat.signedAmount)}`,
      closed: `${cat.closedCount} / ${formatMoneyShort(cat.closedAmount)}`,
      kind: 'cat',
    })),
    {
      id: `${office.officeId}-total`,
      officeName: office.officeName,
      categoryName: 'Итого',
      vsAmount: toNet(office.totals.vsAmount, office.totals.vsAmountNet),
      brigadierAmount: toNet(office.totals.brigadierAmount, office.totals.brigadierAmountNet),
      signed: `договоров: ${office.byCategory.reduce((s, c) => s + c.contractsCount, 0)}`,
      closed: '—',
      kind: 'total',
    },
  ]);

  return (
    <CollapsibleSection blockKey="offices" title="По офисам и направлениям">
      <DataTable
        data={rows}
        columns={[
          { key: 'officeName', title: 'Офис', sortable: true },
          { key: 'categoryName', title: 'Направление' },
          {
            key: 'vsAmount',
            title: 'ВС',
            sortable: true,
            render: (r) => <span className={dpStyles.amountCell}>{formatMoney(r.vsAmount)}</span>,
          },
          {
            key: 'brigadierAmount',
            title: 'Бригадир',
            sortable: true,
            render: (r) => (
              <span className={dpStyles.amountCell}>{formatMoney(r.brigadierAmount)}</span>
            ),
          },
          {
            key: 'signed',
            title: 'Заключено',
            render: (r) => <span className={styles.numCell}>{r.signed}</span>,
          },
          {
            key: 'closed',
            title: 'Закрыто',
            render: (r) => <span className={styles.numCell}>{r.closed}</span>,
          },
        ]}
        keyExtractor={(r) => r.id}
        getRowClassName={(r) => (r.kind === 'total' ? styles.rowStrong : undefined)}
        emptyMessage="Нет данных по офисам"
      />
    </CollapsibleSection>
  );
}

/** Личные начисления менеджерам, замерщикам, ведущим специалистам и бригадиру. */
function PeopleTables({ result }: { result: SalaryCalcResult }) {
  const hasPersonal = result.byManager.length > 0 || result.bySurveyor.length > 0;
  // Бригадиры — получатели фонда на дату события (смена внутри периода даёт несколько строк);
  // в старых зафиксированных ведомостях разреза нет — тогда бригадир из итога один.
  const brigadiers = result.brigadier
    ? fundRecipients(
        result.brigadier.brigadiers,
        { amount: result.brigadier.total, amountNet: result.brigadier.totalNet },
        result.brigadier
      )
    : [];
  // В старых зафиксированных ведомостях разреза по ведущим специалистам нет.
  const leadSpecialists = result.byLeadSpecialist ?? [];
  if (!hasPersonal && brigadiers.length === 0 && leadSpecialists.length === 0) return null;
  const netFactor = result.settings.netFactor;
  // Договоры, из которых сложился бригадирский фонд (с процентом бригадира).
  const brigadierContracts = result.rows.filter((r) => r.brigadierAmount > 0).length;
  return (
    <div className={styles.tablesRow}>
      {result.byManager.length > 0 ? (
        <CollapsibleSection blockKey="managers" title="Менеджеры (личные начисления)">
          <DataTable
            data={result.byManager.map((m, i) => ({ ...m, rowKey: m.managerId ?? `name-${i}` }))}
            columns={[
              {
                key: 'managerName',
                title: 'Менеджер',
                sortable: true,
                render: (m) => <span className={styles.nameCell}>{m.managerName}</span>,
              },
              {
                key: 'contractsCount',
                title: 'Договоров',
                sortable: true,
                // «5 + 2 опл.» — договоры и оплаты «Материалов» журнала ДП
                render: (m) => (
                  <span
                    className={styles.numCell}
                    title={
                      m.materialsPaymentsCount
                        ? 'договоров + оплат «Материалы» журнала ДП'
                        : undefined
                    }
                  >
                    {m.contractsCount}
                    {m.materialsPaymentsCount ? ` + ${m.materialsPaymentsCount} опл.` : ''}
                  </span>
                ),
              },
              {
                key: 'amount',
                title: 'К выплате',
                sortable: true,
                render: (m) => (
                  <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                    {formatMoney(m.amount)}
                  </span>
                ),
              },
            ]}
            keyExtractor={(m) => m.rowKey}
            emptyMessage="Нет начислений"
          />
        </CollapsibleSection>
      ) : null}
      {result.bySurveyor.length > 0 ? (
        <CollapsibleSection blockKey="surveyors" title="Замерщики">
          <DataTable
            data={result.bySurveyor.map((s, i) => ({ ...s, rowKey: s.surveyorId ?? `name-${i}` }))}
            columns={[
              {
                key: 'surveyorName',
                title: 'Замерщик',
                sortable: true,
                render: (s) => <span className={styles.nameCell}>{s.surveyorName}</span>,
              },
              {
                key: 'contractsCount',
                title: 'Замеров',
                sortable: true,
                render: (s) => <span className={styles.numCell}>{s.contractsCount}</span>,
              },
              {
                key: 'amount',
                title: 'К выплате',
                sortable: true,
                render: (s) => (
                  <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                    {formatMoney(netAmount(s.amount, s.amountNet, netFactor))}
                  </span>
                ),
              },
            ]}
            keyExtractor={(s) => s.rowKey}
            emptyMessage="Нет начислений"
          />
        </CollapsibleSection>
      ) : null}
      {leadSpecialists.length > 0 ? (
        <CollapsibleSection blockKey="lead-specialists" title="Ведущие специалисты">
          <DataTable
            data={leadSpecialists.map((ls) => ({
              ...ls,
              categoriesLine: ls.categories.join(', '),
            }))}
            columns={[
              {
                key: 'userName',
                title: 'Сотрудник',
                sortable: true,
                render: (ls) => <span className={styles.nameCell}>{ls.userName ?? '—'}</span>,
              },
              {
                key: 'categoriesLine',
                title: 'Направления',
                render: (ls) => <span className={styles.mutedCell}>{ls.categoriesLine}</span>,
              },
              {
                key: 'amountNet',
                title: 'К выплате',
                sortable: true,
                render: (ls) => (
                  <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                    {formatMoney(ls.amountNet)}
                  </span>
                ),
              },
            ]}
            keyExtractor={(ls) => ls.userId}
            emptyMessage="Нет начислений"
          />
        </CollapsibleSection>
      ) : null}
      {brigadiers.length > 0 ? (
        <CollapsibleSection blockKey="brigadier" title="Бригадир">
          <DataTable
            data={brigadiers.map((b) => ({
              id: b.userId,
              userName: b.userName ?? '—',
              contractsCount: brigadierContracts,
              net: b.amountNet,
            }))}
            columns={[
              {
                key: 'userName',
                title: 'Сотрудник',
                render: (b) => <span className={styles.nameCell}>{b.userName}</span>,
              },
              {
                key: 'contractsCount',
                title: 'Договоров',
                sortable: true,
                render: (b) => <span className={styles.numCell}>{b.contractsCount}</span>,
              },
              {
                key: 'net',
                title: 'К выплате',
                render: (b) => (
                  <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                    {formatMoney(b.net)}
                  </span>
                ),
              },
            ]}
            keyExtractor={(b) => b.id}
            emptyMessage="Нет начислений"
          />
        </CollapsibleSection>
      ) : null}
      {(result.salesBonuses ?? []).length > 0 ? (
        <CollapsibleSection blockKey="bonuses-sales" title="Премии за продажи (итоги ДП)">
          <DataTable
            data={result.salesBonuses ?? []}
            columns={[
              {
                key: 'userName',
                title: 'Менеджер',
                sortable: true,
                render: (b) => <span className={styles.nameCell}>{b.userName ?? '—'}</span>,
              },
              {
                key: 'month',
                title: 'Месяц',
                sortable: true,
                render: (b) => <span className={styles.numCell}>{b.month}</span>,
              },
              {
                key: 'place',
                title: 'Место',
                sortable: true,
                render: (b) => <span className={styles.numCell}>{b.place}</span>,
              },
              {
                key: 'salesAmount',
                title: 'Продажи за месяц',
                sortable: true,
                render: (b) => (
                  <span className={dpStyles.amountCell}>{formatMoney(b.salesAmount)}</span>
                ),
              },
              {
                key: 'amount',
                title: 'Премия',
                sortable: true,
                render: (b) => (
                  <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                    {formatMoney(b.amount)}
                  </span>
                ),
              },
            ]}
            keyExtractor={(b) => `${b.userId}-${b.month}`}
            emptyMessage="Нет начислений"
          />
        </CollapsibleSection>
      ) : null}
      {(result.salesPlanBonuses ?? []).length > 0 ? (
        <CollapsibleSection blockKey="bonuses-plan" title="Премии за план продаж">
          <DataTable
            data={result.salesPlanBonuses ?? []}
            columns={[
              {
                key: 'userName',
                title: 'Менеджер',
                sortable: true,
                render: (b) => <span className={styles.nameCell}>{b.userName ?? '—'}</span>,
              },
              {
                key: 'month',
                title: 'Месяц',
                sortable: true,
                render: (b) => <span className={styles.numCell}>{b.month}</span>,
              },
              {
                key: 'salesAmount',
                title: 'Продажи за месяц',
                sortable: true,
                render: (b) => (
                  <span className={dpStyles.amountCell}>{formatMoney(b.salesAmount)}</span>
                ),
              },
              {
                key: 'reachedTiers',
                title: 'Порогов достигнуто',
                sortable: true,
                render: (b) => <span className={styles.numCell}>{b.reachedTiers}</span>,
              },
              {
                key: 'baseAmount',
                title: 'З/п по договорам',
                sortable: true,
                render: (b) => (
                  <span className={dpStyles.amountCell}>{formatMoney(b.baseAmount)}</span>
                ),
              },
              {
                key: 'percent',
                title: '% премии',
                sortable: true,
                render: (b) => <span className={styles.numCell}>{formatPercent(b.percent)}</span>,
              },
              {
                key: 'amount',
                title: 'Премия',
                sortable: true,
                render: (b) => (
                  <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                    {formatMoney(b.amount)}
                  </span>
                ),
              },
            ]}
            keyExtractor={(b) => `${b.userId}-${b.month}`}
            emptyMessage="Нет начислений"
          />
        </CollapsibleSection>
      ) : null}
      {(result.cashQrBonuses ?? []).length > 0 ? (
        <CollapsibleSection blockKey="bonuses-qr" title="Премии «QR + Н»">
          <DataTable
            data={result.cashQrBonuses ?? []}
            columns={[
              {
                key: 'userName',
                title: 'Менеджер',
                sortable: true,
                render: (b) => <span className={styles.nameCell}>{b.userName ?? '—'}</span>,
              },
              {
                key: 'month',
                title: 'Месяц',
                sortable: true,
                render: (b) => <span className={styles.numCell}>{b.month}</span>,
              },
              {
                key: 'totalSales',
                title: 'Продажи всего',
                sortable: true,
                render: (b) => (
                  <span className={dpStyles.amountCell}>{formatMoney(b.totalSales)}</span>
                ),
              },
              {
                key: 'terminalSales',
                title: 'Терминал',
                sortable: true,
                render: (b) => (
                  <span className={dpStyles.amountCell}>{formatMoney(b.terminalSales)}</span>
                ),
              },
              {
                key: 'terminalShare',
                title: 'Доля терминала',
                sortable: true,
                render: (b) => (
                  <span className={styles.numCell}>{formatPercent(b.terminalShare)}</span>
                ),
              },
              {
                key: 'otherSales',
                title: 'Остальные продажи',
                sortable: true,
                render: (b) => (
                  <span className={dpStyles.amountCell}>{formatMoney(b.otherSales)}</span>
                ),
              },
              {
                key: 'amount',
                title: `Премия (${formatPercent(result.settings.cashQrBonusPercent ?? 0.5)})`,
                sortable: true,
                render: (b) => (
                  <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                    {formatMoney(b.amount)}
                  </span>
                ),
              },
            ]}
            keyExtractor={(b) => `${b.userId}-${b.month}`}
            emptyMessage="Нет начислений"
          />
        </CollapsibleSection>
      ) : null}
    </div>
  );
}

/** Оклады за период — отдельным блоком на всю ширину. */
function SalariesTable({ result }: { result: SalaryCalcResult }) {
  if ((result.salaries ?? []).length === 0) return null;
  // Подсказка-расшифровка удержаний: дата · основание (минуты) · сумма.
  const deductionTooltip = (
    s: NonNullable<SalaryCalcResult['salaries']>[number],
    kinds: Array<'LATE' | 'EARLY_LEAVE' | 'AUTO_CLOSE' | 'TRUANCY'>
  ) => {
    const lines = (s.deductions ?? [])
      .filter((d) => kinds.includes(d.kind))
      .map((d) => {
        const label =
          d.kind === 'LATE'
            ? `опоздание ${d.minutes ?? '?'} мин`
            : d.kind === 'EARLY_LEAVE'
              ? `уход раньше на ${d.minutes ?? '?'} мин`
              : d.kind === 'AUTO_CLOSE'
                ? 'автозакрытие дня'
                : 'прогул';
        return `${formatDate(d.date)} — ${label} (−${formatMoneyShort(d.amount)})`;
      });
    return lines.length > 0 ? lines.join('\n') : undefined;
  };
  // Подсказка-расшифровка начисления: куски с одним окладом и делителем — дни и сумма по ним
  const partsTooltip = (s: NonNullable<SalaryCalcResult['salaries']>[number]) => {
    const lines = (s.parts ?? []).map((part) => {
      const range =
        part.dateFrom === part.dateTo
          ? formatDate(part.dateFrom)
          : `${formatDate(part.dateFrom)} — ${formatDate(part.dateTo)}`;
      const days = part.divisor ? `${part.days} дн. из ${part.divisor}` : `${part.days} дн.`;
      return `${range} (${days}): ${formatMoney(part.amount)}`;
    });
    return lines.length > 0
      ? lines.join('\n')
      : 'В периоде начисления нет: оклад не действует или рабочих дней по графику нет';
  };
  return (
    <CollapsibleSection blockKey="salaries" title="Оклады">
      <DataTable
        data={result.salaries ?? []}
        columns={[
          {
            key: 'userName',
            title: 'Сотрудник',
            sortable: true,
            render: (s) => <span className={styles.nameCell}>{s.userName ?? '—'}</span>,
          },
          {
            key: 'monthlySalary',
            title: 'Оклад, ₽/мес',
            sortable: true,
            render: (s) => (
              <span className={dpStyles.amountCell}>{formatMoney(s.monthlySalary)}</span>
            ),
          },
          {
            key: 'dayBasis',
            title: 'Дневная доля',
            render: (s) => (
              <span className={styles.mutedCell} title={partsTooltip(s)}>
                {formatDayBasis(s.dayBasis).toLowerCase()}
              </span>
            ),
          },
          {
            key: 'days',
            title: 'Дней в периоде',
            sortable: true,
            render: (s) => (
              <span className={styles.numCell} title={partsTooltip(s)}>
                {s.days}
              </span>
            ),
          },
          {
            key: 'violationsCount',
            title: 'Нарушений режима',
            sortable: true,
            render: (s) => (
              <span className={styles.numCell} title={deductionTooltip(s, ['LATE', 'EARLY_LEAVE'])}>
                {s.violationsCount
                  ? `${s.violationsCount} (−${formatMoneyShort(s.penalty ?? 0)})`
                  : '—'}
              </span>
            ),
          },
          {
            key: 'autoCloseCount',
            title: 'Автозакрытий',
            sortable: true,
            render: (s) => (
              <span className={styles.numCell} title={deductionTooltip(s, ['AUTO_CLOSE'])}>
                {s.autoCloseCount
                  ? `${s.autoCloseCount} (−${formatMoneyShort(s.autoClosePenalty ?? 0)})`
                  : '—'}
              </span>
            ),
          },
          {
            key: 'truancyDays',
            title: 'Прогулов',
            sortable: true,
            render: (s) => (
              <span className={styles.numCell} title={deductionTooltip(s, ['TRUANCY'])}>
                {s.truancyDays
                  ? `${s.truancyDays} (−${formatMoneyShort(s.truancyDeduction ?? 0)})`
                  : '—'}
              </span>
            ),
          },
          {
            key: 'amount',
            title: 'К выплате',
            sortable: true,
            render: (s) => (
              <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                {formatMoney(s.amount)}
              </span>
            ),
          },
        ]}
        keyExtractor={(s) => s.userId}
        emptyMessage="Нет начислений"
      />
    </CollapsibleSection>
  );
}

/** Доплата «транспортные» за период — отдельным блоком на всю ширину. */
function TransportAllowancesTable({ result }: { result: SalaryCalcResult }) {
  const allowances = result.transportAllowances ?? [];
  if (allowances.length === 0) return null;
  // Подсказка-расшифровка начисления: дни с одной месячной суммой и сумма по ним
  const partsTooltip = (t: NonNullable<SalaryCalcResult['transportAllowances']>[number]) => {
    const lines = (t.parts ?? []).map((part) => {
      const range =
        part.dateFrom === part.dateTo
          ? formatDate(part.dateFrom)
          : `${formatDate(part.dateFrom)} — ${formatDate(part.dateTo)}`;
      return `${range} (${part.days} дн.): ${formatMoney(part.amount)}`;
    });
    return lines.length > 0
      ? lines.join('\n')
      : 'В периоде доплата не действует: месячная сумма установлена на другие даты';
  };
  return (
    <CollapsibleSection blockKey="transport" title="Транспортные (доплата)">
      <DataTable
        data={allowances}
        columns={[
          {
            key: 'userName',
            title: 'Сотрудник',
            sortable: true,
            render: (t) => <span className={styles.nameCell}>{t.userName ?? '—'}</span>,
          },
          {
            key: 'monthlyAmount',
            title: 'Транспортные, ₽/мес',
            sortable: true,
            render: (t) => (
              <span className={dpStyles.amountCell}>{formatMoney(t.monthlyAmount)}</span>
            ),
          },
          {
            key: 'days',
            title: 'Дней в периоде',
            sortable: true,
            render: (t) => (
              <span className={styles.numCell} title={partsTooltip(t)}>
                {t.days}
              </span>
            ),
          },
          {
            key: 'amount',
            title: 'К выплате',
            sortable: true,
            render: (t) => (
              <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                {formatMoney(t.amount)}
              </span>
            ),
          },
        ]}
        keyExtractor={(t) => t.userId}
        emptyMessage="Нет начислений"
      />
    </CollapsibleSection>
  );
}

/** Оплаты «Материалы» журнала ДП, вошедшие в расчёт (менеджеру — % от суммы, ВС — % от суммы). */
function MaterialsPaymentsTable({ result }: { result: SalaryCalcResult }) {
  const materials = result.materials;
  const rows = materials?.rows ?? [];
  if (!materials || rows.length === 0) return null;
  return (
    <CollapsibleSection
      blockKey="materials"
      title={`Оплаты «Материалы» в расчёте (${rows.length})`}
    >
      <p className={styles.mutedCell}>
        Записи журнала ДП с направлением «Материалы»: менеджеру и ведущему специалисту — % от суммы
        оплаты по ставке на дату оплаты. Налог из фонда ВС
        {materials.taxEnforced ? ' удерживается.' : ' не удерживается.'}
      </p>
      <DataTable
        data={rows}
        columns={[
          {
            key: 'paymentDate',
            title: 'Дата оплаты',
            sortable: true,
            render: (r) => formatDate(r.paymentDate),
          },
          {
            key: 'contractNumber',
            title: '№ договора',
            sortable: true,
            render: (r) => <span className={styles.nameCell}>{r.contractNumber ?? '—'}</span>,
          },
          {
            key: 'customerName',
            title: 'Заказчик',
            sortable: true,
            render: (r) => <span className={styles.mutedCell}>{r.customerName ?? '—'}</span>,
          },
          {
            key: 'managerName',
            title: 'Менеджер',
            sortable: true,
            render: (r) => {
              // Подмена (отпуск/больничный): сумма начислена подменяющему на дату оплаты.
              const credit = r.creditedManagers?.[0];
              return (
                <span className={styles.nameCell}>
                  {credit?.substitutedForManagerName
                    ? `${credit.userName ?? '—'} (за ${r.managerName ?? '—'})`
                    : (credit?.userName ?? r.managerName ?? '—')}
                </span>
              );
            },
          },
          {
            key: 'amount',
            title: 'Сумма оплаты',
            sortable: true,
            render: (r) => <span className={dpStyles.amountCell}>{formatMoney(r.amount)}</span>,
          },
          {
            key: 'percents',
            title: '% мен. / ВС',
            sortable: true,
            sortKey: 'percents.manager',
            render: (r) => (
              <span className={styles.numCell}>
                {formatPercent(r.percents.manager)} / {formatPercent(r.percents.vs)}
              </span>
            ),
          },
          {
            key: 'managerAmount',
            title: 'Менеджеру',
            sortable: true,
            render: (r) => (
              <span className={dpStyles.amountCell}>{formatMoney(r.managerAmount)}</span>
            ),
          },
          {
            key: 'vsAmountNet',
            title: 'ВС (к выплате)',
            sortable: true,
            render: (r) => (
              <span className={`${dpStyles.amountCell} ${styles.totalCell}`}>
                {formatMoney(r.vsAmountNet)}
              </span>
            ),
          },
        ]}
        keyExtractor={(r) => r.id}
        emptyMessage="Оплат «Материалы» в периоде нет"
      />
    </CollapsibleSection>
  );
}

/** Договоры, вошедшие в расчёт; суммы ролей — к выплате (у менеджера без вычета налога). */
function ContractsTable({ result }: { result: SalaryCalcResult }) {
  /** Отбор таблицы по направлению ('' — все). */
  const [categoryId, setCategoryId] = useState('');
  /** Отбор таблицы по офису ('' — все). */
  const [officeId, setOfficeId] = useState('');
  /** Поиск по номеру договора или заказчику. */
  const [search, setSearch] = useState('');
  // Направления и офисы, встречающиеся среди договоров периода.
  const categories = useMemo(() => {
    const byId = new Map<string, string>();
    for (const r of result.rows) byId.set(r.categoryId, r.categoryName);
    return [...byId.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [result.rows]);
  const offices = useMemo(() => {
    const byId = new Map<string, string>();
    for (const r of result.rows) byId.set(r.officeId, r.officeName);
    return [...byId.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [result.rows]);
  // Смена периода может убрать выбранное направление/офис — тогда показываем все.
  const effectiveCategoryId = categories.some((c) => c.id === categoryId) ? categoryId : '';
  const effectiveOfficeId = offices.some((o) => o.id === officeId) ? officeId : '';
  const query = search.trim().toLowerCase();
  const rows = result.rows.filter((r) => {
    if (effectiveCategoryId && r.categoryId !== effectiveCategoryId) return false;
    if (effectiveOfficeId && r.officeId !== effectiveOfficeId) return false;
    if (query) {
      const inNumber = r.number.toLowerCase().includes(query);
      const inCustomer = (r.customerName ?? '').toLowerCase().includes(query);
      if (!inNumber && !inCustomer) return false;
    }
    return true;
  });
  const hasFilters = Boolean(effectiveCategoryId) || Boolean(effectiveOfficeId) || query.length > 0;

  if (result.rows.length === 0) return null;
  // Налог удерживается со всех, кроме менеджеров; суммы «нет» — из расчёта (налог мог меняться).
  const toNet = (value: number, net?: number) => netAmount(value, net, result.settings.netFactor);
  return (
    <CollapsibleSection
      blockKey="contracts"
      title={
        <>
          Договоры в расчёте{' '}
          {hasFilters ? `(${rows.length} из ${result.rows.length})` : `(${result.rows.length})`}
        </>
      }
      actions={
        <>
          {offices.length > 1 ? (
            <select
              value={effectiveOfficeId}
              onChange={(e) => setOfficeId(e.target.value)}
              className={filterFieldClass(cdHub.contractsListSelect, Boolean(effectiveOfficeId))}
              aria-label="Офис"
            >
              <option value="">Все офисы</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : null}
          {categories.length > 1 ? (
            <select
              value={effectiveCategoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={filterFieldClass(cdHub.contractsListSelect, Boolean(effectiveCategoryId))}
              aria-label="Направление"
            >
              <option value="">Все направления</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : null}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={
              query.length > 0
                ? `${styles.contractsSearchInput} ${styles.contractsSearchInputActive}`
                : styles.contractsSearchInput
            }
            placeholder="Поиск: № или заказчик"
            aria-label="Поиск по номеру договора или заказчику"
          />
        </>
      }
    >
      <DataTable
        data={rows}
        columns={[
          {
            key: 'number',
            title: '№',
            sortable: true,
            render: (r) => <span className={styles.nameCell}>{r.number}</span>,
          },
          {
            key: 'customerName',
            title: 'Заказчик',
            sortable: true,
            render: (r) => (
              <span className={styles.noteCell}>
                {!r.surveyorHandled ? (
                  <span className={styles.mutedCell}>без замера — з/п за замер не считается</span>
                ) : (
                  <span className={styles.mutedCell}>{r.customerName ?? ''}</span>
                )}
              </span>
            ),
          },
          { key: 'officeName', title: 'Офис', sortable: true },
          { key: 'categoryName', title: 'Направление', sortable: true },
          {
            key: 'signedAt',
            title: 'Заключён',
            sortable: true,
            render: (r) => formatDate(r.signedAt),
          },
          {
            key: 'prepaidReachedAt',
            title: 'Предоплата',
            sortable: true,
            render: (r) =>
              r.awaitingPrepaid ? (
                <span
                  className={`${styles.statusBadge} ${styles.prepaidWaitBadge}`}
                  title={`Требуется предоплата ${r.minPrepaidPercent}% — з/п по договору пока не считается`}
                >
                  ждёт {r.minPrepaidPercent}%
                </span>
              ) : r.prepaidReachedAt ? (
                formatDate(r.prepaidReachedAt)
              ) : (
                <span className={styles.mutedCell}>—</span>
              ),
          },
          {
            key: 'closedAt',
            title: 'Закрыт',
            sortable: true,
            render: (r) => formatDate(r.closedAt),
          },
          {
            key: 'baseAmount',
            title: 'СД (без д/с)',
            sortable: true,
            render: (r) => (
              <span
                className={dpStyles.amountCell}
                title="Стоимость договора (без доп. соглашений)"
              >
                {formatMoney(r.baseAmount)}
              </span>
            ),
          },
          {
            key: 'paidAmount',
            title: 'Оплачено',
            sortable: true,
            render: (r) =>
              r.paidAmount == null ? (
                <span className={styles.mutedCell}>—</span>
              ) : (
                <span
                  className={dpStyles.amountCell}
                  title={
                    r.paidPercent != null
                      ? `Оплачено ${r.paidPercent}% от полной стоимости (договор + доп. соглашения)`
                      : undefined
                  }
                >
                  {formatMoney(r.paidAmount)}{' '}
                  <span className={styles.mutedCell}>
                    ({r.paidPercent != null ? `${r.paidPercent}%` : '—'})
                  </span>
                </span>
              ),
          },
          {
            key: 'extraBills',
            title: 'Доп. согл.',
            sortable: true,
            sortKey: 'extraBills.length',
            render: (r) =>
              r.extraBills.length === 0 ? (
                <span className={dpStyles.muted}>—</span>
              ) : (
                <span className={styles.billsCell}>
                  {r.extraBills.map((b, i) => (
                    <span key={i} className={styles.billsEntry}>
                      <span className={styles.billsDate}>{formatDate(b.date)}</span>
                      <span>{formatMoney(b.amount)}</span>
                    </span>
                  ))}
                </span>
              ),
          },
          {
            key: 'managerPercent',
            title: '% мен',
            sortable: true,
            sortKey: 'percents.manager',
            render: (r) => {
              // Ставка берётся на дату события: если внутри периода она менялась — показываем цепочку
              const chain = r.rateParts
                ? [...new Set(r.rateParts.map((part) => part.percents.manager))]
                : [r.percents.manager];
              return (
                <span
                  title={
                    chain.length > 1
                      ? 'Ставка менялась внутри периода: части договора рассчитаны по ставке на дату события'
                      : undefined
                  }
                >
                  {chain.map((percent) => formatPercent(percent)).join(' → ')}
                </span>
              );
            },
          },
          {
            key: 'managerAmount',
            title: 'Менеджеру',
            sortable: true,
            render: (r) => {
              // Подмена (отпуск/больничный): часть/вся сумма начислена подменяющему.
              const credits = r.creditedManagers ?? [];
              const creditTitle =
                credits.length > 0
                  ? credits
                      .map((c) =>
                        c.substitutedForManagerName
                          ? `${c.userName ?? '—'}: ${formatMoney(c.amount)} (за ${c.substitutedForManagerName} — подмена)`
                          : `${c.userName ?? '—'}: ${formatMoney(c.amount)}`
                      )
                      .join(', ')
                  : undefined;
              return (
                <span className={dpStyles.amountCell}>
                  {formatMoney(r.managerAmount)}
                  {r.substitutionApplied ? (
                    <span
                      className={`${styles.statusBadge} ${styles.substitutionBadge}`}
                      title={
                        creditTitle ??
                        'Часть суммы уходит подменяющему менеджеру (отпуск/больничный)'
                      }
                    >
                      подмена
                    </span>
                  ) : null}
                </span>
              );
            },
          },
          {
            key: 'surveyorAmount',
            title: 'Замерщику',
            sortable: true,
            render: (r) => (
              <span className={dpStyles.amountCell}>
                {formatMoney(toNet(r.surveyorAmount, r.surveyorAmountNet))}
              </span>
            ),
          },
          {
            key: 'vsAmount',
            title: 'ВС',
            sortable: true,
            render: (r) => (
              <span className={dpStyles.amountCell}>
                {formatMoney(toNet(r.vsAmount, r.vsAmountNet))}
              </span>
            ),
          },
          {
            key: 'brigadierAmount',
            title: 'Бригадиру',
            sortable: true,
            render: (r) => (
              <span className={dpStyles.amountCell}>
                {formatMoney(toNet(r.brigadierAmount, r.brigadierAmountNet))}
              </span>
            ),
          },
        ]}
        keyExtractor={(r) => r.id}
        emptyMessage={
          query
            ? 'Ничего не найдено по запросу'
            : hasFilters
              ? 'Нет договоров по выбранным фильтрам'
              : 'Договоров в расчёте нет'
        }
      />
    </CollapsibleSection>
  );
}

/** Зафиксированные ведомости. */
function SettlementsTable({ model, canEdit }: { model: SalaryCalcModel; canEdit: boolean }) {
  if (model.settlements.length === 0) return null;
  return (
    <CollapsibleSection blockKey="settlements" title="Зафиксированные ведомости">
      <DataTable
        data={model.settlements}
        columns={[
          {
            key: 'period',
            title: 'Период',
            render: (s: SalarySettlementListItem) =>
              `${formatDate(s.dateFrom)} — ${formatDate(s.dateTo)}`,
          },
          {
            key: 'status',
            title: 'Статус',
            render: (s: SalarySettlementListItem) => (
              <span
                className={`${styles.statusBadge} ${
                  s.status === 'CONFIRMED' ? styles.statusActive : styles.statusDraft
                }`}
              >
                {s.status === 'CONFIRMED' ? 'Подтверждена' : 'Черновик'}
              </span>
            ),
          },
          {
            key: 'createdAt',
            title: 'Создана',
            sortable: true,
            render: (s: SalarySettlementListItem) => formatDate(s.createdAt.slice(0, 10)),
          },
          {
            key: 'createdByName',
            title: 'Кем',
            render: (s: SalarySettlementListItem) => s.createdByName ?? '—',
          },
          ...(canEdit
            ? [
                {
                  key: 'actions',
                  title: '',
                  render: (s: SalarySettlementListItem) => (
                    <div className={dpStyles.entryActions}>
                      <button
                        type="button"
                        className={styles.openSettlementBtn}
                        onClick={() => void model.openSettlement(s.id)}
                        title="Открыть зафиксированную ведомость"
                      >
                        Открыть
                      </button>
                      {s.status === 'DRAFT' ? (
                        <button
                          data-admin-mutation
                          type="button"
                          className={dpStyles.deleteEntryBtn}
                          onClick={() => model.setDeleteTarget(s)}
                          title="Удалить черновик ведомости"
                          aria-label="Удалить черновик ведомости"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width={15}
                            height={15}
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden
                          >
                            <path d="M3 6h18" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                            <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            <line x1="10" x2="10" y1="11" y2="17" />
                            <line x1="14" x2="14" y1="11" y2="17" />
                          </svg>
                        </button>
                      ) : null}
                    </div>
                  ),
                },
              ]
            : []),
        ]}
        keyExtractor={(s: SalarySettlementListItem) => s.id}
        emptyMessage="Ведомостей нет"
      />
    </CollapsibleSection>
  );
}
