/**
 * Запоминает точку под курсором в CSS-переменных элемента (--mx, --my) — по ним рисуется
 * подсветка-«фонарик». Пишутся только переменные, поэтому раскладка не пересчитывается.
 */
export function trackSpotlight(element: HTMLElement, clientX: number, clientY: number) {
  const rect = element.getBoundingClientRect();
  element.style.setProperty('--mx', `${clientX - rect.left}px`);
  element.style.setProperty('--my', `${clientY - rect.top}px`);
}
