'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  type AdminAuthSecurityState,
  type TwoFactorUserState,
  getAdminAuthSecurity,
  resetUserTwoFactor,
  updateAdminAuthSettings,
} from '@/shared/api/admin-auth-settings';

type Toast = { message: string; type: 'success' | 'error' } | null;

/** Обязательность 2FA по ролям и состояние 2FA сотрудников; сброс 2FA сотрудника. */
export function useTwoFactorSection() {
  const [state, setState] = useState<AdminAuthSecurityState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draftRoles, setDraftRoles] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [resetTarget, setResetTarget] = useState<TwoFactorUserState | null>(null);
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState<Toast>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const fresh = await getAdminAuthSecurity();
      setState(fresh);
      setDraftRoles(fresh.twoFactorRequiredRoles);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleRole = (role: string) => {
    setDraftRoles((current) =>
      current.includes(role) ? current.filter((item) => item !== role) : [...current, role]
    );
  };

  const dirty = state !== null && draftRoles.join('|') !== state.twoFactorRequiredRoles.join('|');

  const save = async () => {
    setSaving(true);
    try {
      await updateAdminAuthSettings({ twoFactorRequiredRoles: draftRoles });
      await load();
      showToast('Обязательность 2FA сохранена', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmReset = async () => {
    if (!resetTarget) return;
    setResetting(true);
    try {
      await resetUserTwoFactor(resetTarget.userId);
      showToast(`2FA сброшена для ${resetTarget.email}. Сессии сотрудника отозваны.`, 'success');
      setResetTarget(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Не удалось сбросить 2FA', 'error');
    } finally {
      setResetting(false);
    }
  };

  return {
    state,
    loading,
    error,
    draftRoles,
    dirty,
    saving,
    toast,
    resetTarget,
    resetting,
    toggleRole,
    save,
    requestReset: setResetTarget,
    cancelReset: () => setResetTarget(null),
    confirmReset,
    dismissToast: () => setToast(null),
  };
}
