'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/features/auth';
import {
  type AdminMobileNavItem,
  type AdminMobileNavLayout,
  MOBILE_NAV_MAX_BOTTOM_ITEMS,
  type MobileNavItemRef,
  type MobileNavPlacement,
  type MobileNavVariant,
  getAdminMobileNavLayout,
  saveAdminMobileNavLayout,
} from '@/shared/api/mobile-nav';
import { revalidateNavigationCache } from '@/shared/api/navigation';

import type { PageMessage } from '../navigation-section-page.types';

export interface MobileNavEditForm {
  /** Своя подпись на мобильном; пусто — название пункта меню. */
  label: string;
  /** Ключ иконки; пусто — иконка по умолчанию. */
  icon: string;
}

const EMPTY_EDIT_FORM: MobileNavEditForm = { label: '', icon: '' };

/** Кнопка раскладки → элемент запроса сохранения. */
function toRef(item: AdminMobileNavItem): MobileNavItemRef {
  if (item.kind === 'nav') {
    return {
      kind: 'nav',
      navigationItemId: item.navigationItemId ?? '',
      label: item.customLabel,
      icon: item.icon,
    };
  }
  return { kind: 'system', systemCode: item.systemCode ?? '' };
}

type LayoutLists = Pick<AdminMobileNavLayout, 'bottom' | 'more'>;

/**
 * Раскладка мобильного меню для админки: какие кнопки в нижней панели телефона, какие в «Прочее»,
 * и вариант меню (где открывается «Прочее»). Каждое действие (перенос, порядок, подпись, иконка,
 * вариант) сохраняет раскладку целиком.
 */
export function useMobileNavSection() {
  const { getAuthHeaders } = useAuth();
  const [layout, setLayout] = useState<AdminMobileNavLayout | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<PageMessage | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<MobileNavEditForm>(EMPTY_EDIT_FORM);
  const savingRef = useRef(false);

  const showMessage = useCallback((type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 4000);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setLayout(await getAdminMobileNavLayout(getAuthHeaders()));
    } catch (e) {
      console.error(e);
      setLayout(null);
      showMessage('error', 'Не удалось загрузить мобильное меню. Проверьте доступность бэкенда.');
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders, showMessage]);

  useEffect(() => {
    load();
  }, [load]);

  /** Сохраняет оба списка целиком (и вариант, если он меняется); true — сервер принял раскладку. */
  const persist = useCallback(
    async (next: LayoutLists, variant?: MobileNavVariant): Promise<boolean> => {
      if (savingRef.current) return false;
      savingRef.current = true;
      setSaving(true);
      try {
        const saved = await saveAdminMobileNavLayout(
          {
            bottom: next.bottom.map(toRef),
            more: next.more.map(toRef),
            ...(variant !== undefined && { variant }),
          },
          getAuthHeaders()
        );
        void revalidateNavigationCache();
        setLayout(saved);
        return true;
      } catch (e) {
        console.error(e);
        showMessage('error', e instanceof Error && e.message ? e.message : 'Ошибка сохранения');
        return false;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [getAuthHeaders, showMessage]
  );

  /** Переносит кнопку в другой список (в его конец). */
  const moveTo = useCallback(
    (key: string, placement: MobileNavPlacement) => {
      if (!layout) return;
      const item = [...layout.bottom, ...layout.more].find((i) => i.key === key);
      if (!item) return;
      const withoutItem = (items: AdminMobileNavItem[]) => items.filter((i) => i.key !== key);
      const next: LayoutLists =
        placement === 'bottom'
          ? { bottom: [...layout.bottom, item], more: withoutItem(layout.more) }
          : { bottom: withoutItem(layout.bottom), more: [...layout.more, item] };
      if (next.bottom.length > layout.maxBottomItems) {
        showMessage(
          'error',
          `В нижнем меню не больше ${layout.maxBottomItems} кнопок. Освободите место: перенесите одну из кнопок в «Прочее».`
        );
        return;
      }
      void persist(next);
    },
    [layout, persist, showMessage]
  );

  /** Можно ли вернуться к «Прочее» в панели: в ней должно быть не больше 5 кнопок. */
  const canUseBottomMore =
    (layout?.bottom.length ?? 0) <= MOBILE_NAV_MAX_BOTTOM_ITEMS['bottom-more'];

  /** Переключает вариант меню — где открывается «Прочее». */
  const setVariant = useCallback(
    (variant: MobileNavVariant) => {
      if (!layout || variant === layout.variant) return;
      if (variant === 'bottom-more' && !canUseBottomMore) {
        showMessage(
          'error',
          `С кнопкой «Прочее» в нижней панели не больше ${MOBILE_NAV_MAX_BOTTOM_ITEMS['bottom-more']} кнопок. Сначала перенесите одну из кнопок в «Прочее».`
        );
        return;
      }
      void persist({ bottom: layout.bottom, more: layout.more }, variant);
    },
    [layout, canUseBottomMore, persist, showMessage]
  );

  /** Меняет кнопку местами с соседней внутри списка. */
  const reorder = useCallback(
    (placement: MobileNavPlacement, index: number, direction: 'up' | 'down') => {
      if (!layout) return;
      const target = index + (direction === 'up' ? -1 : 1);
      if (target < 0 || target >= layout[placement].length) return;
      const list = [...layout[placement]];
      [list[index], list[target]] = [list[target], list[index]];
      void persist({ bottom: layout.bottom, more: layout.more, [placement]: list });
    },
    [layout, persist]
  );

  const startEdit = useCallback((item: AdminMobileNavItem) => {
    setEditingKey(item.key);
    setEditForm({ label: item.customLabel ?? '', icon: item.icon ?? '' });
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingKey(null);
    setEditForm(EMPTY_EDIT_FORM);
  }, []);

  /** Сохраняет свою подпись и иконку кнопки-ссылки. */
  const saveEdit = useCallback(async () => {
    if (!layout || !editingKey) return;
    const update = (items: AdminMobileNavItem[]) =>
      items.map((item) =>
        item.key === editingKey && item.kind === 'nav'
          ? {
              ...item,
              customLabel: editForm.label.trim() || null,
              label: editForm.label.trim() || item.name,
              icon: editForm.icon || null,
            }
          : item
      );
    const ok = await persist({ bottom: update(layout.bottom), more: update(layout.more) });
    if (ok) cancelEdit();
  }, [layout, editingKey, editForm, persist, cancelEdit]);

  return {
    layout,
    loading,
    saving,
    message,
    editingKey,
    editForm,
    setEditForm,
    canUseBottomMore,
    retry: load,
    setVariant,
    moveTo,
    reorder,
    startEdit,
    saveEdit,
    cancelEdit,
  };
}

export type MobileNavSectionModel = ReturnType<typeof useMobileNavSection>;
