import { isLetterKey } from './index';

const press = (code: string, key: string) => ({ code, key });

describe('isLetterKey', () => {
  it('узнаёт клавишу по физической кнопке на любой раскладке', () => {
    expect(isLetterKey(press('KeyS', 's'), 'S')).toBe(true);
    expect(isLetterKey(press('KeyS', 'ы'), 'S')).toBe(true);
    expect(isLetterKey(press('KeyZ', 'я'), 'z')).toBe(true);
  });

  it('не путает соседние клавиши', () => {
    expect(isLetterKey(press('KeyS', 's'), 'Z')).toBe(false);
    expect(isLetterKey(press('KeyS', 'ы'), 'Y')).toBe(false);
  });

  it('без code сравнивает с символом — для виртуальных клавиатур', () => {
    expect(isLetterKey(press('', 's'), 'S')).toBe(true);
    expect(isLetterKey(press('', 'ы'), 'S')).toBe(false);
  });

  it('служебные клавиши не считаются буквенными', () => {
    expect(isLetterKey(press('Escape', 'Escape'), 'S')).toBe(false);
    expect(isLetterKey(press('Space', ' '), 'S')).toBe(false);
  });
});
