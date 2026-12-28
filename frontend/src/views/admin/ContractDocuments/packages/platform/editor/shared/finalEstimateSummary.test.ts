import { defaultPackageFormData } from '../../form/defaults';
import type { PackageFormData } from '../../form/types';
import {
  applyFinalEstimateDiscountToRowAmount,
  buildFinalEstimateDiscountFactors,
  buildFinalEstimateSummary,
} from './finalEstimateSummary';

type Line = { name: string; unit: string; quantity: number; price: number; amount: number };

function line(name: string, unit: string, quantity: number, amount: number, itemId?: string) {
  const base: Line = { name, unit, quantity, price: quantity > 0 ? amount / quantity : 0, amount };
  return itemId ? { ...base, itemId } : base;
}

/** Смета договора из помещений со строками (итоги — сумма строк). */
function estimateOf(rooms: Array<{ name: string; lines: Line[] }>) {
  return {
    total: rooms.reduce((s, r) => s + r.lines.reduce((x, l) => x + l.amount, 0), 0),
    rooms: rooms.map((r) => ({ ...r, total: r.lines.reduce((x, l) => x + l.amount, 0) })),
  };
}

/** Слот Д/с с доп. работами и непроводимыми работами (итоги — сумма строк). */
function addendumSlot(
  base: PackageFormData,
  added: Array<{ name: string; lines: Line[] }>,
  excluded: Array<{ name: string; lines: Line[] }>
): PackageFormData['addendumSlots'][number] {
  return {
    ...base.addendumSlots[0],
    snapshot: estimateOf(added),
    excludedSnapshot: estimateOf(excluded),
  } as PackageFormData['addendumSlots'][number];
}

describe('buildFinalEstimateSummary: части строки по источникам', () => {
  it('строка из сметы и из Д/с несёт две части; исключения вычитаются сначала из сметы', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      contract: { ...base.contract, discountPercent: '10' },
      estimate: {
        ...base.estimate,
        snapshot: {
          total: 1000,
          rooms: [{ name: 'Зал', total: 1000, lines: [line('Полы', 'м²', 10, 1000)] }],
        },
      },
      addendumSlotCount: 2,
      addendumSlots: [
        {
          ...base.addendumSlots[0],
          snapshot: {
            total: 400,
            rooms: [{ name: 'Зал', total: 400, lines: [line('Полы', 'м²', 4, 400)] }],
          },
        },
        {
          ...base.addendumSlots[1],
          excludedSnapshot: {
            total: 500,
            rooms: [{ name: 'Зал', total: 500, lines: [line('Полы', 'м²', 5, 500)] }],
          },
        },
        ...base.addendumSlots.slice(2),
      ] as PackageFormData['addendumSlots'],
    };
    const summary = buildFinalEstimateSummary(form);
    const row = summary.rows.find((r) => r.key === 'Зал::Полы::м²');
    expect(row).toBeDefined();
    // Включено: 1000 (смета) + 400 (Д/с №1) = 1400; исключено 500 → итог 900.
    expect(row?.amount).toBe(900);
    expect(row?.quantity).toBe(9);
    // Исключение вычитается из части «смета договора» первой: 1000 − 500 = 500, Д/с №1 — 400.
    expect(row?.sourceAmounts).toEqual([
      { source: 'main', amount: 500 },
      { source: 0, amount: 400 },
    ]);
  });

  it('исключение больше включённого: части не уходят в минус, итог 0 как раньше', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      estimate: {
        ...base.estimate,
        snapshot: {
          total: 300,
          rooms: [{ name: 'Зал', total: 300, lines: [line('Полы', 'м²', 3, 300)] }],
        },
      },
      addendumSlotCount: 1,
      addendumSlots: [
        {
          ...base.addendumSlots[0],
          snapshot: {
            total: 200,
            rooms: [{ name: 'Зал', total: 200, lines: [line('Полы', 'м²', 2, 200)] }],
          },
          excludedSnapshot: {
            total: 1000,
            rooms: [{ name: 'Зал', total: 1000, lines: [line('Полы', 'м²', 10, 1000)] }],
          },
        },
        ...base.addendumSlots.slice(1),
      ] as PackageFormData['addendumSlots'],
    };
    const summary = buildFinalEstimateSummary(form);
    const row = summary.rows.find((r) => r.key === 'Зал::Полы::м²');
    // max(0, 500 − 1000) = 0 — строка отбрасывается целиком, как в старом расчёте.
    expect(row).toBeUndefined();
  });
});

describe('скидка частей строки по источникам', () => {
  it('часть сметы — со скидкой договора, часть Д/с — со своей (замещает)', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      contract: { ...base.contract, discountPercent: '10' },
      estimate: {
        ...base.estimate,
        snapshot: {
          total: 1000,
          rooms: [{ name: 'Зал', total: 1000, lines: [line('Полы', 'м²', 10, 1000)] }],
        },
      },
      addendumSlotCount: 1,
      addendumSlots: [
        {
          ...base.addendumSlots[0],
          discountType: 'PERCENT',
          discountPercent: '50',
          snapshot: {
            total: 200,
            rooms: [{ name: 'Зал', total: 200, lines: [line('Плинтус', 'м', 4, 200)] }],
          },
        },
        ...base.addendumSlots.slice(1),
      ] as PackageFormData['addendumSlots'],
    };
    const { factorFor } = buildFinalEstimateDiscountFactors(form);
    const floors = buildFinalEstimateSummary(form).rows.find((r) => r.key === 'Зал::Полы::м²');
    const plinth = buildFinalEstimateSummary(form).rows.find((r) => r.key === 'Зал::Плинтус::м');
    // Полы (смета, −10%): 900; Плинтус (Д/с, −50%): 100.
    expect(applyFinalEstimateDiscountToRowAmount(floors!, factorFor)).toBe(900);
    expect(applyFinalEstimateDiscountToRowAmount(plinth!, factorFor)).toBe(100);
  });

  it('смешанная строка: части считаются каждая со своей скидкой', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      contract: { ...base.contract, discountPercent: '20' },
      estimate: {
        ...base.estimate,
        snapshot: {
          total: 1000,
          rooms: [{ name: 'Зал', total: 1000, lines: [line('Полы', 'м²', 10, 1000)] }],
        },
      },
      addendumSlotCount: 1,
      addendumSlots: [
        {
          ...base.addendumSlots[0],
          discountType: 'PERCENT',
          discountPercent: '50',
          snapshot: {
            total: 400,
            rooms: [{ name: 'Зал', total: 400, lines: [line('Полы', 'м²', 4, 400)] }],
          },
        },
        ...base.addendumSlots.slice(1),
      ] as PackageFormData['addendumSlots'],
    };
    const { factorFor } = buildFinalEstimateDiscountFactors(form);
    const row = buildFinalEstimateSummary(form).rows.find((r) => r.key === 'Зал::Полы::м²');
    // 1000 × 0.8 + 400 × 0.5 = 1000
    expect(applyFinalEstimateDiscountToRowAmount(row!, factorFor)).toBe(1000);
  });
});

describe('buildFinalEstimateSummary: непроводимые работы Д/с', () => {
  it('договор 1931р-5: непроводимые работы в Д/с набраны иначе, чем в смете договора, — всё равно исключаются', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      addendumSlotCount: 2,
      estimate: {
        ...base.estimate,
        snapshot: estimateOf([
          {
            name: 'Туалет',
            lines: [
              line('Перепайка стояков', 'шт', 2, 6400, 'est-custom:1792156879394_s3x7abf'),
              line(
                'Штробление гнезда под розетку/выключатель одиночную',
                'шт',
                1.5,
                3346.5,
                'cmnyobku600ikc3l6yr9737wy'
              ),
              line('Установка водонагревателя', 'шт', 1, 8280),
            ],
          },
        ]),
      },
      addendumSlots: [
        addendumSlot(
          base,
          [{ name: 'Туалет', lines: [line('Разводка водопроводных труб', 'точка', 4, 14_400)] }],
          // «дс на -»: работа набрана вручную, со строчной буквы
          [
            {
              name: 'Туалет',
              lines: [line('перепайка стояков', 'шт', 2, 6400, 'est-custom:1796809166037_0g5j3wq')],
            },
          ]
        ),
        addendumSlot(
          base,
          [{ name: 'Помещение 1', lines: [line('Монтаж пенала', 'шт', 1, 2500)] }],
          // «дс 2 на -»: другое помещение и сокращённое имя
          [
            {
              name: 'Помещение 1',
              lines: [
                line(
                  'Штробление гнезда под розетку',
                  'шт',
                  1.5,
                  3346.5,
                  'est-custom:1796898798847_dgp7e1p'
                ),
              ],
            },
          ]
        ),
        ...base.addendumSlots.slice(2),
      ] as PackageFormData['addendumSlots'],
    };
    const summary = buildFinalEstimateSummary(form);
    expect(summary.rows.map((r) => r.key)).toEqual([
      'Помещение 1::Монтаж пенала::шт',
      'Туалет::Разводка водопроводных труб::точка',
      'Туалет::Установка водонагревателя::шт',
    ]);
    // Итог сметы = то, что платит заказчик: смета 18 026,5 + (14 400 − 6 400) + (2 500 − 3 346,5).
    expect(summary.totalAmount).toBeCloseTo(25_180, 6);
  });

  it('исключение без похожей строки уменьшает итоговую смету на свою сумму: пропорционально, сначала смета договора', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      addendumSlotCount: 1,
      estimate: {
        ...base.estimate,
        snapshot: estimateOf([
          { name: 'Зал', lines: [line('Полы', 'м²', 10, 1000), line('Плинтус', 'м', 4, 200)] },
        ]),
      },
      addendumSlots: [
        addendumSlot(
          base,
          [{ name: 'Зал', lines: [line('Потолок', 'м²', 5, 1000)] }],
          [{ name: '—', lines: [line('Уменьшение стоимости', '—', 1, 300)] }]
        ),
        ...base.addendumSlots.slice(1),
      ] as PackageFormData['addendumSlots'],
    };
    const summary = buildFinalEstimateSummary(form);
    const floors = summary.rows.find((r) => r.key === 'Зал::Полы::м²');
    const plinth = summary.rows.find((r) => r.key === 'Зал::Плинтус::м');
    const ceiling = summary.rows.find((r) => r.key === 'Зал::Потолок::м²');
    // Со сметы договора (1 200) снимается 300 → у каждой строки остаётся 75 %, цена прежняя.
    expect(floors).toMatchObject({
      quantity: 7.5,
      amount: 750,
      sourceAmounts: [{ source: 'main', amount: 750 }],
    });
    expect(plinth).toMatchObject({ quantity: 3, amount: 150 });
    expect(floors!.amount / floors!.quantity).toBeCloseTo(100, 9);
    // Работы самого Д/с исключение не затрагивает.
    expect(ceiling).toMatchObject({
      quantity: 5,
      amount: 1000,
      sourceAmounts: [{ source: 0, amount: 1000 }],
    });
    expect(summary.totalAmount).toBeCloseTo(1900, 6);
  });

  it('непривязанное исключение больше сметы договора: остаток уменьшает работы Д/с', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      addendumSlotCount: 1,
      estimate: {
        ...base.estimate,
        snapshot: estimateOf([{ name: 'Зал', lines: [line('Полы', 'м²', 10, 1000)] }]),
      },
      addendumSlots: [
        addendumSlot(
          base,
          [{ name: 'Зал', lines: [line('Плинтус', 'м', 4, 200)] }],
          [{ name: '—', lines: [line('Уменьшение стоимости', '—', 1, 1200)] }]
        ),
        ...base.addendumSlots.slice(1),
      ] as PackageFormData['addendumSlots'],
    };
    // 1 000 − 1 200 = −200: смета договора и работы Д/с исчерпаны.
    expect(buildFinalEstimateSummary(form)).toEqual({ rows: [], totalAmount: 0 });
  });

  it('исключение больше своей строки: остаток уменьшает договор, а не одноимённую работу в другом помещении', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      addendumSlotCount: 1,
      estimate: {
        ...base.estimate,
        snapshot: estimateOf([
          { name: 'Зал', lines: [line('Полы', 'м²', 10, 1000), line('Плинтус', 'м', 2, 100)] },
          { name: 'Кухня', lines: [line('Полы', 'м²', 5, 500)] },
        ]),
      },
      addendumSlots: [
        addendumSlot(base, [], [{ name: 'Зал', lines: [line('Полы', 'м²', 15, 1500)] }]),
        ...base.addendumSlots.slice(1),
      ] as PackageFormData['addendumSlots'],
    };
    const summary = buildFinalEstimateSummary(form);
    // Полы в зале сняты целиком (1 000); остаток 500 — с остальных 600 сметы договора.
    expect(summary.rows.map((r) => r.key)).toEqual(['Зал::Плинтус::м', 'Кухня::Полы::м²']);
    expect(summary.rows.find((r) => r.key === 'Кухня::Полы::м²')?.amount).toBeCloseTo(500 / 6, 6);
    expect(summary.rows.find((r) => r.key === 'Зал::Плинтус::м')?.amount).toBeCloseTo(100 / 6, 6);
    expect(summary.totalAmount).toBeCloseTo(100, 6);
  });

  it('непроводимая работа — та же позиция каталога под другим именем и в другом помещении: исключается по позиции', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      addendumSlotCount: 1,
      estimate: {
        ...base.estimate,
        snapshot: estimateOf([
          {
            name: 'Зал',
            lines: [
              line('Оклейка обоями (флизелин)', 'м²', 20, 6000, 'item-wallpaper'),
              line('Окраска стен', 'м²', 10, 2500, 'item-paint'),
            ],
          },
        ]),
      },
      addendumSlots: [
        addendumSlot(
          base,
          [],
          [{ name: 'Кухня', lines: [line('Обои', 'м²', 20, 6000, 'item-wallpaper')] }]
        ),
        ...base.addendumSlots.slice(1),
      ] as PackageFormData['addendumSlots'],
    };
    expect(buildFinalEstimateSummary(form).rows.map((r) => r.key)).toEqual([
      'Зал::Окраска стен::м²',
    ]);
  });

  it('похожих строк несколько: исключается та, у которой те же количество и сумма', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      addendumSlotCount: 1,
      estimate: {
        ...base.estimate,
        snapshot: estimateOf([
          { name: 'Ванная', lines: [line('Грунтовка стен', 'м²', 6.4, 956.8)] },
          { name: 'Туалет', lines: [line('Грунтовка стен', 'м²', 8.8, 1315.6)] },
        ]),
      },
      addendumSlots: [
        addendumSlot(
          base,
          [],
          [{ name: 'Помещение 1', lines: [line('Грунтовка стен', 'м²', 8.8, 1315.6)] }]
        ),
        ...base.addendumSlots.slice(1),
      ] as PackageFormData['addendumSlots'],
    };
    expect(buildFinalEstimateSummary(form).rows.map((r) => r.key)).toEqual([
      'Ванная::Грунтовка стен::м²',
    ]);
  });

  it('строка без суммы остаётся позицией итоговой сметы', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      estimate: {
        ...base.estimate,
        snapshot: estimateOf([{ name: 'Зал', lines: [line('Укладка ковра', 'шт', 1, 0)] }]),
      },
    };
    expect(buildFinalEstimateSummary(form).rows).toMatchObject([
      { key: 'Зал::Укладка ковра::шт', quantity: 1, amount: 0 },
    ]);
  });
});
