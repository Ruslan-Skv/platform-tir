import { compactHeroNotes, resolveHeroNotes, toEditableHeroNotes } from './index';

const DEFAULTS = [
  { icon: 'Clock', text: 'Бесплатный замер' },
  { icon: 'ShieldCheck', text: 'Гарантия до 15 лет' },
];

describe('hero-notes: пункты с иконками в шапке раздела', () => {
  describe('resolveHeroNotes', () => {
    it('возвращает пункты из настроек, если они есть', () => {
      const notes = [{ icon: null, text: 'Свой пункт' }];
      expect(resolveHeroNotes(notes, DEFAULTS)).toBe(notes);
    });

    it('подставляет стандартные пункты, когда в настройках пусто', () => {
      expect(resolveHeroNotes(null, DEFAULTS)).toBe(DEFAULTS);
      expect(resolveHeroNotes(undefined, DEFAULTS)).toBe(DEFAULTS);
      expect(resolveHeroNotes([], DEFAULTS)).toBe(DEFAULTS);
    });
  });

  describe('toEditableHeroNotes', () => {
    it('возвращает копию пунктов для формы, icon приводится к null', () => {
      const notes = [
        { icon: 'Clock', text: 'a' },
        { icon: null, text: 'b' },
      ];
      const form = toEditableHeroNotes(notes, DEFAULTS);

      expect(form).toEqual(notes);
      expect(form).not.toBe(notes);
      expect(form[0]).not.toBe(notes[0]);
    });

    it('берёт стандартные пункты (копией), если в настройках пусто', () => {
      const form = toEditableHeroNotes([], DEFAULTS);

      expect(form).toEqual(DEFAULTS);
      expect(form).not.toBe(DEFAULTS);
    });
  });

  describe('compactHeroNotes', () => {
    it('обрезает пробелы и убирает пункты без текста', () => {
      expect(
        compactHeroNotes([
          { icon: ' Clock ', text: '  Бесплатный замер  ' },
          { icon: 'Truck', text: '   ' },
          { icon: '', text: 'Монтаж за 1 день' },
        ])
      ).toEqual([
        { icon: 'Clock', text: 'Бесплатный замер' },
        { icon: null, text: 'Монтаж за 1 день' },
      ]);
    });

    it('возвращает null, если не осталось ни одного пункта', () => {
      expect(compactHeroNotes([])).toBeNull();
      expect(compactHeroNotes([{ icon: 'Clock', text: ' ' }])).toBeNull();
    });
  });
});
