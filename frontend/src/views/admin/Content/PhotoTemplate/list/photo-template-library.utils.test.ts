import {
  aspectLabel,
  canvasSizeLabel,
  formatTemplatesCount,
  templateSizeOf,
  toConfigRecord,
  uniqueName,
} from './photo-template-library.utils';

describe('formatTemplatesCount', () => {
  it('согласует слово с числом: один шаблон, два шаблона, пять шаблонов', () => {
    expect(formatTemplatesCount(0)).toBe('0 шаблонов');
    expect(formatTemplatesCount(1)).toBe('1 шаблон');
    expect(formatTemplatesCount(2)).toBe('2 шаблона');
    expect(formatTemplatesCount(5)).toBe('5 шаблонов');
    expect(formatTemplatesCount(11)).toBe('11 шаблонов');
    expect(formatTemplatesCount(21)).toBe('21 шаблон');
    expect(formatTemplatesCount(22)).toBe('22 шаблона');
  });
});

describe('uniqueName', () => {
  it('свободное имя остаётся как есть', () => {
    expect(uniqueName('Классика', ['Другой'])).toBe('Классика');
  });

  it('к занятому имени добавляется номер', () => {
    expect(uniqueName('Классика', ['Классика'])).toBe('Классика (2)');
    expect(uniqueName('Классика', ['Классика', 'Классика (2)', 'Классика (3)'])).toBe(
      'Классика (4)'
    );
  });
});

describe('aspectLabel', () => {
  it('узнаёт распространённые пропорции', () => {
    expect(aspectLabel(3024, 4032)).toBe('3:4');
    expect(aspectLabel(4032, 3024)).toBe('4:3');
    expect(aspectLabel(3024, 3024)).toBe('1:1');
    expect(aspectLabel(2160, 3840)).toBe('9:16');
  });

  it('пропорции печати и произвольные — своим способом', () => {
    expect(aspectLabel(2480, 3508)).toBe('A4');
    expect(aspectLabel(1000, 777)).toBe('1.29:1');
    expect(aspectLabel(0, 100)).toBe('—');
  });
});

describe('canvasSizeLabel / templateSizeOf / toConfigRecord', () => {
  it('подпись размера содержит пиксели и пропорцию', () => {
    expect(canvasSizeLabel(3024, 4032)).toBe('3024 × 4032 · 3:4');
  });

  it('размер читается из документа любого формата, битый даёт null', () => {
    const layered = {
      version: 2,
      canvas: { width: 1000, height: 500, background: { type: 'color', color: '#ffffff' } },
      layers: [],
    };
    expect(templateSizeOf(layered)).toEqual({ width: 1000, height: 500 });
    expect(templateSizeOf({ version: 2, canvas: {} })).toBeNull();
    expect(templateSizeOf({})).toBeNull();
  });

  it('документ превращается в запись без потери полей', () => {
    const document = { version: 2 as const, canvas: { width: 10, height: 10 } };
    expect(toConfigRecord(document)).toEqual(document);
    expect(toConfigRecord(document)).not.toBe(document);
  });
});
