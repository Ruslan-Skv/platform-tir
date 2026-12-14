/**
 * Черновик публичной формы: посетитель начал заполнять модалку, закрыл её и вернулся позже —
 * поля уже заполнены. Хранится в sessionStorage вкладки: переживает закрытие модалки,
 * переход по страницам и перезагрузку, а с закрытой вкладкой исчезает вместе с персональными
 * данными. В черновик входят только текстовые поля: согласие на обработку данных посетитель
 * даёт заново при каждой отправке.
 */

const STORAGE_PREFIX = 'form-draft:';

/** Названия полей формы и их значения */
export type FormDraft = Record<string, string>;

function getStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    // Хранилище недоступно (приватный режим, запрет хранения) — форма работает и без черновика
    return null;
  }
}

/** Прочитать черновик; нет его или испорчен — null */
export function loadFormDraft(key: string): FormDraft | null {
  let raw: string | null = null;
  try {
    raw = getStorage()?.getItem(STORAGE_PREFIX + key) ?? null;
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const draft: FormDraft = {};
    for (const [field, value] of Object.entries(parsed)) {
      if (typeof value === 'string') draft[field] = value;
    }
    return draft;
  } catch {
    return null;
  }
}

/** Записать черновик; пустой (все поля пустые) — убрать, чтобы не хранить лишнее */
export function saveFormDraft(key: string, draft: FormDraft): void {
  const storage = getStorage();
  if (!storage) return;

  try {
    if (Object.values(draft).every((value) => value === '')) {
      storage.removeItem(STORAGE_PREFIX + key);
    } else {
      storage.setItem(STORAGE_PREFIX + key, JSON.stringify(draft));
    }
  } catch {
    // Хранилище недоступно или переполнено — без черновика форма тоже работает
  }
}

export function clearFormDraft(key: string): void {
  try {
    getStorage()?.removeItem(STORAGE_PREFIX + key);
  } catch {
    // см. saveFormDraft
  }
}
