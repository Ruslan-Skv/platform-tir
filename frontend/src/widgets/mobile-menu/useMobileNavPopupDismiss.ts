'use client';

import type React from 'react';
import { useEffect } from 'react';

import { usePathname } from 'next/navigation';

/**
 * Закрывает открытое окошко мобильного меню («Прочее»): по Escape, по клику или касанию
 * вне кнопки и окошка и при смене страницы. `onClose` должен быть стабильным (useCallback).
 */
export function useMobileNavPopupDismiss(
  open: boolean,
  /** Кнопка, которая открывает окошко. */
  anchorRef: React.RefObject<HTMLElement | null>,
  /** Само окошко. */
  panelRef: React.RefObject<HTMLElement | null>,
  onClose: () => void
): void {
  const pathname = usePathname();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointer = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (anchorRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
    };
  }, [open, anchorRef, panelRef, onClose]);

  // Окошко не должно оставаться открытым после перехода на другую страницу
  useEffect(() => {
    onClose();
  }, [pathname, onClose]);
}
