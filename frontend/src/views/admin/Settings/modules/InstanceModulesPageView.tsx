'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import { useAdminAccessibleResources } from '@/features/admin/contexts/AdminAccessibleResourcesContext';
import { useAdminSectionPermission } from '@/features/admin/hooks/useAdminSectionPermission';
import { getAdminInstanceModules, updateInstanceModule } from '@/shared/api/instance-modules';
import { revalidateSitePublicModules } from '@/shared/api/site-public';
import {
  useInstanceModules,
  useSitePublicConfig,
} from '@/shared/lib/contexts/SitePublicConfigContext';
import type { InstanceModuleItem } from '@/shared/types/instance-modules';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';
import { useAdminSaveFeedback } from '@/shared/ui/admin/useAdminSaveFeedback';
import { SettingsSubPageView } from '@/views/admin/Settings/shared/SettingsSubPageView';

import styles from './InstanceModulesPage.module.css';

const MODULES_LABELS = {
  title: 'Модули экземпляра',
  subtitle:
    'Выключите то, чем компания не занимается: раздел пропадёт из сайдбара у всех сотрудников, а его страницы на сайте будут отдавать 404. Данные не удаляются — модуль можно включить обратно в любой момент.',
  groups: {
    direction: 'Направления бизнеса',
    tool: 'Инструменты админки',
  },
  loading: 'Загрузка...',
  loadError: 'Не удалось загрузить модули',
  saveError: 'Ошибка сохранения',
  switchLabel: (label: string, enabled: boolean) =>
    `${enabled ? 'Выключить' : 'Включить'} «${label}»`,
  stateOn: 'включён',
  stateOff: 'выключен',
} as const;

export function InstanceModulesPageView() {
  const { setModules } = useSitePublicConfig();
  const modules = useInstanceModules();
  const modulesRef = useRef(modules);
  modulesRef.current = modules;
  const { refresh } = useAdminAccessibleResources();
  const { canEdit } = useAdminSectionPermission();
  const { saveNoticeVisible, errorMessage, showSaveSuccess, showSaveError, resetSaveFeedback } =
    useAdminSaveFeedback();
  const [items, setItems] = useState<InstanceModuleItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingCode, setPendingCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await getAdminInstanceModules());
    } catch (err) {
      console.error(err);
      setItems(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (item: InstanceModuleItem) => {
    const enabled = !item.enabled;
    resetSaveFeedback();
    // Оптимистично: переключатель реагирует сразу, при ошибке возвращается
    setItems((prev) =>
      prev ? prev.map((i) => (i.code === item.code ? { ...i, enabled } : i)) : prev
    );
    setPendingCode(item.code);
    try {
      const { effective } = await updateInstanceModule({ code: item.code, enabled });
      setModules(effective);
      // Сайдбар строится по списку ресурсов — перечитываем его без выключенного раздела
      void refresh();
      // Страницы раздела: 404 или обратно — сразу, а не через 5 минут кэша
      const paths = new Set([
        ...modulesRef.current.disabledPublicPaths,
        ...effective.disabledPublicPaths,
      ]);
      revalidateSitePublicModules([...paths]);
      showSaveSuccess();
    } catch (err) {
      setItems((prev) =>
        prev ? prev.map((i) => (i.code === item.code ? { ...i, enabled: item.enabled } : i)) : prev
      );
      showSaveError(err instanceof Error ? err.message : MODULES_LABELS.saveError);
    } finally {
      setPendingCode(null);
    }
  };

  const readonly = !canEdit;

  const renderGroup = (group: InstanceModuleItem['group']) => (
    <section className={styles.section}>
      <h2 className={styles.groupTitle}>{MODULES_LABELS.groups[group]}</h2>
      <ul className={styles.list}>
        {(items ?? [])
          .filter((item) => item.group === group)
          .map((item) => {
            const disabled = readonly || pendingCode !== null;
            return (
              <li
                key={item.code}
                className={styles.item}
                data-testid={`instance-module-${item.code}`}
              >
                <div className={styles.itemText}>
                  <span className={styles.itemLabel}>{item.label}</span>
                  <span className={styles.itemDescription}>{item.description}</span>
                </div>
                <button
                  data-admin-mutation
                  type="button"
                  role="switch"
                  aria-checked={item.enabled}
                  aria-label={MODULES_LABELS.switchLabel(item.label, item.enabled)}
                  disabled={disabled}
                  className={`${styles.switch} ${item.enabled ? styles.switchOn : styles.switchOff}`}
                  onClick={() => void toggle(item)}
                >
                  <span className={styles.switchKnob} />
                  <span className={styles.switchText}>
                    {item.enabled ? MODULES_LABELS.stateOn : MODULES_LABELS.stateOff}
                  </span>
                </button>
              </li>
            );
          })}
      </ul>
    </section>
  );

  if (loading) {
    return (
      <SettingsSubPageView title={MODULES_LABELS.title}>
        <p className={styles.loading}>{MODULES_LABELS.loading}</p>
      </SettingsSubPageView>
    );
  }

  if (!items) {
    return (
      <SettingsSubPageView title={MODULES_LABELS.title}>
        <AdminFormMessage type="error">{MODULES_LABELS.loadError}</AdminFormMessage>
      </SettingsSubPageView>
    );
  }

  return (
    <SettingsSubPageView
      title={MODULES_LABELS.title}
      subtitle={MODULES_LABELS.subtitle}
      saveNoticeVisible={saveNoticeVisible}
    >
      {errorMessage ? <AdminFormMessage type="error">{errorMessage}</AdminFormMessage> : null}
      {renderGroup('direction')}
      {renderGroup('tool')}
    </SettingsSubPageView>
  );
}
