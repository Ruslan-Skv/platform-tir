'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

interface UseLeaveGuardParams {
  /** Пока шаблон загружается — перехватывать нечего */
  enabled: boolean;
  isDirty: boolean;
  saving: boolean;
  /** Сохраняет шаблон и сообщает, удалось ли */
  save: () => Promise<boolean>;
}

/**
 * Не даёт молча уйти со страницы с несохранёнными правками: при переходе по ссылке
 * внутри админки спрашивает (сохранить / уйти / остаться), при закрытии вкладки — браузер.
 */
export function useLeaveGuard({ enabled, isDirty, saving, save }: UseLeaveGuardParams) {
  const router = useRouter();
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const pendingHrefRef = useRef<string | null>(null);
  const bypassRef = useRef(false);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const navigateTo = useCallback(
    (href: string) => {
      bypassRef.current = true;
      setLeaveConfirmOpen(false);
      pendingHrefRef.current = null;
      router.push(href);
      window.setTimeout(() => {
        bypassRef.current = false;
      }, 0);
    },
    [router]
  );

  const requestLeave = useCallback(
    (href: string) => {
      if (!enabled || bypassRef.current || !isDirtyRef.current) {
        navigateTo(href);
        return;
      }
      pendingHrefRef.current = href;
      setLeaveConfirmOpen(true);
    },
    [enabled, navigateTo]
  );

  const cancelLeave = useCallback(() => {
    if (leaveSaving) return;
    pendingHrefRef.current = null;
    setLeaveConfirmOpen(false);
  }, [leaveSaving]);

  const confirmLeaveWithoutSave = useCallback(() => {
    if (leaveSaving) return;
    const href = pendingHrefRef.current;
    if (!href) {
      setLeaveConfirmOpen(false);
      return;
    }
    navigateTo(href);
  }, [leaveSaving, navigateTo]);

  const confirmLeaveWithSave = useCallback(async () => {
    if (leaveSaving || saving) return;
    const href = pendingHrefRef.current;
    if (!href) {
      setLeaveConfirmOpen(false);
      return;
    }
    setLeaveSaving(true);
    try {
      if (await save()) navigateTo(href);
    } finally {
      setLeaveSaving(false);
    }
  }, [leaveSaving, saving, save, navigateTo]);

  useEffect(() => {
    if (!enabled) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (bypassRef.current || !isDirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [enabled]);

  // ссылки админки (меню, «назад») перехватываем на документе: Next навигирует без beforeunload
  useEffect(() => {
    if (!enabled) return;

    const onDocumentClick = (event: MouseEvent) => {
      if (!isDirtyRef.current || bypassRef.current) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;

      const hrefAttr = anchor.getAttribute('href');
      if (
        !hrefAttr ||
        hrefAttr.startsWith('#') ||
        hrefAttr.toLowerCase().startsWith('javascript:')
      ) {
        return;
      }

      let url: URL;
      try {
        url = new URL(anchor.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;

      const nextPath = `${url.pathname}${url.search}`;
      const currentPath = `${window.location.pathname}${window.location.search}`;
      if (nextPath === currentPath) return;

      event.preventDefault();
      event.stopPropagation();
      requestLeave(`${nextPath}${url.hash}`);
    };

    document.addEventListener('click', onDocumentClick, true);
    return () => document.removeEventListener('click', onDocumentClick, true);
  }, [enabled, requestLeave]);

  return {
    leaveConfirmOpen,
    leaveSaving,
    requestLeave,
    cancelLeave,
    confirmLeaveWithoutSave,
    confirmLeaveWithSave,
  };
}
