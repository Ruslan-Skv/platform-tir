import { defaultPackageFormData } from '../form/defaults';
import type { PackageFormData } from '../form/types';
import {
  computePackageAddendumSlotTotalRub,
  computePackagePayableBreakdown,
} from './packagePaymentTotals';

function repairFormWithSlots(
  slots: Partial<PackageFormData['addendumSlots'][number]>[],
  contract?: Partial<PackageFormData['contract']>
): PackageFormData {
  const base = defaultPackageFormData();
  const fullSlots = base.addendumSlots.map((slot, i) => ({
    ...slot,
    ...slots[i],
  })) as PackageFormData['addendumSlots'];
  return {
    ...base,
    contract: { ...base.contract, ...contract },
    estimate: { ...base.estimate, snapshot: { total: 100000, rooms: [] } },
    addendumSlotCount: slots.length,
    addendumSlots: fullSlots,
  };
}

describe('computePackagePayableBreakdown (ремонт): скидка Д/с', () => {
  it('без своей скидки Д/с наследует договоровую', () => {
    const form = repairFormWithSlots([{ snapshot: { total: 20000, rooms: [] } }], {
      discountPercent: '10',
      totalAmount: '90 000',
    });
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(18000);
    expect(breakdown.grandTotalRub).toBe(108000);
  });

  it('своя скидка Д/с в % замещает договоровую', () => {
    const form = repairFormWithSlots(
      [{ snapshot: { total: 20000, rooms: [] }, discountType: 'PERCENT', discountPercent: '25' }],
      { discountPercent: '10', totalAmount: '90 000' }
    );
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(15000);
  });

  it('своя скидка Д/с в рублях пересчитывается от итога работ Д/с', () => {
    const form = repairFormWithSlots(
      [
        {
          snapshot: { total: 40000, rooms: [] },
          discountType: 'AMOUNT',
          discountAmount: '10 000',
          discountPercent: '25',
        },
      ],
      { discountPercent: '10', totalAmount: '90 000' }
    );
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    // 10 000 от 40 000 → 25% → 30 000
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(30000);
  });

  it('наследование и своя скидка соседних Д/с считаются независимо', () => {
    const form = repairFormWithSlots(
      [
        { snapshot: { total: 20000, rooms: [] } },
        {
          snapshot: { total: 20000, rooms: [] },
          discountType: 'PERCENT',
          discountPercent: '50',
        },
      ],
      { discountPercent: '10', totalAmount: '90 000' }
    );
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(18000);
    expect(breakdown.addendumTotalsRub[1]?.totalRub).toBe(10000);
    expect(breakdown.grandTotalRub).toBe(118000);
  });
});

describe('computePackagePayableBreakdown (ремонт): непроводимые работы Д/с', () => {
  it('непроводимые вычитаются из стоимости Д/с (как «Итого по смете» в печати Д/с)', () => {
    // Кейс из прод-договера 1931р-3: доп. работы 6220, непроводимые 3390.
    const form = repairFormWithSlots(
      [
        {
          snapshot: { total: 6220, rooms: [] },
          excludedSnapshot: { total: 3390, rooms: [] },
        },
      ],
      { totalAmount: '36 346' }
    );
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(2830);
    expect(breakdown.grandTotalRub).toBe(39176);
  });

  it('Д/с только с непроводимыми — отрицательный итог уменьшает сумму договора', () => {
    const form = repairFormWithSlots([{ excludedSnapshot: { total: 3390, rooms: [] } }], {
      totalAmount: '36 346',
    });
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(-3390);
    expect(breakdown.grandTotalRub).toBe(32956);
  });

  it('скидка Д/с применяется к чистому итогу (доп. работы − непроводимые)', () => {
    const form = repairFormWithSlots(
      [
        {
          snapshot: { total: 20000, rooms: [] },
          excludedSnapshot: { total: 5000, rooms: [] },
          discountType: 'PERCENT',
          discountPercent: '10',
        },
      ],
      { totalAmount: '90 000' }
    );
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(13500);
  });

  it('пустой слот без расчётов не заполняет строку Д/с', () => {
    const form = repairFormWithSlots([{}], { totalAmount: '36 346' });
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBeNull();
    expect(breakdown.grandTotalRub).toBe(36346);
  });
});

describe('computePackagePayableBreakdown (ремонт): итог Д/с — целыми рублями', () => {
  it('копейки округляются как в печати Д/с: 4 500 − 3 346,50 = 1 154 (договор 1931р-5)', () => {
    // В печати «Итого по смете» — 1 154 ₽, её и платит клиент. Без округления
    // итог 1 153,50 не закрывается ни оплатой 1153 (остаток 0,50), ни 1154 (−0,50 → «−1 ₽»).
    const form = repairFormWithSlots(
      [
        { snapshot: { total: 15696, rooms: [] }, excludedSnapshot: { total: 6400, rooms: [] } },
        { snapshot: { total: 4500, rooms: [] }, excludedSnapshot: { total: 3346.5, rooms: [] } },
      ],
      { totalAmount: '110 167' }
    );
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub.map((a) => a.totalRub)).toEqual([9296, 1154]);
    expect(breakdown.grandTotalRub).toBe(120617);
  });

  it('округление вниз: 6 220 − 3 389,60 = 2 830 (договор 1931р-3)', () => {
    const form = repairFormWithSlots(
      [{ snapshot: { total: 6220, rooms: [] }, excludedSnapshot: { total: 3389.6, rooms: [] } }],
      { totalAmount: '36 346' }
    );
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(2830);
    expect(breakdown.grandTotalRub).toBe(39176);
  });

  it('скидка — до округления: 1 111 × 0,9 = 999,90 → 1 000', () => {
    const form = repairFormWithSlots(
      [
        {
          snapshot: { total: 1111, rooms: [] },
          discountType: 'PERCENT',
          discountPercent: '10',
        },
      ],
      { totalAmount: '36 346' }
    );
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(1000);
  });

  it('отрицательный итог округляется и остаётся уменьшением договора', () => {
    const form = repairFormWithSlots([{ excludedSnapshot: { total: 3389.6, rooms: [] } }], {
      totalAmount: '36 346',
    });
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(-3390);
    expect(breakdown.grandTotalRub).toBe(32956);
  });

  it('итог меньше рубля — это 0 (не «−0»), платить по Д/с нечего', () => {
    const form = repairFormWithSlots(
      [{ snapshot: { total: 1000.4, rooms: [] }, excludedSnapshot: { total: 1000.2, rooms: [] } }],
      { totalAmount: '36 346' }
    );
    const breakdown = computePackagePayableBreakdown(form, 'REPAIR');
    expect(breakdown.addendumTotalsRub[0]?.totalRub).toBe(0);
    expect(Object.is(breakdown.addendumTotalsRub[0]?.totalRub, 0)).toBe(true);
  });
});

describe('computePackageAddendumSlotTotalRub (по виду пакета)', () => {
  it('«Ремонт» и «Мебель»: смета — непроводимые, со скидкой', () => {
    const form = repairFormWithSlots(
      [{ snapshot: { total: 4500, rooms: [] }, excludedSnapshot: { total: 3346.5, rooms: [] } }],
      { totalAmount: '110 167' }
    );
    expect(computePackageAddendumSlotTotalRub(form, 0, 'REPAIR')).toBe(1154);
    expect(computePackageAddendumSlotTotalRub(form, 0, 'FURNITURE')).toBe(1154);
    expect(computePackageAddendumSlotTotalRub(form, 1, 'REPAIR')).toBeNull();
  });

  it('продуктовые: итог Д/с — строки спецификации, целыми рублями', () => {
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      addendumSlotCount: 1,
      addendumSlots: base.addendumSlots.map((slot, i) =>
        i === 0
          ? {
              ...slot,
              specificationAddedLines: [
                {
                  id: 'line-1',
                  name: 'Подоконник',
                  quantity: '1.2',
                  unit: 'шт.',
                  price: '999',
                  amount: '',
                },
              ],
            }
          : slot
      ) as PackageFormData['addendumSlots'],
    };
    // 1,2 × 999 = 1 198,80 → в печати Д/с 1 199 ₽.
    expect(computePackageAddendumSlotTotalRub(form, 0, 'WINDOWS')).toBe(1199);
    // «Ремонт» спецификацию не считает — у него итог только по смете.
    expect(computePackageAddendumSlotTotalRub(form, 0, 'REPAIR')).toBeNull();
  });
});
