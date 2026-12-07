import {
  type HistoryState,
  pushHistory,
  redoHistory,
  undoHistory,
} from '@/features/photo-template/editor/history';

/**
 * Снимок с правками: история готовых шагов и черновик — правка во время жеста
 * (ползунок, перетаскивание рамки, мазок кисти). В историю черновик попадает, когда жест закончен.
 */
export interface EditedPhoto<T> {
  history: HistoryState<T>;
  draft: T | null;
}

/** Правки, которые видны прямо сейчас: черновик, пока жест идёт, иначе последний шаг истории. */
export function currentEdit<T>(photo: EditedPhoto<T>): T {
  return photo.draft ?? photo.history.entries[photo.history.index];
}

/** Правка во время жеста: меняет только черновик. */
export function withDraft<T, P extends EditedPhoto<T>>(photo: P, change: (edit: T) => T): P {
  return { ...photo, draft: change(currentEdit(photo)) };
}

/** Готовое действие — шаг в историю; ничего не меняющее не записывается. */
export function pushEdit<T, P extends EditedPhoto<T>>(
  photo: P,
  next: T,
  equals: (a: T, b: T) => boolean
): P {
  const history = pushHistory(photo.history, next, equals);
  return history === photo.history && photo.draft === null
    ? photo
    : { ...photo, history, draft: null };
}

/**
 * Действие поверх законченных шагов: незаконченный жест сначала закрывается своим шагом,
 * чтобы действие отменялось отдельно от жеста.
 */
export function withEdit<T, P extends EditedPhoto<T>>(
  photo: P,
  change: (edit: T) => T,
  equals: (a: T, b: T) => boolean
): P {
  const base = commitDraft(photo, equals);
  const next = change(currentEdit(base));
  const history = pushHistory(base.history, next, equals);
  return history === base.history ? base : { ...base, history };
}

/** Жест закончен: черновик становится шагом истории — или просто убирается, если жест ничего не менял. */
export function commitDraft<T, P extends EditedPhoto<T>>(
  photo: P,
  equals: (a: T, b: T) => boolean
): P {
  if (photo.draft === null) return photo;
  const history = pushHistory(photo.history, photo.draft, equals);
  return { ...photo, history, draft: null };
}

/** Отмена; пока жест идёт — не действует: жест отменяют, когда закончат. */
export function undoEdit<T, P extends EditedPhoto<T>>(photo: P): P {
  if (photo.draft !== null) return photo;
  const history = undoHistory(photo.history);
  return history === photo.history ? photo : { ...photo, history };
}

/** Повтор; пока жест идёт — не действует. */
export function redoEdit<T, P extends EditedPhoto<T>>(photo: P): P {
  if (photo.draft !== null) return photo;
  const history = redoHistory(photo.history);
  return history === photo.history ? photo : { ...photo, history };
}
