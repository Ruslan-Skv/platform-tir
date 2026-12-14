import { useSyncExternalStore } from 'react';

/** Совпадает с `@media (width <= 767px)` — мобильной вёрсткой модалок (Modal.module.css). */
const PHONE_LAYOUT_MQ = '(max-width: 767px)';

function subscribe(onStoreChange: () => void) {
  const mq = window.matchMedia(PHONE_LAYOUT_MQ);
  mq.addEventListener('change', onStoreChange);
  return () => mq.removeEventListener('change', onStoreChange);
}

function getSnapshot() {
  return window.matchMedia(PHONE_LAYOUT_MQ).matches;
}

/** SSR и первый кадр: считаем десктоп, затем подстраиваемся под ширину окна. */
function getServerSnapshot() {
  return false;
}

/**
 * Телефон (≤767px): модалки форм показывают сокращённый набор полей.
 */
export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
