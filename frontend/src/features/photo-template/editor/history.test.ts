import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  resetHistory,
  undoHistory,
} from './history';

const same = (a: number, b: number) => a === b;

describe('история правок', () => {
  it('новая запись продолжает ветку, undo возвращает прежнее состояние, redo — отменённое', () => {
    let history = createHistory(0);
    history = pushHistory(history, 1, same);
    history = pushHistory(history, 2, same);

    expect(history.index).toBe(2);
    history = undoHistory(history);
    expect(history.entries[history.index]).toBe(1);
    history = undoHistory(history);
    expect(history.entries[history.index]).toBe(0);
    expect(canUndo(history)).toBe(false);
    history = redoHistory(history);
    expect(history.entries[history.index]).toBe(1);
    expect(canRedo(history)).toBe(true);
  });

  it('границы не двигаются', () => {
    const history = createHistory('a');
    expect(undoHistory(history)).toBe(history);
    expect(redoHistory(history)).toBe(history);
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
  });

  it('правка после отмены отбрасывает ветку redo', () => {
    let history = createHistory(0);
    history = pushHistory(history, 1, same);
    history = pushHistory(history, 2, same);
    history = undoHistory(history);
    history = pushHistory(history, 9, same);

    expect(history.entries).toEqual([0, 1, 9]);
    expect(redoHistory(history)).toBe(history);
  });

  it('одинаковое состояние не записывается', () => {
    const history = createHistory(5);
    expect(pushHistory(history, 5, same)).toBe(history);
  });

  it('число записей ограничено — самые старые забываются', () => {
    let history = createHistory(0);
    for (let i = 1; i <= 7; i += 1) history = pushHistory(history, i, same, 5);
    expect(history.entries).toEqual([3, 4, 5, 6, 7]);
    expect(history.index).toBe(4);
    expect(canUndo(history)).toBe(true);
  });

  it('сравнение состояний задаётся снаружи', () => {
    const json = (a: { v: number }, b: { v: number }) => JSON.stringify(a) === JSON.stringify(b);
    let history = createHistory({ v: 1 });
    history = pushHistory(history, { v: 1 }, json);
    expect(history.entries).toHaveLength(1);
    history = pushHistory(history, { v: 2 }, json);
    expect(history.entries).toHaveLength(2);
  });

  it('resetHistory начинает историю заново', () => {
    let history = createHistory(0);
    history = pushHistory(history, 1, same);
    history = resetHistory(history, 7);
    expect(history.entries).toEqual([7]);
    expect(canUndo(history)).toBe(false);
  });
});
