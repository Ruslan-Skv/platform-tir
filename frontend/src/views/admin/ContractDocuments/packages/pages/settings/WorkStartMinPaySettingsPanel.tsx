'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAdminResourcePermission } from '@/features/admin/contexts/AdminAccessibleResourcesContext';
import {
  type ContractCalcSettingsHistoryItem,
  deleteContractDocumentCalcSettingsPeriod,
  getContractDocumentRepairSettings,
} from '@/shared/api/admin-contract-document-packages';
import { AdminSaveNotice } from '@/shared/ui/admin/AdminSaveNotice';
import { PACKAGE_WORK_START_MIN_CONTRACT_PAY_PCT } from '@/views/admin/ContractDocuments/packages/platform/hub/pipeline/packagePipeline';
import {
  getWorkStartMinPayPctSync,
  saveWorkStartMinPayPct,
  useWorkStartMinPayPct,
} from '@/views/admin/ContractDocuments/packages/platform/settings/workStartMinPayPctStore';

import panelStyles from './SettingsPanels.module.css';
import { ApplyFromControl } from './calcHistory/ApplyFromControl';
import { CalcSettingsHistoryList } from './calcHistory/CalcSettingsHistoryList';
import { type ApplyFromMode, resolveApplyFromDate } from './calcHistory/applyFromDate';
import { calcSettingsHistoryRows } from './calcHistory/calcSettingsHistory';

function parsePct(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number.parseInt(t, 10);
  if (!Number.isFinite(n) || n < 1 || n > 100) return null;
  return n;
}

/**
 * Настройка порога оплаты для Акта начала работ по «Ремонту»
 * (активность кнопки «Зафиксировать „В работе“» и статус «В работе»).
 * Порог действует с момента: у подписанных договоров он не меняется.
 */
export function WorkStartMinPaySettingsPanel() {
  const currentPct = useWorkStartMinPayPct();
  // Право менять настройки расчётов договоров — то же, что у вкладки «Наценки».
  const { canEdit } = useAdminResourcePermission('admin.contract-documents.markups');
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<ContractCalcSettingsHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successVisible, setSuccessVisible] = useState(false);
  const [applyMode, setApplyMode] = useState<ApplyFromMode>('now');
  const [applyFromDateInput, setApplyFromDateInput] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const settings = await getContractDocumentRepairSettings();
      const pct =
        typeof settings.workStartMinPayPercent === 'number'
          ? settings.workStartMinPayPercent
          : PACKAGE_WORK_START_MIN_CONTRACT_PAY_PCT;
      setInput(String(pct));
      setHistory(settings.history ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить настройку');
      setInput(String(getWorkStartMinPayPctSync()));
    } finally {
      setLoading(false);
    }
  }, []);

  // Загружаем один раз при монтировании вкладки.
  useEffect(() => {
    void load();
  }, [load]);

  const parsed = parsePct(input);
  const dirty = parsed !== null && parsed !== currentPct;

  const handleSave = async () => {
    if (parsed === null) {
      setError('Укажите целое число от 1 до 100.');
      return;
    }
    const applyFrom = resolveApplyFromDate(applyMode, applyFromDateInput);
    if (!applyFrom.ok) {
      setError(applyFrom.error);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveWorkStartMinPayPct(parsed, { applyFromDate: applyFrom.applyFromDate });
      await load();
      // Каждое следующее сохранение — снова явный выбор момента.
      setApplyMode('now');
      setApplyFromDateInput('');
      setSuccessVisible(true);
      window.setTimeout(() => setSuccessVisible(false), 2800);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить настройку');
    } finally {
      setSaving(false);
    }
  };

  /** Отменяет ещё не начавшийся период: подписанные договоры при этом не меняются. */
  const handleDeletePeriod = async (periodId: string) => {
    setDeletingId(periodId);
    setError(null);
    try {
      await deleteContractDocumentCalcSettingsPeriod(periodId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось отменить запланированные изменения');
    } finally {
      setDeletingId(null);
    }
  };

  const historyRows = calcSettingsHistoryRows(
    history,
    (item) => `${item.repairWorkStartMinPayPercent} %`
  );
  // Сохранение «с момента сохранения» заменяет всё запланированное.
  const replacesScheduled = applyMode === 'now' && history.some((item) => item.status === 'FUTURE');

  return (
    <div className={panelStyles.panelRoot}>
      <div className={panelStyles.panelHead}>
        <div className={panelStyles.panelHeadMain}>
          <span className={panelStyles.panelCount}>
            Сейчас: {currentPct}% (по умолчанию {PACKAGE_WORK_START_MIN_CONTRACT_PAY_PCT}%)
          </span>
          <AdminSaveNotice visible={successVisible}>Порог сохранён</AdminSaveNotice>
        </div>
      </div>

      {error ? <p className={panelStyles.panelError}>{error}</p> : null}

      <div className={panelStyles.panelFieldGrid}>
        <label htmlFor="contract_work_start_min_pay_pct">
          Минимальная оплата для Акта начала работ, %
        </label>
        <input
          id="contract_work_start_min_pay_pct"
          className={panelStyles.panelInput}
          type="number"
          min={1}
          max={100}
          step={1}
          inputMode="numeric"
          value={input}
          disabled={loading || saving}
          autoComplete="off"
          onChange={(e) => {
            setError(null);
            setInput(e.target.value);
          }}
        />
      </div>

      <p className={panelStyles.panelHint}>
        По договорам «Ремонта»: кнопка «Зафиксировать „В работе“» (прикрепление подписанного Акта
        начала работ) и статус «В работе» доступны, когда оплата по журналу достигает этого порога
        от суммы договора. На продуктовые направления (окна, двери, жалюзи, потолки) настройка не
        влияет — у них предоплата фиксирована на {PACKAGE_WORK_START_MIN_CONTRACT_PAY_PCT}%. Порог
        берётся на момент подписания договора: смена настройки не меняет статусы заключённых
        договоров.
      </p>

      {canEdit ? (
        <ApplyFromControl
          name="work_start_apply_from"
          mode={applyMode}
          dateInput={applyFromDateInput}
          disabled={saving || loading}
          notice={
            replacesScheduled ? (
              <p className={panelStyles.applyFromNotice}>
                Сохранение с момента сохранения заменит запланированное изменение (в истории
                отмечено «будущий»).
              </p>
            ) : null
          }
          onModeChange={setApplyMode}
          onDateChange={setApplyFromDateInput}
        />
      ) : null}

      <div className={panelStyles.panelActions}>
        <button
          data-admin-mutation
          type="button"
          className={panelStyles.panelPrimaryBtn}
          disabled={saving || loading || !dirty}
          onClick={() => void handleSave()}
        >
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
      </div>

      <CalcSettingsHistoryList
        groups={[{ title: 'Минимальная оплата', rows: historyRows }]}
        canDelete={canEdit}
        deletingId={deletingId}
        onDelete={(periodId) => void handleDeletePeriod(periodId)}
      />
    </div>
  );
}
