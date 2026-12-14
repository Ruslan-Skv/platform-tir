/**
 * Многострочное поле публичной формы само растёт вместе с текстом (в FormField его
 * высота зафиксирована в одну строку, а прокрутка скрыта).
 */

/** Подогнать высоту под текст; не ниже высоты, что задаёт атрибут rows */
export function fitTextareaHeight(element: HTMLTextAreaElement) {
  element.style.height = '';
  element.style.height = `${element.scrollHeight}px`;
}

/** В ref поля: текст, восстановленный из черновика, сразу виден во всю высоту */
export function autoGrowTextareaRef(element: HTMLTextAreaElement | null) {
  if (element) fitTextareaHeight(element);
}
