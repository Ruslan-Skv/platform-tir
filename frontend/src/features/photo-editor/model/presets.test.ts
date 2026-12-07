import { DEFAULT_TONE } from './photo-edit.defaults';
import { TONE_PRESETS, matchingPresetId, toneEquals } from './presets';

describe('TONE_PRESETS', () => {
  it('восемь пресетов с разными id и названиями', () => {
    expect(TONE_PRESETS.map((preset) => preset.id)).toEqual([
      'original',
      'auto',
      'brighter',
      'warmer',
      'colder',
      'contrast',
      'soft',
      'mono',
    ]);
    expect(new Set(TONE_PRESETS.map((preset) => preset.label)).size).toBe(TONE_PRESETS.length);
    expect(TONE_PRESETS.every((preset) => preset.hint.length > 0)).toBe(true);
  });

  it('«Исходное» — тон без правок', () => {
    expect(TONE_PRESETS[0].tone).toEqual(DEFAULT_TONE);
    expect(matchingPresetId(DEFAULT_TONE)).toBe('original');
  });

  it('«Авто» включает уровни по снимку', () => {
    const auto = TONE_PRESETS.find((preset) => preset.id === 'auto');
    expect(auto?.tone.auto).toBe(true);
    expect(auto?.tone.exposure).toBe(0);
  });

  it('«Чёрно-белый» снимает насыщенность полностью', () => {
    const mono = TONE_PRESETS.find((preset) => preset.id === 'mono');
    expect(mono?.tone.saturation).toBe(-100);
    expect(matchingPresetId(mono?.tone ?? DEFAULT_TONE)).toBe('mono');
  });

  it('тёплый и холодный расходятся по теплоте в разные стороны', () => {
    const warmer = TONE_PRESETS.find((preset) => preset.id === 'warmer')?.tone.warmth ?? 0;
    const colder = TONE_PRESETS.find((preset) => preset.id === 'colder')?.tone.warmth ?? 0;
    expect(warmer).toBeGreaterThan(0);
    expect(colder).toBeLessThan(0);
  });

  it('тон вне пресетов не подсвечивает ни один', () => {
    expect(matchingPresetId({ ...DEFAULT_TONE, exposure: 12 })).toBeNull();
  });
});

describe('toneEquals', () => {
  it('сравнивает все поля тона', () => {
    expect(toneEquals(DEFAULT_TONE, { ...DEFAULT_TONE })).toBe(true);
    expect(toneEquals(DEFAULT_TONE, { ...DEFAULT_TONE, shadows: 1 })).toBe(false);
    expect(toneEquals(DEFAULT_TONE, { ...DEFAULT_TONE, auto: true })).toBe(false);
  });
});
