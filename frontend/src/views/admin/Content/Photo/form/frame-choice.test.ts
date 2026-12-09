import {
  NO_FRAME_VALUE,
  PSK_FALLBACK_VALUE,
  keepFrameChoice,
  readRememberedFrame,
  rememberFrame,
  resolveFrameChoice,
} from './frame-choice';

const template = (id: string, isEnabled = true, isDefault = false) => ({
  id,
  isEnabled,
  isDefault,
});

const library = [template('psk', true, true), template('territory'), template('old', false)];

describe('resolveFrameChoice', () => {
  it('без прошлого выбора — основной шаблон', () => {
    expect(resolveFrameChoice(null, library, false)).toBe('psk');
  });

  it('прошлый выбор вкладки — раньше основного', () => {
    expect(resolveFrameChoice('territory', library, false)).toBe('territory');
  });

  it('«Без рамки» помнится во вкладке: форма открывается без рамки', () => {
    expect(resolveFrameChoice(NO_FRAME_VALUE, library, false)).toBe(NO_FRAME_VALUE);
  });

  it('прошлый выбор выключен или удалён — основной шаблон', () => {
    expect(resolveFrameChoice('old', library, false)).toBe('psk');
    expect(resolveFrameChoice('gone', library, false)).toBe('psk');
  });

  it('основного нет — первый из включённых; включённых нет — без рамки', () => {
    expect(resolveFrameChoice(null, [template('a'), template('b')], false)).toBe('a');
    expect(resolveFrameChoice(null, [template('a', false)], false)).toBe(NO_FRAME_VALUE);
  });

  it('библиотека пуста — фирменный макет, но «Без рамки» остаётся выбором', () => {
    expect(resolveFrameChoice(null, [], true)).toBe(PSK_FALLBACK_VALUE);
    expect(resolveFrameChoice(NO_FRAME_VALUE, [], true)).toBe(NO_FRAME_VALUE);
  });
});

describe('keepFrameChoice', () => {
  it('доступный выбор не подменяется', () => {
    for (const choice of ['psk', 'territory', NO_FRAME_VALUE]) {
      expect(keepFrameChoice(choice, library, false)).toBe(choice);
    }
  });

  it('выбранный шаблон выключили — основной', () => {
    expect(keepFrameChoice('old', library, false)).toBe('psk');
  });

  it('библиотека опустела — фирменный макет, кроме выбранного «Без рамки»', () => {
    expect(keepFrameChoice('territory', [], true)).toBe(PSK_FALLBACK_VALUE);
    expect(keepFrameChoice(NO_FRAME_VALUE, [], true)).toBe(NO_FRAME_VALUE);
  });

  it('в библиотеке появились шаблоны — фирменный макет сменяется основным', () => {
    expect(keepFrameChoice(PSK_FALLBACK_VALUE, library, false)).toBe('psk');
  });
});

describe('память вкладки', () => {
  const memory = () => {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
  };

  it('запоминает и шаблон, и «Без рамки» — отличая «Без рамки» от отсутствия выбора', () => {
    const storage = memory();
    expect(readRememberedFrame(storage)).toBeNull();

    rememberFrame(storage, NO_FRAME_VALUE);
    expect(readRememberedFrame(storage)).toBe(NO_FRAME_VALUE);

    rememberFrame(storage, 'territory');
    expect(readRememberedFrame(storage)).toBe('territory');
  });

  it('без хранилища выбор просто не запоминается', () => {
    expect(() => rememberFrame(null, NO_FRAME_VALUE)).not.toThrow();
    expect(readRememberedFrame(null)).toBeNull();
  });
});
