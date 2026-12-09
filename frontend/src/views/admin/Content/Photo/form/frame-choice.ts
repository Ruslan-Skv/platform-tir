import type { AdminPhotoTemplate } from '@/shared/api/admin-photo';

/** Значение поля «Рамка»: рамка не применяется. */
export const NO_FRAME_VALUE = '';
/** Значение поля для фирменного макета, когда в библиотеке нет ни одного шаблона. */
export const PSK_FALLBACK_VALUE = '__psk__';

/** Выбранная рамка помнится во вкладке: следующий объект грузится в ту же рамку. */
const FRAME_STORAGE_KEY = 'photo-project-form.template-id';

type FrameTemplate = Pick<AdminPhotoTemplate, 'id' | 'isEnabled' | 'isDefault'>;

type FrameStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** sessionStorage вкладки; null — когда окна или хранилища нет (сервер, приватный режим). */
export function getFrameStorage(): FrameStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Что выбрано во вкладке раньше: id шаблона, «Без рамки» или null — выбора ещё не было. */
export function readRememberedFrame(storage: FrameStorage | null): string | null {
  try {
    return storage?.getItem(FRAME_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Запоминает выбор во вкладке — вместе с «Без рамки», иначе форма откроется с основным шаблоном. */
export function rememberFrame(storage: FrameStorage | null, id: string): void {
  try {
    storage?.setItem(FRAME_STORAGE_KEY, id);
  } catch {
    // хранилище недоступно (приватный режим) — просто не запомним выбор
  }
}

/** Выбор ещё можно показать в поле: «Без рамки» — всегда, шаблон — пока он включён. */
function isChoiceAvailable(
  choice: string | null,
  enabled: readonly FrameTemplate[],
  libraryEmpty: boolean
): choice is string {
  if (choice === null) return false;
  if (choice === NO_FRAME_VALUE) return true;
  if (choice === PSK_FALLBACK_VALUE) return libraryEmpty;
  return enabled.some((template) => template.id === choice);
}

function enabledOf(templates: readonly FrameTemplate[]): FrameTemplate[] {
  return templates.filter((template) => template.isEnabled);
}

/**
 * Что поставить в поле «Рамка», когда выбор ещё не сделан: прошлый выбор вкладки → основной
 * шаблон → первый из включённых. Пока в библиотеке нет ни одного шаблона — фирменный макет.
 */
export function resolveFrameChoice(
  remembered: string | null,
  templates: readonly FrameTemplate[],
  libraryEmpty: boolean
): string {
  const enabled = enabledOf(templates);
  if (isChoiceAvailable(remembered, enabled, libraryEmpty)) return remembered;
  if (libraryEmpty) return PSK_FALLBACK_VALUE;
  return enabled.find((template) => template.isDefault)?.id ?? enabled[0]?.id ?? NO_FRAME_VALUE;
}

/** Библиотека изменилась при открытой форме: выбор остаётся, пока он доступен. */
export function keepFrameChoice(
  choice: string,
  templates: readonly FrameTemplate[],
  libraryEmpty: boolean
): string {
  return isChoiceAvailable(choice, enabledOf(templates), libraryEmpty)
    ? choice
    : resolveFrameChoice(null, templates, libraryEmpty);
}
