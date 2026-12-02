'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  SalaryCategory,
  SalaryCategoryRatesPeriod,
  SalaryCategoryRatesPeriodInput,
  SalaryCategoryRatesValues,
  SalaryGlobalParamsPeriod,
  SalaryGlobalParamsPeriodInput,
  SalarySettings,
} from '@/shared/api/accounting/admin-salary';
import {
  createSalaryCategory,
  deleteSalaryCategory,
  deleteSalaryRateRule,
  pickCategoryRateValues,
  pickGlobalParamValues,
  saveSalaryBrigadier,
  saveSalaryCategoryRates,
  saveSalaryGlobalParams,
  saveSalaryMaterialsLeadSpecialist,
  updateSalaryCategory,
  upsertSalaryRateRule,
} from '@/shared/api/accounting/admin-salary';
import {
  currentPeriod,
  getMoscowTodayIso,
  periodsAffectPast,
  removeContinuousPeriod,
} from '@/shared/lib/effective-periods';

import {
  type GlobalParamsFormState,
  globalParamsFormFromValues,
  globalParamsValuesFromForm,
} from '../GlobalParamsFields';

/** Payload модалки создания/правки направления: справочные поля и ставки. */
export interface SalaryCategoryInput {
  /** Только при создании. */
  code?: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
  /** Ставки: у нового направления — первый период, у существующего — «применить с даты». */
  rates: SalaryCategoryRatesValues;
}

/** Payload модалки правила ставок: переопределение на период. */
export interface SalaryRateRuleInput {
  officeId: string | null;
  role: string;
  percent: number;
  /** '' — с начала учёта. */
  dateFrom: string;
  /** '' — бессрочно. */
  dateTo: string;
}

type Feedback = { error: string | null; notice: string | null };

const RATE_KEYS = Object.keys({
  vsPercent: 0,
  splitSign: 0,
  splitClose: 0,
  managerPercent: 0,
  surveyorPercent: 0,
  brigadierPercent: 0,
  minPrepaidPercent: 0,
}) as Array<keyof SalaryCategoryRatesValues>;

/**
 * Логика вкладки «Настройки» (суперадмин): общие параметры по периодам, назначения,
 * направления со ставками по периодам, правила ставок по офисам.
 */
export function useSalarySettings(
  settings: SalarySettings | null,
  reloadSettings: () => Promise<void>
) {
  const todayIso = useMemo(() => getMoscowTodayIso(), []);
  const [feedback, setFeedback] = useState<Feedback>({ error: null, notice: null });

  const showError = useCallback(
    (message: string) => setFeedback({ error: message, notice: null }),
    []
  );
  const showNotice = useCallback((message: string) => {
    setFeedback({ error: null, notice: message });
    window.setTimeout(
      () =>
        setFeedback((current) =>
          current.notice === message ? { ...current, notice: null } : current
        ),
      4000
    );
  }, []);

  /** Выполнить запрос, показать результат и перезагрузить настройки. */
  const run = useCallback(
    async (action: () => Promise<unknown>, successMessage?: string) => {
      try {
        await action();
        if (successMessage) showNotice(successMessage);
        await reloadSettings();
        return true;
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Не удалось сохранить');
        return false;
      }
    },
    [reloadSettings, showError, showNotice]
  );

  // ===== Общие параметры: непрерывная шкала периодов =====

  const paramsPeriods = useMemo(() => settings?.global.paramsPeriods ?? [], [settings]);
  const currentParams = currentPeriod(paramsPeriods, todayIso);

  /** Форма показывает значения периода, действующего на сегодня. */
  const [globalForm, setGlobalForm] = useState<GlobalParamsFormState | null>(null);
  const [savedForm, setSavedForm] = useState<GlobalParamsFormState | null>(null);
  const [globalSaving, setGlobalSaving] = useState(false);
  const [applyParamsOpen, setApplyParamsOpen] = useState(false);
  const [editingParamsPeriod, setEditingParamsPeriod] = useState<SalaryGlobalParamsPeriod | null>(
    null
  );
  const [pendingDeleteParams, setPendingDeleteParams] = useState<SalaryGlobalParamsPeriod | null>(
    null
  );

  useEffect(() => {
    const next = currentParams ? globalParamsFormFromValues(currentParams) : null;
    setGlobalForm(next);
    setSavedForm(next);
    setApplyParamsOpen(false);
    setEditingParamsPeriod(null);
    setPendingDeleteParams(null);
  }, [settings, currentParams]);

  const isGlobalDirty =
    savedForm !== null &&
    globalForm !== null &&
    JSON.stringify(globalForm) !== JSON.stringify(savedForm);

  /** Значения из формы для нового периода «с даты» (или ошибка заполнения). */
  const globalDraft = useMemo(() => {
    if (!globalForm) return { values: null, error: 'Параметры не загружены' };
    const values = globalParamsValuesFromForm(globalForm);
    return values
      ? { values, error: null }
      : {
          values: null,
          error: 'Все числовые поля параметров должны быть неотрицательными числами',
        };
  }, [globalForm]);

  const saveParamsPeriods = useCallback(
    async (next: SalaryGlobalParamsPeriodInput[]) => {
      setGlobalSaving(true);
      const ok = await run(() => saveSalaryGlobalParams(next), 'Параметры расчёта сохранены');
      setGlobalSaving(false);
      return ok;
    },
    [run]
  );

  const requestDeleteParamsPeriod = useCallback(
    (period: SalaryGlobalParamsPeriod) => {
      const next = removeContinuousPeriod(paramsPeriods, period.id);
      if (
        periodsAffectPast(paramsPeriods, next, todayIso, pickGlobalParamValues, {
          includeToday: false,
        })
      ) {
        setPendingDeleteParams(period);
        return;
      }
      void saveParamsPeriods(next);
    },
    [paramsPeriods, todayIso, saveParamsPeriods]
  );

  const confirmDeleteParams = useCallback(() => {
    const target = pendingDeleteParams;
    setPendingDeleteParams(null);
    if (target) void saveParamsPeriods(removeContinuousPeriod(paramsPeriods, target.id));
  }, [pendingDeleteParams, paramsPeriods, saveParamsPeriods]);

  // ===== Назначения (не датированы): бригадир, ведущий специалист по «Материалам»
  // и ведущие специалисты направлений =====

  const [brigadierSaving, setBrigadierSaving] = useState(false);
  const brigadierUserId = settings?.global.brigadierUserId ?? '';

  const changeBrigadier = useCallback(
    async (userId: string) => {
      setBrigadierSaving(true);
      await run(() => saveSalaryBrigadier(userId || null), 'Бригадир назначен');
      setBrigadierSaving(false);
    },
    [run]
  );

  const [materialsLeadSaving, setMaterialsLeadSaving] = useState(false);
  const materialsLeadSpecialistUserId = settings?.global.materialsLeadSpecialistUserId ?? '';

  const changeMaterialsLeadSpecialist = useCallback(
    async (userId: string) => {
      setMaterialsLeadSaving(true);
      await run(
        () => saveSalaryMaterialsLeadSpecialist(userId || null),
        'Ведущий специалист по «Материалам» назначен'
      );
      setMaterialsLeadSaving(false);
    },
    [run]
  );

  const [leadSavingId, setLeadSavingId] = useState<string | null>(null);
  const changeLeadSpecialist = useCallback(
    async (categoryId: string, userId: string) => {
      setLeadSavingId(categoryId);
      await run(() => updateSalaryCategory(categoryId, { leadSpecialistUserId: userId || null }));
      setLeadSavingId(null);
    },
    [run]
  );

  // ===== Направления: справочники через модалку, ставки «с даты» =====

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  /** null — создание нового направления. */
  const [editingCategory, setEditingCategory] = useState<SalaryCategory | null>(null);
  const [categorySaving, setCategorySaving] = useState(false);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<SalaryCategory | null>(null);
  const [deletingCategory, setDeletingCategory] = useState(false);
  /** Ставки, ожидающие выбора даты применения (правка существующего направления). */
  const [pendingRates, setPendingRates] = useState<{
    category: SalaryCategory;
    rates: SalaryCategoryRatesValues;
  } | null>(null);
  const [ratesSaving, setRatesSaving] = useState(false);
  const [pendingDeleteRates, setPendingDeleteRates] = useState<{
    category: SalaryCategory;
    period: SalaryCategoryRatesPeriod;
  } | null>(null);

  const openCreateCategoryModal = useCallback(() => {
    setEditingCategory(null);
    setCategoryModalOpen(true);
  }, []);

  const openEditCategoryModal = useCallback((category: SalaryCategory) => {
    setEditingCategory(category);
    setCategoryModalOpen(true);
  }, []);

  const closeCategoryModal = useCallback(() => {
    setCategoryModalOpen(false);
    setEditingCategory(null);
  }, []);

  const saveCategoryRates = useCallback(
    async (categoryId: string, next: SalaryCategoryRatesPeriodInput[]) => {
      setRatesSaving(true);
      const ok = await run(
        () => saveSalaryCategoryRates(categoryId, next),
        'Ставки направления сохранены'
      );
      setRatesSaving(false);
      return ok;
    },
    [run]
  );

  const handleSubmitCategory = useCallback(
    async (input: SalaryCategoryInput) => {
      if (!editingCategory && !input.code?.trim()) {
        showError('Укажите код нового направления');
        return;
      }
      setCategorySaving(true);
      try {
        if (editingCategory) {
          await run(() =>
            updateSalaryCategory(editingCategory.id, {
              name: input.name,
              isActive: input.isActive,
              sortOrder: input.sortOrder,
            })
          );
          const ratesChanged = RATE_KEYS.some((key) => input.rates[key] !== editingCategory[key]);
          if (ratesChanged) {
            // Ставки применяются с даты — дата выбирается в отдельной модалке
            setPendingRates({ category: editingCategory, rates: input.rates });
            return;
          }
          showNotice('Направление сохранено');
          closeCategoryModal();
          return;
        }
        const ok = await run(
          () =>
            createSalaryCategory({
              code: (input.code ?? '').trim().toUpperCase(),
              name: input.name,
              isActive: input.isActive,
              sortOrder: input.sortOrder,
              ...input.rates,
            }),
          'Направление добавлено'
        );
        if (ok) closeCategoryModal();
      } finally {
        setCategorySaving(false);
      }
    },
    [editingCategory, closeCategoryModal, run, showNotice, showError]
  );

  const handleDeleteCategory = useCallback(async () => {
    if (!deleteCategoryTarget) return;
    setDeletingCategory(true);
    const ok = await run(
      () => deleteSalaryCategory(deleteCategoryTarget.id),
      'Направление удалено'
    );
    setDeletingCategory(false);
    if (ok) setDeleteCategoryTarget(null);
  }, [deleteCategoryTarget, run]);

  // ===== Правила ставок по офисам: переопределение на период =====

  /** Направление, для которого открыта модалка добавления правила. */
  const [ruleCategory, setRuleCategory] = useState<SalaryCategory | null>(null);
  const [rulesSaving, setRulesSaving] = useState(false);
  const [deleteRuleTarget, setDeleteRuleTarget] = useState<{
    category: SalaryCategory;
    ruleId: string;
  } | null>(null);
  const [deletingRule, setDeletingRule] = useState(false);

  const openRuleModal = useCallback((category: SalaryCategory) => {
    setRuleCategory(category);
  }, []);

  const closeRuleModal = useCallback(() => setRuleCategory(null), []);

  const handleSubmitRule = useCallback(
    async (input: SalaryRateRuleInput) => {
      if (!ruleCategory) return;
      setRulesSaving(true);
      const ok = await run(
        () =>
          upsertSalaryRateRule(ruleCategory.id, {
            officeId: input.officeId,
            role: input.role,
            percent: input.percent,
            dateFrom: input.dateFrom || null,
            dateTo: input.dateTo || null,
          }),
        'Правило ставок сохранено'
      );
      setRulesSaving(false);
      if (ok) closeRuleModal();
    },
    [ruleCategory, closeRuleModal, run]
  );

  const handleDeleteRule = useCallback(async () => {
    if (!deleteRuleTarget) return;
    setDeletingRule(true);
    const ok = await run(
      () => deleteSalaryRateRule(deleteRuleTarget.category.id, deleteRuleTarget.ruleId),
      'Правило удалено'
    );
    setDeletingRule(false);
    if (ok) setDeleteRuleTarget(null);
  }, [deleteRuleTarget, run]);

  return {
    todayIso,
    error: feedback.error,
    setError: (value: string | null) => setFeedback((current) => ({ ...current, error: value })),
    notice: feedback.notice,
    showNotice,
    showError,
    run,
    // общие параметры
    paramsPeriods,
    globalForm,
    setGlobalForm,
    globalSaving,
    isGlobalDirty,
    globalDraft,
    applyParamsOpen,
    openApplyParams: () => setApplyParamsOpen(true),
    closeApplyParams: () => setApplyParamsOpen(false),
    applyParams: (next: SalaryGlobalParamsPeriodInput[]) => saveParamsPeriods(next),
    editingParamsPeriod,
    editParamsPeriod: (period: SalaryGlobalParamsPeriod) => setEditingParamsPeriod(period),
    closeParamsPeriodModal: () => setEditingParamsPeriod(null),
    saveParamsPeriod: (next: SalaryGlobalParamsPeriodInput[]) => saveParamsPeriods(next),
    pendingDeleteParams,
    requestDeleteParamsPeriod,
    cancelDeleteParams: () => setPendingDeleteParams(null),
    confirmDeleteParams,
    // назначения
    brigadierUserId,
    brigadierSaving,
    changeBrigadier,
    materialsLeadSpecialistUserId,
    materialsLeadSaving,
    changeMaterialsLeadSpecialist,
    leadSavingId,
    changeLeadSpecialist,
    // направления
    categoryModalOpen,
    editingCategory,
    categorySaving,
    openCreateCategoryModal,
    openEditCategoryModal,
    closeCategoryModal,
    handleSubmitCategory,
    deleteCategoryTarget,
    setDeleteCategoryTarget,
    deletingCategory,
    handleDeleteCategory,
    pendingRates,
    closeApplyRates: () => setPendingRates(null),
    applyCategoryRates: async (next: SalaryCategoryRatesPeriodInput[]) => {
      if (!pendingRates) return;
      const ok = await saveCategoryRates(pendingRates.category.id, next);
      if (ok) {
        setPendingRates(null);
        closeCategoryModal();
      }
    },
    ratesSaving,
    /** Сохранить полный список периодов ставок направления. */
    saveRatesPeriod: (categoryId: string, next: SalaryCategoryRatesPeriodInput[]) =>
      saveCategoryRates(categoryId, next),
    requestDeleteRatesPeriod: (category: SalaryCategory, period: SalaryCategoryRatesPeriod) => {
      const next = removeContinuousPeriod(category.ratePeriods, period.id);
      if (
        periodsAffectPast(category.ratePeriods, next, todayIso, pickCategoryRateValues, {
          includeToday: false,
        })
      ) {
        setPendingDeleteRates({ category, period });
        return;
      }
      void saveCategoryRates(category.id, next);
    },
    pendingDeleteRates,
    cancelDeleteRates: () => setPendingDeleteRates(null),
    confirmDeleteRates: () => {
      const target = pendingDeleteRates;
      setPendingDeleteRates(null);
      if (target) {
        void saveCategoryRates(
          target.category.id,
          removeContinuousPeriod(target.category.ratePeriods, target.period.id)
        );
      }
    },
    // правила ставок
    ruleCategory,
    openRuleModal,
    closeRuleModal,
    rulesSaving,
    handleSubmitRule,
    deleteRuleTarget,
    setDeleteRuleTarget,
    deletingRule,
    handleDeleteRule,
  };
}

export type SalarySettingsModel = ReturnType<typeof useSalarySettings>;
