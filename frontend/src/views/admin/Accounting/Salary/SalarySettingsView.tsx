'use client';

import { useMemo, useState } from 'react';

import type {
  SalaryAssignmentPeriodInput,
  SalaryCategory,
  SalaryCategoryRatesPeriodInput,
  SalaryGlobalParamsPeriod,
  SalaryGlobalParamsPeriodInput,
  SalarySettings,
} from '@/shared/api/accounting/admin-salary';
import {
  pickCategoryRateValues,
  pickGlobalParamValues,
} from '@/shared/api/accounting/admin-salary';
import type { CrmUser, Office } from '@/shared/api/admin-crm';
import { describePeriodRange } from '@/shared/lib/effective-periods';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { DataTable } from '@/shared/ui/admin/DataTable';
import dpStyles from '@/views/admin/CRM/MoneyMovements/MoneyMovements.module.css';

import { AssignmentField } from './AssignmentField';
import { EmployeePeriodsSection } from './EmployeePeriodsSection';
import {
  DisciplineFields,
  type GlobalParamsFormState,
  MaterialsFields,
  SalesBonusFields,
  TaxField,
  describeGlobalParamsChanges,
} from './GlobalParamsFields';
import { GlobalPeriodModal } from './GlobalPeriodModal';
import { SalaryCategoryModal } from './SalaryCategoryModal';
import styles from './SalaryPage.module.css';
import { SalaryRateRuleModal } from './SalaryRateRuleModal';
import { SalarySubstitutionsSection } from './SalarySubstitutionsSection';
import { useManagerSubstitutions } from './hooks/useManagerSubstitutions';
import type { SalarySettingsModel } from './hooks/useSalarySettings';
import { EffectiveDateModal } from './periods/EffectiveDateModal';
import { EffectivePeriodsList } from './periods/EffectivePeriodsList';
import { SALARY_ROLE_OPTIONS, formatPercent } from './salary-page.constants';

type SettingsViewProps = {
  model: SalarySettingsModel;
  offices: Office[];
  users: CrmUser[];
  settings: SalarySettings | null;
  settingsLoading: boolean;
  reloadSettings: () => Promise<void>;
};

function userName(user: CrmUser): string {
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

/** Ставки направления одной строкой — для таблицы. */
function ratesSummary(c: SalaryCategory): string {
  return `ВС ${formatPercent(c.vsPercent)} · сплит ${c.splitSign}/${c.splitClose} · мен. ${formatPercent(
    c.managerPercent
  )} · зам. ${formatPercent(c.surveyorPercent)} · бриг. ${formatPercent(c.brigadierPercent)}`;
}

/** Вкладка «Настройки» (только суперадмин): параметры по периодам, назначения, направления, правила. */
export function SalarySettingsView({
  model,
  offices,
  users,
  settings,
  settingsLoading,
  reloadSettings,
}: SettingsViewProps) {
  const categories = settings?.categories ?? [];
  const sortedUsers = useMemo(
    () => users.slice().sort((a, b) => userName(a).localeCompare(userName(b), 'ru')),
    [users]
  );
  const substitutionsModel = useManagerSubstitutions();
  const [historyOpen, setHistoryOpen] = useState(false);
  const globalForm = model.globalForm;

  const columns = useMemo(
    () => [
      {
        key: 'name',
        title: 'Направление',
        sortable: true,
        render: (c: SalaryCategory) => (
          <span className={styles.nameCell}>
            {c.name} <span className={styles.mutedCell}>({c.code})</span>
          </span>
        ),
      },
      {
        key: 'rates',
        title: 'Ставки на сегодня',
        render: (c: SalaryCategory) => (
          <span className={styles.subline} title={ratesSummary(c)}>
            {ratesSummary(c)}
          </span>
        ),
      },
      {
        key: 'minPrepaidPercent',
        title: 'Мин. предоплата',
        render: (c: SalaryCategory) =>
          c.minPrepaidPercent > 0 ? formatPercent(c.minPrepaidPercent) : '—',
      },
      {
        key: 'periods',
        title: 'История ставок',
        render: (c: SalaryCategory) =>
          `${c.ratePeriods.length} ${pluralPeriods(c.ratePeriods.length)}`,
      },
      {
        key: 'isActive',
        title: 'Активна',
        sortable: true,
        render: (c: SalaryCategory) => (
          <span
            className={`${styles.statusBadge} ${c.isActive ? styles.statusActive : styles.statusInactive}`}
          >
            {c.isActive ? 'да' : 'нет'}
          </span>
        ),
      },
      {
        key: 'actions',
        title: '',
        render: (c: SalaryCategory) => (
          <div className={dpStyles.entryActions}>
            <button
              type="button"
              className={dpStyles.editEntryBtn}
              onClick={() => model.openEditCategoryModal(c)}
              title="Изменить направление и ставки"
              aria-label="Изменить направление"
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
                <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
              </svg>
            </button>
            <button
              data-admin-mutation
              type="button"
              className={dpStyles.deleteEntryBtn}
              onClick={() => model.setDeleteCategoryTarget(c)}
              title="Удалить направление"
              aria-label="Удалить направление"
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
          </div>
        ),
      },
    ],
    [model]
  );

  if ((settingsLoading && !settings) || !settings || !globalForm) {
    return <div className={styles.hintBlock}>Загрузка настроек…</div>;
  }

  const patchGlobal = (patch: Partial<GlobalParamsFormState>) =>
    model.setGlobalForm((f) => (f ? { ...f, ...patch } : f));

  const describeParamsPeriod = (period: SalaryGlobalParamsPeriod) => {
    const index = model.paramsPeriods.findIndex((item) => item.id === period.id);
    return describeGlobalParamsChanges(period, model.paramsPeriods[index - 1] ?? null);
  };

  return (
    <div className={styles.tabSection}>
      {/* Параметры расчёта: показывают период на сегодня; «Сохранить параметры» применяет изменения с даты */}
      <section className={styles.settingsPanel} aria-label="Общие параметры">
        <h2 className={styles.sectionTitle}>Общие параметры</h2>
        <p className={styles.mutedCell}>
          Показаны значения периода, действующего на сегодня. Изменения применяются с даты — расчёт
          за прошедшие периоды остаётся по прежним значениям.
        </p>
        <TaxField form={globalForm} onChange={patchGlobal} disabled={model.globalSaving} />
        <p className={styles.mutedCell}>
          Удерживается из фондов ВС, замерщиков и бригадира; з/п менеджеров не уменьшает.
        </p>
      </section>

      {/* Назначить исполнителя: назначения действуют по периодам — выбор в списке открывает
          «применить с даты», история периодов рядом с каждым полем */}
      <section className={styles.settingsPanel} aria-label="Назначить исполнителя">
        <h2 className={styles.sectionTitle}>Назначить исполнителя</h2>
        <p className={styles.mutedCell}>
          Назначение действует с даты: расчёт за прошедшие периоды остаётся по тому, кто был
          назначен на дату события (заключение, закрытие, доп. соглашение, оплата «Материалов»).
        </p>
        <div className={styles.settingsGrid}>
          {model.assignmentTargets().map((target) => (
            <AssignmentField
              key={target.categoryId ? `${target.kind}-${target.categoryId}` : target.kind}
              target={target}
              label={target.label}
              users={sortedUsers}
              todayIso={model.todayIso}
              busy={model.assignmentSaving}
              onPick={(userId) => model.openAssignmentModal(target.kind, target.categoryId, userId)}
              onEditPeriod={(period) => model.openAssignmentPeriodEdit(target, period)}
              onDeletePeriod={(period) => model.requestDeleteAssignmentPeriod(target, period)}
            />
          ))}
        </div>
        <p className={styles.mutedCell}>
          Бригадир получает бригадирский фонд; ведущий специалист (ВС) — з/п ВС по своему
          направлению и по «Материалам» (если назначен).
        </p>
      </section>

      {/* Контроль дисциплины */}
      <section className={styles.settingsPanel} aria-label="Контроль дисциплины">
        <h2 className={styles.sectionTitle}>Контроль дисциплины</h2>
        <DisciplineFields form={globalForm} onChange={patchGlobal} disabled={model.globalSaving} />
        <p className={styles.mutedCell}>
          Удержание берётся на дату нарушения: если на тот день контроль был выключен, удержания
          нет.
        </p>
      </section>

      {/* Премии по итогам продаж */}
      <section className={styles.settingsPanel} aria-label="Премии по итогам продаж">
        <h2 className={styles.sectionTitle}>Премии по итогам продаж</h2>
        <SalesBonusFields form={globalForm} onChange={patchGlobal} disabled={model.globalSaving} />
        <p className={styles.mutedCell}>
          Премии за месяц считаются по значениям на последний день месяца.
        </p>
      </section>

      {/* Материалы: з/п с оплат журнала ДП */}
      <section className={styles.settingsPanel} aria-label="Материалы (оплаты журнала ДП)">
        <h2 className={styles.sectionTitle}>Материалы (оплаты журнала ДП)</h2>
        <p className={styles.mutedCell}>
          «Материалы» — не направление договоров: з/п начисляется на записи журнала ДП с
          направлением «Материалы». Менеджер записи получает % от суммы оплаты, ведущий специалист
          по «Материалам» (назначается выше) — свой % от суммы. Ставки берутся на дату оплаты.
        </p>
        <MaterialsFields form={globalForm} onChange={patchGlobal} disabled={model.globalSaving} />
      </section>

      {/* История параметров */}
      <section className={styles.settingsPanel} aria-label="История параметров расчёта">
        <h2 className={styles.sectionTitle}>История параметров расчёта</h2>
        <button
          type="button"
          className={styles.addRuleBtn}
          onClick={() => setHistoryOpen((open) => !open)}
          disabled={model.globalSaving}
        >
          {historyOpen ? 'Скрыть историю' : `Показать историю (${model.paramsPeriods.length})`}
        </button>
        {historyOpen ? (
          <EffectivePeriodsList
            periods={model.paramsPeriods}
            todayIso={model.todayIso}
            continuous
            renderValue={describeParamsPeriod}
            onEdit={model.editParamsPeriod}
            onDelete={model.requestDeleteParamsPeriod}
            busy={model.globalSaving}
          />
        ) : null}
      </section>

      {/* Планы продаж менеджеров */}
      <section className={styles.settingsPanel} aria-label="Планы продаж менеджеров">
        <h2 className={styles.sectionTitle}>Планы продаж менеджеров</h2>
        <p className={styles.mutedCell}>
          Индивидуально каждому менеджеру: при достижении порога объёма продаж за месяц — премия в %
          от з/п менеджера по договорам за этот месяц; действует самый высокий достигнутый порог.
          План берётся на последний день завершённого месяца.
        </p>
        <EmployeePeriodsSection
          kind="plan"
          entries={settings.managerSalesPlans}
          users={sortedUsers}
          busy={model.globalSaving}
          onChanged={reloadSettings}
          onError={model.showError}
          onNotice={model.showNotice}
        />
      </section>

      {/* Оклады */}
      <section className={styles.settingsPanel} aria-label="Месячные оклады сотрудников">
        <h2 className={styles.sectionTitle}>Месячные оклады сотрудников</h2>
        <p className={styles.mutedCell}>
          За период начисляется дневная доля оклада, действующего на этот день. Способ деления —
          свой у каждого периода: по календарным дням (оклад / число дней в месяце за каждый день)
          или по рабочим дням графика сотрудника из настроек рабочих дней (оклад / число рабочих
          дней в месяце за каждый рабочий день; выходные и праздники не начисляются). Прогул стоит
          дневную долю на дату прогула.
        </p>
        <EmployeePeriodsSection
          kind="salary"
          entries={settings.employeeSalaries}
          users={sortedUsers}
          busy={model.globalSaving}
          onChanged={reloadSettings}
          onError={model.showError}
          onNotice={model.showNotice}
        />
      </section>

      {/* Доплата «транспортные» */}
      <section className={styles.settingsPanel} aria-label="Доплата «транспортные»">
        <h2 className={styles.sectionTitle}>Доплата «транспортные»</h2>
        <p className={styles.mutedCell}>
          Назначается нужным сотрудникам, сумма у каждого своя. Начисляется по дням как оклад: за
          каждый день периода — 1/N месячной суммы, действующей на этот день (N — число дней в
          месяце этого дня); удержания из оклада на доплату не распространяются.
        </p>
        <EmployeePeriodsSection
          kind="transport"
          entries={settings.employeeTransports}
          users={sortedUsers}
          busy={model.globalSaving}
          onChanged={reloadSettings}
          onError={model.showError}
          onNotice={model.showNotice}
        />
      </section>

      {/* Направления */}
      <div className={styles.tableBlock}>
        <h2 className={styles.sectionTitle}>Направления договоров и ставки по должностям</h2>
        <DataTable
          data={categories}
          columns={columns}
          keyExtractor={(c) => c.id}
          getRowClassName={(c) => (c.isActive ? undefined : styles.rowInactive)}
          emptyMessage="Направлений нет — добавьте первой кнопкой «+ Направление» в шапке раздела"
        />
      </div>

      {/* Подмены менеджеров (отпуск/больничный) */}
      <SalarySubstitutionsSection model={substitutionsModel} users={sortedUsers} />

      {/* Правила по офисам */}
      <div className={styles.tableBlock}>
        <h2 className={styles.sectionTitle}>
          Переопределения ставок по офисам
          <span className={styles.mutedCell}> (приоритет: договор → офис → направление)</span>
        </h2>
        <div className={styles.rulesList}>
          {categories.map((category) => (
            <div key={category.id} className={styles.rulesBlock}>
              <div className={styles.rulesBlockHeader}>
                <span className={styles.nameCell}>{category.name}</span>
                <button
                  data-admin-mutation
                  type="button"
                  className={styles.addRuleBtn}
                  onClick={() => model.openRuleModal(category)}
                  disabled={model.rulesSaving}
                >
                  + Правило
                </button>
              </div>
              {category.rateRules.length === 0 ? (
                <span className={styles.mutedCell}>переопределений нет</span>
              ) : (
                <div className={styles.rulesChips}>
                  {category.rateRules.map((rule) => (
                    <span key={rule.id} className={styles.ruleChip}>
                      {rule.officeName ?? 'Все офисы'} ·{' '}
                      {SALARY_ROLE_OPTIONS.find((r) => r.value === rule.role)?.label ?? rule.role} ·{' '}
                      {formatPercent(rule.percent)}
                      {' · '}
                      {describePeriodRange(rule)}
                      <button
                        data-admin-mutation
                        type="button"
                        className={styles.ruleChipRemove}
                        onClick={() => model.setDeleteRuleTarget({ category, ruleId: rule.id })}
                        disabled={model.deletingRule}
                        title="Удалить правило"
                        aria-label="Удалить правило"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Применить назначение с даты: выбор сотрудника в списке открывает эту модалку */}
      <EffectiveDateModal<SalaryAssignmentPeriodInput>
        isOpen={model.assignmentModal !== null}
        onClose={model.closeAssignmentModal}
        subject={model.assignmentModal?.target.subject ?? 'назначение'}
        periods={model.assignmentModal?.target.periods ?? []}
        continuous
        replaceId={model.assignmentModal?.replaceId}
        makeDraft={(range) => ({
          id: undefined,
          ...range,
          userId: model.assignmentModal?.userId || null,
        })}
        valueOf={(period) => ({ userId: period.userId })}
        busy={model.assignmentSaving}
        onApply={async (next) => {
          const target = model.assignmentModal?.target;
          if (!target) return;
          await model.saveAssignmentPeriods(target, next);
        }}
      >
        <label className={styles.settingsField}>
          <span>Сотрудник</span>
          <select
            value={model.assignmentModal?.userId ?? ''}
            disabled={model.assignmentSaving}
            onChange={(e) => model.setAssignmentModalUser(e.target.value)}
          >
            <option value="">— не назначен —</option>
            {sortedUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {userName(u)}
              </option>
            ))}
          </select>
        </label>
      </EffectiveDateModal>

      <ConfirmModal
        isOpen={model.pendingDeleteAssignment !== null}
        onClose={model.cancelDeleteAssignment}
        onConfirm={model.confirmDeleteAssignment}
        title="Удалить период назначения?"
        message="Период уже начался: без него назначение на прошедших датах изменится, и расчёт з/п за них будет пересчитан. Продолжить?"
        confirmText="Удалить"
        variant="danger"
      />

      {/* Применить параметры с даты */}
      <EffectiveDateModal<SalaryGlobalParamsPeriodInput>
        isOpen={model.applyParamsOpen}
        onClose={model.closeApplyParams}
        subject="параметры"
        periods={model.paramsPeriods}
        continuous
        makeDraft={(range) => {
          // Вызывается только когда форма заполнена верно (иначе применяет draftError)
          if (!model.globalDraft.values)
            throw new Error(model.globalDraft.error ?? 'Заполните поля');
          return { id: undefined, ...range, ...model.globalDraft.values };
        }}
        valueOf={pickGlobalParamValues}
        draftError={model.globalDraft.error}
        busy={model.globalSaving}
        onApply={async (next) => {
          await model.applyParams(next);
        }}
      />

      {/* Правка периода параметров */}
      <GlobalPeriodModal
        isOpen={model.editingParamsPeriod !== null}
        onClose={model.closeParamsPeriodModal}
        period={model.editingParamsPeriod}
        periods={model.paramsPeriods}
        busy={model.globalSaving}
        onSave={model.saveParamsPeriod}
      />

      <SalaryCategoryModal
        isOpen={model.categoryModalOpen}
        onClose={model.closeCategoryModal}
        category={model.editingCategory}
        saving={model.categorySaving}
        ratesSaving={model.ratesSaving}
        todayIso={model.todayIso}
        onSubmit={(input) => void model.handleSubmitCategory(input)}
        onSaveRatesPeriod={(next) => model.saveRatesPeriod(model.editingCategory?.id ?? '', next)}
        onDeleteRatePeriod={(period) => {
          if (model.editingCategory) model.requestDeleteRatesPeriod(model.editingCategory, period);
        }}
      />

      {/* Применить ставки направления с даты */}
      <EffectiveDateModal<SalaryCategoryRatesPeriodInput>
        isOpen={model.pendingRates !== null}
        onClose={model.closeApplyRates}
        subject="ставки направления"
        periods={model.pendingRates?.category.ratePeriods ?? []}
        continuous
        makeDraft={(range) => {
          if (!model.pendingRates) throw new Error('Ставки не выбраны');
          return { id: undefined, ...range, ...model.pendingRates.rates };
        }}
        valueOf={pickCategoryRateValues}
        busy={model.ratesSaving}
        onApply={async (next) => {
          await model.applyCategoryRates(next);
        }}
      />

      <SalaryRateRuleModal
        isOpen={model.ruleCategory != null}
        onClose={model.closeRuleModal}
        category={model.ruleCategory}
        offices={offices}
        saving={model.rulesSaving}
        onSubmit={(input) => void model.handleSubmitRule(input)}
      />

      <ConfirmModal
        isOpen={model.pendingDeleteParams !== null}
        onClose={model.cancelDeleteParams}
        onConfirm={model.confirmDeleteParams}
        title="Удалить период параметров?"
        message="Период уже начался: удаление изменит значения на прошедших датах, и расчёт з/п за них будет пересчитан. Продолжить?"
        confirmText="Удалить"
        variant="danger"
      />

      <ConfirmModal
        isOpen={model.pendingDeleteRates !== null}
        onClose={model.cancelDeleteRates}
        onConfirm={model.confirmDeleteRates}
        title="Удалить период ставок?"
        message="Период уже начался: удаление изменит ставки на прошедших датах, и расчёт з/п за них будет пересчитан. Продолжить?"
        confirmText="Удалить"
        variant="danger"
      />

      <ConfirmModal
        isOpen={model.deleteCategoryTarget != null}
        onClose={() => model.setDeleteCategoryTarget(null)}
        onConfirm={() => void model.handleDeleteCategory()}
        title="Удалить направление"
        message={
          model.deleteCategoryTarget
            ? `Направление «${model.deleteCategoryTarget.name}» будет удалено. Направление с договорами удалить нельзя. Продолжить?`
            : ''
        }
        confirmText="Удалить"
        variant="danger"
        closeOnConfirm={false}
        confirmLoading={model.deletingCategory}
      />

      <ConfirmModal
        isOpen={model.deleteRuleTarget != null}
        onClose={() => model.setDeleteRuleTarget(null)}
        onConfirm={() => void model.handleDeleteRule()}
        title="Удалить правило ставок"
        message={
          model.deleteRuleTarget
            ? `Правило для направления «${model.deleteRuleTarget.category.name}» будет удалено. Продолжить?`
            : ''
        }
        confirmText="Удалить"
        variant="danger"
        closeOnConfirm={false}
        confirmLoading={model.deletingRule}
      />
    </div>
  );
}

function pluralPeriods(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'период';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'периода';
  return 'периодов';
}
