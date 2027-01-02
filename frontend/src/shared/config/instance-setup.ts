/**
 * Мастер первого входа: пока профиль компании не заполнен, супер-администратор после входа
 * попадает на эту страницу. Отказ («Заполнить позже») действует до конца сеанса браузера.
 * Страница живёт под /admin/settings/company, поэтому наследует доступ ресурса «Компания и бренд».
 */
export const INSTANCE_SETUP_PATH = '/admin/settings/company/setup';

export const INSTANCE_SETUP_DISMISSED_KEY = 'admin-instance-setup-dismissed';

export function isInstanceSetupPath(pathname: string | null | undefined): boolean {
  return pathname === INSTANCE_SETUP_PATH || (pathname ?? '').startsWith(`${INSTANCE_SETUP_PATH}/`);
}

/** «Заполнить позже»: больше не перенаправлять в мастера до закрытия вкладки. */
export function dismissInstanceSetupForSession(): void {
  try {
    sessionStorage.setItem(INSTANCE_SETUP_DISMISSED_KEY, '1');
  } catch {
    /* приватный режим или переполнение — перенаправление просто повторится */
  }
}

export function isInstanceSetupDismissed(): boolean {
  try {
    return sessionStorage.getItem(INSTANCE_SETUP_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}
