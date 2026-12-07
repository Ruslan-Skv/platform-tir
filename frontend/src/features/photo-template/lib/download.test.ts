import { safeFileName } from './download';

describe('safeFileName', () => {
  it('пробелы становятся дефисами, регистр нижний', () => {
    expect(safeFileName('Мой Шаблон Фото')).toBe('мой-шаблон-фото');
  });

  it('запятые, кавычки и прочие знаки схлопываются в один дефис', () => {
    expect(safeFileName('Шаблон «№1», 2026!')).toBe('шаблон-1-2026');
  });

  it('дефисы по краям убираются', () => {
    expect(safeFileName('--Рамка--')).toBe('рамка');
  });

  it('пустое имя заменяется запасным', () => {
    expect(safeFileName('   ', 'шаблон')).toBe('шаблон');
    expect(safeFileName('***', 'шаблон')).toBe('шаблон');
  });

  it('длинное имя обрезается до 80 знаков', () => {
    expect(safeFileName('а'.repeat(120))).toHaveLength(80);
  });
});
