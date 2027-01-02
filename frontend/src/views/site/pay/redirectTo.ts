/** Переход на внешний адрес (страница оплаты провайдера). Вынесено, чтобы подменять в тестах. */
export function redirectTo(url: string): void {
  window.location.assign(url);
}
