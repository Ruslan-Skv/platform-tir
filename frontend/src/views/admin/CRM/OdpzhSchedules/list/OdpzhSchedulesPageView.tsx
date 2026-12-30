'use client';

import { ClipboardDocumentCheckIcon } from '@heroicons/react/24/outline';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/features/auth';
import type {
  OdpzhDeadlineWarningLevel,
  OdpzhScheduleRow,
  OdpzhScheduleStatus,
  OdpzhWorkOrderDistribution,
} from '@/shared/api/crm/admin-odpzh-schedules';
import { AdminSaveNotice } from '@/shared/ui/admin/AdminSaveNotice';
import { AdminTableIconButton } from '@/shared/ui/admin/AdminTableIconButton';
import { AdminTablePagination } from '@/shared/ui/admin/AdminTablePagination';
import { AdminListRefreshButton } from '@/shared/ui/admin/AdminToolbarIconButton';
import dataTableStyles from '@/shared/ui/admin/DataTable/DataTable.module.css';
import { AdvanceSheetInstallerPickerModal } from '@/views/admin/CRM/InstallerAdvanceSheets/shared/AdvanceSheetInstallerPickerModal';
import { InstallerAdvanceSheetCreateModal } from '@/views/admin/CRM/InstallerAdvanceSheets/shared/InstallerAdvanceSheetCreateModal';
import { InstallerAdvanceSheetDetailModal } from '@/views/admin/CRM/InstallerAdvanceSheets/shared/InstallerAdvanceSheetDetailModal';
import {
  formatIasCreatedMessage,
  formatIasDate,
  formatIasMoney,
  formatIasShortName,
  isIasSheetAuthor,
} from '@/views/admin/CRM/InstallerAdvanceSheets/shared/installer-advance-sheets-page.constants';
import { CollapsibleFiltersPanel } from '@/views/admin/CRM/shared/CollapsibleFiltersPanel';
import { PaidPercentBadge } from '@/views/admin/CRM/shared/PaidPercentBadge';
import { SalaryAdvancesHoverTooltip } from '@/views/admin/CRM/shared/SalaryAdvancesHoverTooltip';
import { SalaryOverpayBadge } from '@/views/admin/CRM/shared/SalaryOverpayBadge';
import {
  ADMIN_LIST_PAGE_LIMIT_OPTIONS,
  type AdminListPageLimit,
} from '@/views/admin/CRM/shared/list-pagination';
import { PackageWorkOrdersHubIcon } from '@/views/admin/ContractDocuments/packages/platform/hub/workOrders/PackageWorkOrdersHubIcon';
import { PackageWorkOrdersHubListModal } from '@/views/admin/ContractDocuments/packages/platform/hub/workOrders/PackageWorkOrdersHubListModal';
import {
  packageWorkOrderDistributionClassName,
  packageWorkOrderDistributionTitleSuffix,
} from '@/views/admin/ContractDocuments/packages/platform/hub/workOrders/packageWorkOrderDistribution';
import { formatPackageWorkOrderHubModalTitle } from '@/views/admin/ContractDocuments/packages/platform/hub/workOrders/packageWorkOrderHubTabs';
import cdBase from '@/views/admin/ContractDocuments/styles/base.module.css';
import cdHub from '@/views/admin/ContractDocuments/styles/contracts-list-hub.module.css';
import cdWorkspace from '@/views/admin/ContractDocuments/styles/estimates-workspace.module.css';

import { OdpzhSchedulesGanttTimeline } from './OdpzhSchedulesGanttTimeline';
import { OdpzhSchedulesRulesInfoTip } from './OdpzhSchedulesRulesInfoTip';
import type { OdpzhSchedulesPageModel } from './hooks/useOdpzhSchedulesPage';
import styles from './odpzh-schedules.module.css';

const STATUS_TABS: Array<{ key: OdpzhSchedulesPageModel['statusFilter']; label: string }> = [
  { key: 'ALL', label: 'Все' },
  { key: 'NEW', label: 'Новые договора' },
  { key: 'IN_PROGRESS', label: 'В работе' },
  { key: 'INSTALLATIONS_DONE', label: 'Выполненные монтажи' },
  { key: 'CLOSED', label: 'Закрытые' },
];

const STATUS_BADGES: Record<OdpzhScheduleStatus, string> = {
  NEW: 'Новый',
  IN_PROGRESS: 'В работе',
  INSTALLATIONS_DONE: 'Выполнен',
  CLOSED: 'Закрыт',
};

/** Порядок секций списка при фильтре «Все». */
const STATUS_SECTIONS: Array<{ status: OdpzhScheduleStatus; label: string }> = [
  { status: 'NEW', label: 'Новые договора' },
  { status: 'IN_PROGRESS', label: 'В работе' },
  { status: 'INSTALLATIONS_DONE', label: 'Выполненные монтажи' },
  { status: 'CLOSED', label: 'Закрытые' },
];

/** Число колонок таблицы — для colSpan строк секций и пустого списка. */
const TABLE_COL_SPAN = 10;

export const ODPZH_DIRECTION_LABELS: Record<string, string> = {
  WINDOWS: 'Окна',
  DOORS: 'Двери',
  CEILINGS: 'Потолки',
  BLINDS: 'Жалюзи',
};

const DIRECTION_FILTERS: Array<{ key: OdpzhSchedulesPageModel['directionFilter']; label: string }> =
  [
    { key: 'ALL', label: 'Все' },
    { key: 'WINDOWS', label: 'Окна' },
    { key: 'DOORS', label: 'Двери' },
    { key: 'CEILINGS', label: 'Потолки' },
    { key: 'BLINDS', label: 'Жалюзи' },
  ];

function chipClass(active: boolean): string {
  return `${cdHub.contractsListChip}${active ? ` ${cdHub.contractsListChipActive}` : ''}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

function formatSum(sum: number | null): string {
  if (sum == null) return '—';
  return `${sum.toLocaleString('ru-RU')} ₽`;
}

function nearestDateClass(iso: string | null): string {
  if (!iso) return styles.nearestDate;
  const today = new Date().toISOString().slice(0, 10);
  if (iso <= today) return `${styles.nearestDate} ${styles.nearestDateToday}`;
  if (iso <= new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)) {
    return `${styles.nearestDate} ${styles.nearestDateSoon}`;
  }
  return styles.nearestDate;
}

/** Ячейка «Срок договора»: цвет — по уровню предупреждения. */
function deadlineCellClass(warning: OdpzhDeadlineWarningLevel | null): string {
  if (warning === 'OVERDUE' || warning === 'D3') {
    return `${styles.deadline} ${styles.deadlineUrgent}`;
  }
  if (warning === 'D10' || warning === 'D20') return `${styles.deadline} ${styles.deadlineWarn}`;
  return styles.deadline;
}

/** «до 21.10.2026 · осталось 3 дн.» / «просрочен 5 дн.» — двумя строками. */
function DeadlineCell({ item }: { item: OdpzhScheduleRow }) {
  if (!item.contractEndDate) return <>—</>;
  const days = item.deadlineDaysLeft;
  let second: string | null = null;
  if (days != null && days < 0) second = `просрочен ${Math.abs(days)} дн.`;
  else if (days === 0) second = 'сегодня';
  else if (days != null) second = `осталось ${days} дн.`;
  return (
    <div className={styles.deadlineCol}>
      <div>до {formatDate(item.contractEndDate)}</div>
      {second ? <div>{second}</div> : null}
    </div>
  );
}

/** Бейдж статуса; для «Закрыт» дата закрытия — второй строкой. */
function StatusBadge({ item }: { item: OdpzhScheduleRow }) {
  const closedDate = item.status === 'CLOSED' && item.closedAt ? formatDate(item.closedAt) : null;
  return (
    <span
      className={`${styles.badge} ${styles[`badge${item.status}`]}${
        closedDate ? ` ${styles.badgeStacked}` : ''
      }`}
    >
      {closedDate ? (
        <>
          <span>{STATUS_BADGES[item.status]}</span>
          <span>{closedDate}</span>
        </>
      ) : (
        STATUS_BADGES[item.status]
      )}
    </span>
  );
}

/**
 * Колонка «З/п»: полная з/п мастеров договора (итог заказ-нарядов после
 * прикрепления мастеров); в скобках — выдано авансов (₽ и % от полной з/п).
 * Если выдано больше 100% — бейдж «переплата».
 * При наведении — всплывающий журнал авансов (как в модалке «Заказ-наряды»),
 * поэтому родные title-подсказки внутри не нужны.
 */
function SalaryCell({ salary }: { salary: OdpzhScheduleRow['salary'] }) {
  const content = <SalaryCellValue salary={salary} />;
  if (!salary) return content;
  return <SalaryAdvancesHoverTooltip salary={salary}>{content}</SalaryAdvancesHoverTooltip>;
}

function SalaryCellValue({ salary }: { salary: OdpzhScheduleRow['salary'] }) {
  if (!salary || (salary.total == null && salary.paid <= 0)) {
    return (
      <span
        className={styles.subline}
        title={salary ? undefined : 'Мастера ещё не назначены на работы в заказ-нарядах'}
      >
        —
      </span>
    );
  }
  if (salary.total == null) {
    return (
      <div className={styles.sumCol}>
        <div>—</div>
        <span className={styles.subline}>({formatSum(salary.paid)})</span>
      </div>
    );
  }
  return (
    <div className={styles.sumCol}>
      <div>{formatSum(salary.total)}</div>
      <span className={styles.subline}>
        ({formatSum(salary.paid)} · {salary.paidPercent ?? 0}%)
        <SalaryOverpayBadge salary={salary} />
      </span>
    </div>
  );
}

/**
 * Колонка «Монтаж»: монтажники договора (каждый на своей строке) и под ними
 * ближайший запланированный монтаж либо метка «Монтаж выполнен».
 * Нет ни монтажников, ни монтажа — один прочерк.
 */
function InstallationCell({ item }: { item: OdpzhScheduleRow }) {
  const hasInstallation = item.allInstallationsDone || item.nearestInstallationDate != null;
  if (item.installerNames.length === 0 && !hasInstallation) {
    return (
      <td className={styles.installCell}>
        <span className={styles.noInstaller} title="Монтажник ещё не назначен">
          —
        </span>
      </td>
    );
  }
  return (
    <td className={styles.installCell}>
      <div className={styles.installCol}>
        {item.installerNames.length ? (
          item.installerNames.map((name) => (
            <span key={name} className={styles.installerName} title={name}>
              {name}
            </span>
          ))
        ) : (
          <span className={styles.noInstaller} title="Монтажник ещё не назначен">
            —
          </span>
        )}
        {item.allInstallationsDone ? (
          <span
            className={styles.doneBadge}
            title={`Все монтажи выполнены (${item.installationsDoneCount} из ${item.installationsTotalCount})`}
          >
            <span>Монтаж выполнен</span>
            <span>{formatDate(item.lastCompletedInstallationDate)}</span>
          </span>
        ) : (
          <span
            className={nearestDateClass(item.nearestInstallationDate)}
            title={
              item.installationsDoneCount > 0
                ? `Выполнено монтажей: ${item.installationsDoneCount} из ${item.installationsTotalCount}`
                : undefined
            }
          >
            {formatDate(item.nearestInstallationDate)}
          </span>
        )}
      </div>
    </td>
  );
}

/** Распределение неизвестно (ответ бэкенда прежней версии): иконка «Заказ-наряды» без подсветки. */
const NO_WORK_ORDER_DISTRIBUTION: OdpzhWorkOrderDistribution = {
  status: null,
  totalRows: 0,
  assignedRows: 0,
};

/**
 * Колонка «Действия» (как в план-графике ремонта): заказ-наряды договора — иконка
 * подсвечена, когда позиции заказ-наряда распределены мастерам; ведомость авансов
 * по договору — только ролям с правом создания ведомостей.
 */
function ActionsCell({
  item,
  canCreateAdvanceSheet,
  onOpenWorkOrders,
  onCreateAdvanceSheet,
}: {
  item: OdpzhScheduleRow;
  canCreateAdvanceSheet: boolean;
  onOpenWorkOrders: (item: OdpzhScheduleRow) => void;
  onCreateAdvanceSheet: (item: OdpzhScheduleRow) => void;
}) {
  const distribution = item.workOrderDistribution ?? NO_WORK_ORDER_DISTRIBUTION;
  return (
    <td>
      <div className={styles.actions}>
        <AdminTableIconButton
          aria-label="Заказ-наряды"
          className={packageWorkOrderDistributionClassName(distribution.status)}
          title={
            formatPackageWorkOrderHubModalTitle(item.contractNumber ?? undefined) +
            packageWorkOrderDistributionTitleSuffix(distribution)
          }
          onClick={() => onOpenWorkOrders(item)}
        >
          <PackageWorkOrdersHubIcon />
        </AdminTableIconButton>
        {canCreateAdvanceSheet ? (
          <AdminTableIconButton
            aria-label="Создать ведомость"
            title="Создать ведомость авансов по договору"
            onClick={() => onCreateAdvanceSheet(item)}
          >
            <ClipboardDocumentCheckIcon aria-hidden />
          </AdminTableIconButton>
        ) : null}
      </div>
    </td>
  );
}

export function OdpzhSchedulesPageView({ model }: { model: OdpzhSchedulesPageModel }) {
  const {
    statusFilter,
    setStatusFilter,
    viewMode,
    setViewMode,
    directionFilter,
    setDirectionFilter,
    search,
    setSearch,
    items,
    pagedItems,
    page,
    setPage,
    limit,
    setLimit,
    loading,
    message,
    setMessage,
    statusCounts,
    refresh,
    unpaidAdvanceSheets,
    refreshUnpaidAdvanceSheets,
  } = model;

  const { user } = useAuth();
  /** Создание ведомостей авансов — только роли-авторы ведомостей (как в план-графике ремонта). */
  const canCreateAdvanceSheets = isIasSheetAuthor(user?.role);

  const [successVisible, setSuccessVisible] = useState(false);
  const [successText, setSuccessText] = useState('');
  /** Договор, для которого открыта модалка «Заказ-наряды» (id строки — это id пакета). */
  const [workOrdersHubPackageId, setWorkOrdersHubPackageId] = useState<string | null>(null);
  /** Договор + мастер, для которых открыта модалка создания ведомости авансов. */
  const [advanceSheetContext, setAdvanceSheetContext] = useState<{
    item: OdpzhScheduleRow;
    installerId?: string;
  } | null>(null);
  /**
   * Модалка создания смонтирована постоянно и управляется этим флагом —
   * иначе открытие/закрытие обходилось бы без анимаций (условный рендер).
   */
  const [createSheetOpen, setCreateSheetOpen] = useState(false);
  /** Договор с несколькими прикреплёнными мастерами — ждёт выбора в мини-модалке. */
  const [advanceSheetPickItem, setAdvanceSheetPickItem] = useState<OdpzhScheduleRow | null>(null);
  const [installerPickerOpen, setInstallerPickerOpen] = useState(false);
  /**
   * Ведомость из чипа у переключателя вида. id держим и после закрытия — модалка
   * смонтирована постоянно, чтобы успевала проигрываться анимация закрытия.
   */
  const [advanceSheet, setAdvanceSheet] = useState<{ id: string; open: boolean } | null>(null);

  const flashSuccess = (text: string) => {
    setSuccessText(text);
    setSuccessVisible(true);
    window.setTimeout(() => setSuccessVisible(false), 2800);
  };

  /**
   * Ведомость создаётся на одного мастера. Если в «Заказ-нарядах» договора
   * прикреплён ровно один мастер — подставляем его сразу; если несколько — предлагаем выбрать.
   */
  const openAdvanceSheet = (item: OdpzhScheduleRow) => {
    const attached = item.attachedInstallers ?? [];
    if (attached.length > 1) {
      setAdvanceSheetPickItem(item);
      setInstallerPickerOpen(true);
      return;
    }
    setAdvanceSheetContext({ item, installerId: attached[0]?.id });
    setCreateSheetOpen(true);
  };

  const countTitle = `${items.length} в выборке`;

  /** Счётчики статусов в текущей выборке (без разбивки на страницы) — для заголовков секций. */
  const statusTotals = useMemo(() => {
    const totals = new Map<OdpzhScheduleStatus, number>();
    for (const item of items) {
      totals.set(item.status, (totals.get(item.status) ?? 0) + 1);
    }
    return totals;
  }, [items]);

  /** При фильтре «Все» — секции по статусам; иначе один плоский список. Таблица показывает
   *  записи текущей страницы, в заголовке секции — счётчик статуса во всей выборке. */
  const sections = useMemo(() => {
    if (statusFilter !== 'ALL') {
      return [{ id: statusFilter, label: null as string | null, items: pagedItems }];
    }
    return STATUS_SECTIONS.map(({ status, label }) => ({
      id: status,
      label,
      items: pagedItems.filter((item) => item.status === status),
    })).filter((section) => section.items.length > 0);
  }, [pagedItems, statusFilter]);

  /*
   * Горизонтальный скролл со стрелками — как у таблицы «Договоры в расчёте»
   * (общий DataTable): наведение на стрелку плавно прокручивает таблицу.
   */
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(false);

  const stopScrolling = useCallback(() => {
    if (scrollIntervalRef.current) {
      clearInterval(scrollIntervalRef.current);
      scrollIntervalRef.current = null;
    }
  }, []);

  const startScrolling = useCallback(
    (direction: 'left' | 'right') => {
      stopScrolling();
      scrollIntervalRef.current = setInterval(() => {
        const container = scrollContainerRef.current;
        if (!container) {
          stopScrolling();
          return;
        }
        const maxScroll = container.scrollWidth - container.clientWidth;
        if (direction === 'left') {
          container.scrollLeft = Math.max(0, container.scrollLeft - 10);
          if (container.scrollLeft === 0) stopScrolling();
        } else {
          container.scrollLeft = Math.min(maxScroll, container.scrollLeft + 10);
          if (container.scrollLeft >= maxScroll - 1) stopScrolling();
        }
      }, 16);
    },
    [stopScrolling]
  );

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const checkScrollability = () => {
      const hasHorizontalScroll = container.scrollWidth > container.clientWidth;
      const maxScrollLeft = container.scrollWidth - container.clientWidth;
      setShowLeftArrow(hasHorizontalScroll && container.scrollLeft > 5);
      setShowRightArrow(hasHorizontalScroll && container.scrollLeft < maxScrollLeft - 5);
    };

    checkScrollability();
    container.addEventListener('scroll', checkScrollability, { passive: true });
    window.addEventListener('resize', checkScrollability);
    const timeouts = [0, 100].map((delay) => setTimeout(checkScrollability, delay));

    return () => {
      container.removeEventListener('scroll', checkScrollability);
      window.removeEventListener('resize', checkScrollability);
      timeouts.forEach(clearTimeout);
    };
  }, [pagedItems, viewMode]);

  useEffect(() => stopScrolling, [stopScrolling]);

  /** Чипы активных фильтров для свёрнутого состояния (как в журнале ДП). */
  const filtersSummary = useMemo(() => {
    const labels: string[] = [];
    const statusLabel = STATUS_TABS.find((tab) => tab.key === statusFilter)?.label;
    if (statusFilter !== 'ALL' && statusLabel) labels.push(`Статус: ${statusLabel}`);
    if (directionFilter !== 'ALL') {
      const directionLabel = DIRECTION_FILTERS.find((tab) => tab.key === directionFilter)?.label;
      if (directionLabel) labels.push(`Направление: ${directionLabel}`);
    }
    if (search.trim()) labels.push(`Поиск: ${search.trim()}`);
    return labels;
  }, [statusFilter, directionFilter, search]);

  return (
    <div
      className={`${cdBase.page} ${cdWorkspace.pageWide} ${cdHub.contractsListPage} ${styles.pageFullWidth}`}
    >
      <div className={cdHub.editorHeader}>
        <div className={cdHub.contractsListHeaderLeft}>
          <div className={cdHub.contractsHeaderTitleRow}>
            <div className={cdHub.contractsHeaderTitleCluster}>
              <div className={cdHub.contractsListHeaderTitleGroup}>
                <h1 className={cdHub.title}>План-график ОДПЖ</h1>
                <OdpzhSchedulesRulesInfoTip />
              </div>
              <span className={cdHub.contractsListCount} title={countTitle}>
                <span className={cdHub.contractsListCountDesktop}>{countTitle}</span>
                <span className={cdHub.contractsListCountMobile}>{items.length}</span>
              </span>
              <AdminSaveNotice visible={successVisible} className={styles.headerSuccessNotice}>
                {successText}
              </AdminSaveNotice>
            </div>
          </div>
        </div>
        <div className={cdHub.contractsHeaderIconActionsDesktop}>
          <AdminListRefreshButton
            disabled={loading}
            busy={loading}
            title="Обновить"
            aria-label="Обновить"
            onClick={() => void refresh()}
          />
        </div>
      </div>

      <div className={styles.viewModeBar}>
        <div className={styles.viewModeRow} role="group" aria-label="Режим отображения">
          <button
            type="button"
            className={`${styles.viewModeBtn}${viewMode === 'list' ? ` ${styles.viewModeBtnActive}` : ''}`}
            onClick={() => setViewMode('list')}
          >
            Список
          </button>
          <button
            type="button"
            className={`${styles.viewModeBtn}${viewMode === 'timeline' ? ` ${styles.viewModeBtnActive}` : ''}`}
            onClick={() => setViewMode('timeline')}
          >
            Таймлайн
          </button>
        </div>
        {unpaidAdvanceSheets.length > 0 ? (
          <div className={styles.unpaidSheetsRow} aria-label="Невыплаченные ведомости авансов">
            {unpaidAdvanceSheets.map((sheet) => (
              <button
                key={sheet.id}
                type="button"
                className={
                  sheet.status === 'QUESTION'
                    ? `${styles.unpaidSheetChip} ${styles.unpaidSheetChipQuestion}`
                    : styles.unpaidSheetChip
                }
                title={`Ведомость № ${sheet.number} от ${formatIasDate(sheet.createdAt)} — ${sheet.installer.name}: выдано ${sheet.paidCount} из ${sheet.itemsCount}`}
                onClick={() => setAdvanceSheet({ id: sheet.id, open: true })}
              >
                {formatIasShortName(sheet.installer.name)} · {formatIasMoney(sheet.totalAmount)}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {message ? (
        <div className={`${styles.message} ${styles.messageerror}`}>
          <span>{message}</span>
          <button type="button" onClick={() => setMessage(null)} aria-label="Закрыть">
            ×
          </button>
        </div>
      ) : null}

      <CollapsibleFiltersPanel
        storageKey="admin_odpzh_schedules_filters_collapsed"
        title="Фильтры план-графика"
        summaryLabels={filtersSummary}
      >
        <div className={cdHub.contractsListFiltersStack}>
          <div className={cdHub.contractsListChipRow} role="group" aria-label="Статус">
            <span className={cdHub.contractsListChipRowLabel}>Статус</span>
            {STATUS_TABS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                disabled={loading || (viewMode === 'timeline' && key === 'CLOSED')}
                className={chipClass(statusFilter === key)}
                onClick={() => setStatusFilter(key)}
              >
                {label} ({statusCounts[key]})
              </button>
            ))}
          </div>
          <div className={cdHub.contractsListChipRow} role="group" aria-label="Направление">
            <span className={cdHub.contractsListChipRowLabel}>Направление</span>
            {DIRECTION_FILTERS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                disabled={loading}
                className={chipClass(directionFilter === key)}
                onClick={() => setDirectionFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className={cdHub.contractsListFilters}>
            {/* Не блокируем поле при загрузке: disabled снимает фокус
                (поиск перезагружает список во время набора). */}
            <input
              type="search"
              className={
                search.trim()
                  ? `${cdHub.contractsListSearchInput} ${cdHub.contractsListFilterActive}`
                  : cdHub.contractsListSearchInput
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по номеру договора, ФИО заказчика, адресу..."
              aria-label="Поиск по номеру договора, ФИО заказчика, адресу"
            />
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value) as AdminListPageLimit)}
              disabled={loading}
              className={`${cdHub.contractsListSelect} ${cdHub.contractsListPageLimitSelect}`}
              aria-label="Количество строк на странице"
            >
              {ADMIN_LIST_PAGE_LIMIT_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n} на странице
                </option>
              ))}
            </select>
          </div>
        </div>
      </CollapsibleFiltersPanel>

      {viewMode === 'timeline' ? (
        <OdpzhSchedulesGanttTimeline items={items} loading={loading} />
      ) : (
        <div className={styles.tableWrap}>
          <div className={dataTableStyles.tableWrapper}>
            {showLeftArrow ? (
              <div
                className={`${dataTableStyles.scrollArrow} ${dataTableStyles.scrollArrowLeft}`}
                onMouseEnter={() => startScrolling('left')}
                onMouseLeave={stopScrolling}
              >
                ←
              </div>
            ) : null}
            <div className={dataTableStyles.scrollContainer} ref={scrollContainerRef}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>№ / дата</th>
                    <th>Направление</th>
                    <th>Клиент / адрес</th>
                    <th>Стоимость</th>
                    <th
                      title={
                        'Полная з/п мастеров по заказ-нарядам договора; ' +
                        'в скобках — выдано авансов (₽ и % от полной з/п)'
                      }
                    >
                      З/п
                    </th>
                    <th>Срок договора</th>
                    <th>Монтаж</th>
                    <th>Примечание</th>
                    <th>Статус</th>
                    <th>Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((section) => (
                    <Fragment key={section.id}>
                      {section.label ? (
                        <tr
                          className={`${styles.statusSectionRow} ${styles[`statusSectionRow${section.id}`]}`}
                        >
                          <td colSpan={TABLE_COL_SPAN}>
                            {section.label} (
                            {statusTotals.get(section.id as OdpzhScheduleStatus) ?? 0})
                          </td>
                        </tr>
                      ) : null}
                      {section.items.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div className={styles.contractCol}>
                              <div className={styles.contractNumber}>
                                {item.contractNumber ?? '—'}
                                {item.contractDate ? (
                                  <span className={styles.contractDate} title="Дата договора">
                                    {' '}
                                    от {formatDate(item.contractDate)}
                                  </span>
                                ) : null}
                              </div>
                              {item.objectDescription ? (
                                <div className={styles.subline} title={item.objectDescription}>
                                  {item.objectDescription}
                                </div>
                              ) : null}
                            </div>
                          </td>
                          <td className={styles.nowrap}>
                            {ODPZH_DIRECTION_LABELS[item.kind] ?? item.kind}
                          </td>
                          <td>
                            <div className={styles.customerCell}>
                              <div>{item.customerName ?? '—'}</div>
                              {item.customerAddress ? (
                                <span className={styles.subline} title={item.customerAddress}>
                                  {item.customerAddress}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className={styles.sum}>
                            <div className={styles.sumCol}>
                              <div>{formatSum(item.contractSum)}</div>
                              {item.paidPercent != null ? (
                                <PaidPercentBadge percent={item.paidPercent} />
                              ) : null}
                            </div>
                          </td>
                          <td className={styles.sum}>
                            <SalaryCell salary={item.salary} />
                          </td>
                          <td
                            className={deadlineCellClass(item.deadlineWarning)}
                            title={
                              item.contractDate
                                ? `Договор от ${formatDate(item.contractDate)}${
                                    item.workPeriodDays != null
                                      ? ` · срок ${item.workPeriodDays} раб. дн.`
                                      : ''
                                  }`
                                : undefined
                            }
                          >
                            <DeadlineCell item={item} />
                          </td>
                          <InstallationCell item={item} />
                          <td className={styles.noteCell} title={item.managerNote ?? undefined}>
                            {item.managerNote ?? '—'}
                          </td>
                          <td className={styles.statusCell}>
                            <StatusBadge item={item} />
                          </td>
                          <ActionsCell
                            item={item}
                            canCreateAdvanceSheet={canCreateAdvanceSheets}
                            onOpenWorkOrders={(row) => setWorkOrdersHubPackageId(row.id)}
                            onCreateAdvanceSheet={openAdvanceSheet}
                          />
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                  {!loading && items.length === 0 ? (
                    <tr>
                      <td colSpan={TABLE_COL_SPAN} className={styles.empty}>
                        Нет договоров в этом разделе
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            {showRightArrow ? (
              <div
                className={`${dataTableStyles.scrollArrow} ${dataTableStyles.scrollArrowRight}`}
                onMouseEnter={() => startScrolling('right')}
                onMouseLeave={stopScrolling}
              >
                →
              </div>
            ) : null}
          </div>
          <AdminTablePagination
            page={page}
            limit={limit}
            total={items.length}
            onPageChange={setPage}
            className={cdHub.contractsListPagination}
            activePageClassName={cdHub.contractsListPaginationPageActive}
          />
        </div>
      )}

      {workOrdersHubPackageId ? (
        <PackageWorkOrdersHubListModal
          packageId={workOrdersHubPackageId}
          isOpen
          onClose={() => setWorkOrdersHubPackageId(null)}
          onUpdated={() => void refresh()}
        />
      ) : null}

      <AdvanceSheetInstallerPickerModal
        isOpen={installerPickerOpen}
        onClose={() => setInstallerPickerOpen(false)}
        contractNumber={advanceSheetPickItem?.contractNumber}
        installers={advanceSheetPickItem?.attachedInstallers ?? []}
        onPick={(installerId) => {
          setInstallerPickerOpen(false);
          if (!advanceSheetPickItem) return;
          setAdvanceSheetContext({ item: advanceSheetPickItem, installerId });
          setCreateSheetOpen(true);
        }}
        onPickFromRegistry={() => {
          setInstallerPickerOpen(false);
          if (!advanceSheetPickItem) return;
          setAdvanceSheetContext({ item: advanceSheetPickItem });
          setCreateSheetOpen(true);
        }}
      />

      <InstallerAdvanceSheetCreateModal
        isOpen={createSheetOpen}
        onClose={() => setCreateSheetOpen(false)}
        installerId={advanceSheetContext?.installerId}
        items={
          advanceSheetContext
            ? [
                {
                  packageId: advanceSheetContext.item.id,
                  label:
                    [advanceSheetContext.item.contractNumber, advanceSheetContext.item.customerName]
                      .filter(Boolean)
                      .join(' — ') || 'Договор без номера',
                },
              ]
            : undefined
        }
        onCreated={(sheet) => {
          flashSuccess(formatIasCreatedMessage(sheet));
          void refresh();
        }}
      />

      <InstallerAdvanceSheetDetailModal
        isOpen={Boolean(advanceSheet?.open)}
        sheetId={advanceSheet?.id ?? ''}
        onClose={() => {
          setAdvanceSheet((current) => (current ? { ...current, open: false } : current));
          void refreshUnpaidAdvanceSheets();
        }}
      />
    </div>
  );
}
