import { createHistory } from '@/features/photo-template/editor/history';

import {
  type EditedPhoto,
  commitDraft,
  currentEdit,
  pushEdit,
  redoEdit,
  undoEdit,
  withDraft,
  withEdit,
} from './photo-history';

const equals = (a: number, b: number) => a === b;

const photo = (initial: number): EditedPhoto<number> => ({
  history: createHistory(initial),
  draft: null,
});

/** Записанные шаги истории — до текущего включительно */
const steps = (item: EditedPhoto<number>) => item.history.entries.slice(0, item.history.index + 1);

describe('история правок снимка', () => {
  it('жест меняет только черновик, а по окончании становится одним шагом', () => {
    let item = withDraft(photo(0), (value) => value + 1);
    item = withDraft(item, (value) => value + 1);
    expect(currentEdit(item)).toBe(2);
    expect(steps(item)).toEqual([0]);

    item = commitDraft(item, equals);
    expect(currentEdit(item)).toBe(2);
    expect(item.draft).toBeNull();
    expect(steps(item)).toEqual([0, 2]);
  });

  it('жест, который ничего не изменил, шага не оставляет', () => {
    const item = commitDraft(
      withDraft(photo(0), (value) => value),
      equals
    );
    expect(steps(item)).toEqual([0]);
    expect(item.draft).toBeNull();
  });

  it('после жеста его можно отменить и повторить', () => {
    let item = commitDraft(
      withDraft(photo(0), (value) => value + 5),
      equals
    );
    item = undoEdit(item);
    expect(currentEdit(item)).toBe(0);
    item = redoEdit(item);
    expect(currentEdit(item)).toBe(5);
  });

  it('пока жест идёт, отмена и повтор его не трогают', () => {
    const base = commitDraft(
      withDraft(photo(0), (value) => value + 5),
      equals
    );
    const item = withDraft(base, (value) => value + 1);
    expect(undoEdit(item)).toBe(item);
    expect(redoEdit(item)).toBe(item);
    expect(currentEdit(item)).toBe(6);
  });

  it('готовое действие закрывает незаконченный жест отдельным шагом', () => {
    const item = withEdit(
      withDraft(photo(0), (value) => value + 1),
      (value) => value * 10,
      equals
    );
    expect(steps(item)).toEqual([0, 1, 10]);
    expect(item.draft).toBeNull();
    expect(currentEdit(undoEdit(item))).toBe(1);
  });

  it('действие, которое ничего не меняет, возвращает тот же снимок', () => {
    const item = commitDraft(
      withDraft(photo(3), (value) => value + 1),
      equals
    );
    expect(withEdit(item, (value) => value, equals)).toBe(item);
    expect(pushEdit(item, 4, equals)).toBe(item);
  });

  it('отменять и повторять нечего — тот же снимок', () => {
    const item = photo(0);
    expect(undoEdit(item)).toBe(item);
    expect(redoEdit(item)).toBe(item);
  });

  it('новое действие отбрасывает ветку повтора', () => {
    let item = withEdit(photo(0), (value) => value + 1, equals);
    item = withEdit(item, (value) => value + 1, equals);
    item = undoEdit(item);
    expect(currentEdit(item)).toBe(1);

    item = withEdit(item, (value) => value + 10, equals);
    expect(steps(item)).toEqual([0, 1, 11]);
    expect(redoEdit(item)).toBe(item);
  });

  it('шаг поверх черновика заменяет его', () => {
    const item = pushEdit(
      withDraft(photo(0), (value) => value + 1),
      7,
      equals
    );
    expect(item.draft).toBeNull();
    expect(currentEdit(item)).toBe(7);
  });
});
