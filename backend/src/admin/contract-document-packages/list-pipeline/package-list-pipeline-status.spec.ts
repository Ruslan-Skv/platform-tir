import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import {
  computeAddendumSlotTotalRub,
  computePackageEffectiveManagerUserId,
  computePackageJournalPaidNetRub,
  computePackageListPipelineStatus,
  computePackagePaidPercent,
  computePackageSignedAddendaTotalRub,
  explainPackageListPipelineStatus,
  packageMatchesDateRange,
  packageMatchesListSearch,
} from './package-list-pipeline-status';

describe('computePackageListPipelineStatus', () => {
  it('returns REFUSED for DB status or client refused flag', () => {
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.REFUSED,
        formData: {},
        payments: [],
      }),
    ).toBe('REFUSED');

    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.IN_PROGRESS,
        formData: { repairContractClientRefused: true },
        payments: [],
      }),
    ).toBe('REFUSED');
  });

  it('returns IN_PROJECT for unsigned repair package', () => {
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.IN_PROGRESS,
        formData: {
          contract: { totalAmount: '100000' },
        },
        payments: [],
      }),
    ).toBe('IN_PROJECT');
  });

  it('returns SIGNED for concluded package without work start', () => {
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {
          contract: { totalAmount: '100000' },
          contractConcludedAt: '2026-01-10T12:00:00.000Z',
        },
        payments: [{ amount: '10000', paymentType: 'PREPAYMENT', paymentDate: '2026-01-11' }],
      }),
    ).toBe('SIGNED');
  });

  it('returns WORK_IN_PROGRESS when ≥70% paid and work-start act present', () => {
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {
          contract: { totalAmount: '100000' },
          repairWorkStartActSignedAt: '2026-02-01',
          repairWorkStartActPhotoUrl: '/uploads/act.jpg',
        },
        payments: [{ amount: '70000', paymentType: 'PREPAYMENT', paymentDate: '2026-01-20' }],
      }),
    ).toBe('WORK_IN_PROGRESS');
  });

  it('applies configured workStartMinPayPct for repair (lowered threshold)', () => {
    const base = {
      kind: ContractDocumentPackageKind.REPAIR,
      status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
      formData: {
        contract: { totalAmount: '100000' },
        repairWorkStartActSignedAt: '2026-02-01',
        repairWorkStartActPhotoUrl: '/uploads/act.jpg',
      },
      payments: [{ amount: '50000', paymentType: 'PREPAYMENT', paymentDate: '2026-01-20' }],
    };
    // 50% оплаты: при стандартных 70% — ещё SIGNED, при пороге 50 — уже «В работе».
    expect(computePackageListPipelineStatus(base)).toBe('SIGNED');
    expect(computePackageListPipelineStatus({ ...base, workStartMinPayPct: 50 })).toBe(
      'WORK_IN_PROGRESS',
    );
  });

  it('ignores configured threshold for product kinds (always 70% prepayment)', () => {
    const base = {
      kind: ContractDocumentPackageKind.WINDOWS,
      status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
      formData: {
        contract: { totalAmount: '100000' },
        estimate: { snapshot: { total: 100000 } },
      },
      payments: [{ amount: '50000', paymentType: 'PREPAYMENT', paymentDate: '2026-01-20' }],
    };
    expect(computePackageListPipelineStatus(base)).toBe('SIGNED');
    expect(computePackageListPipelineStatus({ ...base, workStartMinPayPct: 50 })).toBe('SIGNED');
  });

  it('falls back to 70% for invalid workStartMinPayPct values', () => {
    const base = {
      kind: ContractDocumentPackageKind.REPAIR,
      status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
      formData: {
        contract: { totalAmount: '100000' },
        repairWorkStartActSignedAt: '2026-02-01',
        repairWorkStartActPhotoUrl: '/uploads/act.jpg',
      },
      payments: [{ amount: '70000', paymentType: 'PREPAYMENT', paymentDate: '2026-01-20' }],
    };
    // 70% с актом — «В работе» при любом некорректном пороге (fallback 70).
    expect(computePackageListPipelineStatus({ ...base, workStartMinPayPct: 0 })).toBe(
      'WORK_IN_PROGRESS',
    );
    expect(computePackageListPipelineStatus({ ...base, workStartMinPayPct: 500 })).toBe(
      'WORK_IN_PROGRESS',
    );
    expect(computePackageListPipelineStatus({ ...base, workStartMinPayPct: Number.NaN })).toBe(
      'WORK_IN_PROGRESS',
    );
  });

  it('returns CLOSED when fully paid and close act present', () => {
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {
          contract: { totalAmount: '100000' },
          repairWorkStartActSignedAt: '2026-02-01',
          repairWorkStartActPhotoUrl: '/uploads/act.jpg',
          repairContractCloseActSignedAt: '2026-03-01',
          repairContractCloseActPhotoUrl: '/uploads/close.jpg',
        },
        payments: [{ amount: '100000', paymentType: 'FINAL', paymentDate: '2026-02-15' }],
      }),
    ).toBe('CLOSED');
  });

  it('keeps windows SIGNED after 70% prepayment — «В работе» только у «Ремонта»', () => {
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.WINDOWS,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {
          estimate: { snapshot: { total: 100000 } },
          contract: { discountPercent: '' },
          productSpecificationAmount: '0',
        },
        payments: [{ amount: '70000', paymentType: 'PREPAYMENT', paymentDate: '2026-01-20' }],
      }),
    ).toBe('SIGNED');
  });

  it('simplifies furniture to SIGNED/IN_PROJECT', () => {
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.FURNITURE,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {},
        payments: [],
      }),
    ).toBe('SIGNED');
  });

  it('closes fully paid contract when one final payment covers the addendum too (spillover)', () => {
    const formData = {
      contract: { totalAmount: '100000' },
      addendumSlotCount: 1,
      addendumSlots: [{ snapshot: { total: 20000 } }],
      repairContractCloseActSignedAt: '2026-10-15',
      repairContractCloseActPhotoUrl: '/uploads/close.jpg',
    };
    // Окончательный расчёт одной суммой 120 000: 100 000 закрывают договор,
    // остаток 20 000 переливается на Д/с №1 — договор закрыт.
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData,
        payments: [{ amount: '120000', paymentType: 'FINAL', paymentDate: '2026-10-14' }],
      }),
    ).toBe('CLOSED');

    // Недостаточная сумма: перелив 10 000 не покрывает Д/с 20 000 — не закрыт.
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData,
        payments: [{ amount: '110000', paymentType: 'FINAL', paymentDate: '2026-10-14' }],
      }),
    ).toBe('SIGNED');
  });

  it('closes with dedicated AMENDMENT payments as before', () => {
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {
          contract: { totalAmount: '100000' },
          addendumSlotCount: 1,
          addendumSlots: [{ snapshot: { total: 20000 } }],
          repairContractCloseActSignedAt: '2026-10-15',
          repairContractCloseActPhotoUrl: '/uploads/close.jpg',
        },
        payments: [
          { amount: '100000', paymentType: 'FINAL', paymentDate: '2026-10-14' },
          {
            amount: '20000',
            paymentType: 'AMENDMENT',
            addendumNumber: 1,
            paymentDate: '2026-10-14',
          },
        ],
      }),
    ).toBe('CLOSED');
  });

  it('applies addendum own discount instead of contract discount (ремонт)', () => {
    // Д/с №1 со своей скидкой 50% (замещает договоровую 10%): платить 10 000 из 20 000.
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {
          contract: { totalAmount: '100000', discountPercent: '10' },
          addendumSlotCount: 1,
          addendumSlots: [
            { snapshot: { total: 20000 }, discountType: 'PERCENT', discountPercent: '50' },
          ],
          repairContractCloseActSignedAt: '2026-10-15',
          repairContractCloseActPhotoUrl: '/uploads/close.jpg',
        },
        payments: [
          { amount: '100000', paymentType: 'FINAL', paymentDate: '2026-10-14' },
          {
            amount: '10000',
            paymentType: 'AMENDMENT',
            addendumNumber: 1,
            paymentDate: '2026-10-14',
          },
        ],
      }),
    ).toBe('CLOSED');

    // Рублёвая скидка Д/с: 5 000 от 20 000 → 25% → платить 15 000.
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.REPAIR,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {
          contract: { totalAmount: '100000' },
          addendumSlotCount: 1,
          addendumSlots: [
            { snapshot: { total: 20000 }, discountType: 'AMOUNT', discountAmount: '5000' },
          ],
          repairContractCloseActSignedAt: '2026-10-15',
          repairContractCloseActPhotoUrl: '/uploads/close.jpg',
        },
        payments: [
          { amount: '100000', paymentType: 'FINAL', paymentDate: '2026-10-14' },
          {
            amount: '15000',
            paymentType: 'AMENDMENT',
            addendumNumber: 1,
            paymentDate: '2026-10-14',
          },
        ],
      }),
    ).toBe('CLOSED');
  });

  it('closes repair contract paid by net addendum amount (договор 1931р-3)', () => {
    // Регрессия прод-бага: Д/с добавил 6220 и исключил 3389.6 работ из договора.
    // Оплатили 36346 по договору + 2830 по Д/с — договор закрыт, а не «В работе».
    const formData = {
      contract: { totalAmount: '36346' },
      addendumSlotCount: 1,
      addendumSlots: [
        { status: 'SIGNED', snapshot: { total: 6220 }, excludedSnapshot: { total: 3389.6 } },
      ],
      repairWorkStartActSignedAt: '2026-11-14',
      repairWorkStartActPhotoUrl: '/uploads/act.jpg',
      repairContractCloseActSignedAt: '2026-11-16',
      repairContractCloseActPhotoUrl: '/uploads/close.jpg',
    };
    const payments = [
      { amount: '25000', paymentType: 'PREPAYMENT', paymentDate: '2026-10-15' },
      { amount: '11346', paymentType: 'FINAL', paymentDate: '2026-11-18' },
      { amount: '2830', paymentType: 'AMENDMENT', addendumNumber: 1, paymentDate: '2026-11-18' },
    ];
    const input = {
      kind: ContractDocumentPackageKind.REPAIR,
      status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
      formData,
      payments,
    };
    expect(computePackageListPipelineStatus(input)).toBe('CLOSED');
    // «Всё к оплате» = 36346 + 2830 (2830.4 округлено, как в печати Д/с) = 39176 — 100%.
    expect(computePackagePaidPercent(input)).toBe(100);

    // Тот же Д/с без исключений (валовыми 6220): оплаты 2830 не хватает — не закрыт.
    expect(
      computePackageListPipelineStatus({
        ...input,
        formData: {
          ...formData,
          addendumSlots: [{ status: 'SIGNED', snapshot: { total: 6220 } }],
        },
      }),
    ).toBe('WORK_IN_PROGRESS');
  });

  it('closes repair contract paid by printed addendum amounts with kopecks (договор 1931р-5)', () => {
    // Регрессия прод-бага: Д/с №2 = 4500 − 3346.5 = 1153.5, в печати — 1154 ₽.
    // Клиент заплатил суммы из Д/с (9296 и 1154) + окончательный расчёт.
    const input = {
      kind: ContractDocumentPackageKind.REPAIR,
      status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
      formData: {
        contract: { totalAmount: '110167' },
        addendumSlotCount: 2,
        addendumSlots: [
          { status: 'SIGNED', snapshot: { total: 15696 }, excludedSnapshot: { total: 6400 } },
          { status: 'SIGNED', snapshot: { total: 4500 }, excludedSnapshot: { total: 3346.5 } },
        ],
        repairWorkStartActSignedAt: '2026-11-16',
        repairWorkStartActPhotoUrl: '/uploads/act.jpg',
        repairContractCloseActSignedAt: '2026-12-09',
        repairContractCloseActPhotoUrl: '/uploads/close.jpg',
      },
      payments: [
        { amount: '78000', paymentType: 'PREPAYMENT', paymentDate: '2026-10-17' },
        { amount: '9296', paymentType: 'AMENDMENT', addendumNumber: 1, paymentDate: '2026-12-10' },
        { amount: '1154', paymentType: 'AMENDMENT', addendumNumber: 2, paymentDate: '2026-12-10' },
        { amount: '32167', paymentType: 'FINAL', paymentDate: '2026-12-10' },
      ],
    };
    expect(computePackageListPipelineStatus(input)).toBe('CLOSED');
    // «Всё к оплате» = 110167 + 9296 + 1154 = 120617 — ровно как в журнале оплат.
    const explain = explainPackageListPipelineStatus(input);
    expect(explain.payable.addendumTotalsRub).toEqual([
      { slotIndex1: 1, totalRub: 9296 },
      { slotIndex1: 2, totalRub: 1154 },
    ]);
    expect(explain.payable.grandTotalRub).toBe(120617);
    expect(explain.allocations.journalTotalRub).toBe(120617);
    expect(computePackagePaidPercent(input)).toBe(100);
  });

  it('reduces payable by negative addendum (уменьшение договора)', () => {
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.WINDOWS,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {
          estimate: { snapshot: { total: 100000 } },
          contract: { discountPercent: '' },
          addendumSlotCount: 1,
          addendumSlots: [{ snapshot: { total: -5000 } }],
          repairContractCloseActSignedAt: '2026-10-15',
          repairContractCloseActPhotoUrl: '/uploads/close.jpg',
        },
        // Отрицательное Д/с (исключено больше, чем добавлено) уменьшило сумму до 95 000.
        payments: [{ amount: '95000', paymentType: 'FINAL', paymentDate: '2026-10-14' }],
      }),
    ).toBe('CLOSED');
  });

  it('closes fully paid ceilings contract when goodsNoMarkup keeps «Товар» out of extra markup', () => {
    const ceilingsSpecification = {
      extraMarkupPercent: '70',
      discountPercent: '',
      goodsNoMarkup: true,
      ceilings: [
        {
          fabrics: [{ qtyM2: '10', unitPrice: '100' }],
          goods: [{ qty: '2', unitPrice: '500' }],
          tapes: [],
          profiles: [],
          extras: [],
        },
      ],
    };
    const formData = {
      estimate: { snapshot: { total: 500 } },
      contract: { discountPercent: '' },
      ceilingsSpecification,
      repairContractCloseActSignedAt: '2026-10-15',
      repairContractCloseActPhotoUrl: '/uploads/close.jpg',
    };
    // Итог как в карточке договора: работы 500 + ткани 1000×1.7 + товар 1000 без наценки = 3200.
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.CEILINGS,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData,
        payments: [{ amount: '3200', paymentType: 'FINAL', paymentDate: '2026-10-10' }],
      }),
    ).toBe('CLOSED');

    // Без флага товар наценяется: payable 3900, оплата 3200 — договор не закрыт.
    expect(
      computePackageListPipelineStatus({
        kind: ContractDocumentPackageKind.CEILINGS,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: {
          ...formData,
          ceilingsSpecification: { ...ceilingsSpecification, goodsNoMarkup: false },
        },
        payments: [{ amount: '3200', paymentType: 'FINAL', paymentDate: '2026-10-10' }],
      }),
    ).toBe('SIGNED');
  });
});

describe('computeAddendumSlotTotalRub', () => {
  it('subtracts excluded works from added works (договор 191Д-201: 3150 − 1500 = 1650)', () => {
    // Слот Д/с №1 реального договора 191Д-201 (DOORS): доп. работы 3150,
    // непроводимые работы 1500, скидка договора 0.
    const slot = {
      status: 'SIGNED',
      discountType: 'INHERIT',
      snapshot: { total: 3150 },
      excludedSnapshot: { total: 1500 },
      specificationAddedLines: [],
      specificationExcludedLines: [],
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.DOORS, slot, 0)).toBe(1650);
  });

  it('subtracts material reduction from specification lines (уменьшение материалов)', () => {
    const slot = {
      status: 'SIGNED',
      discountType: 'INHERIT',
      snapshot: null,
      excludedSnapshot: null,
      specificationAddedLines: [{ name: 'Подоконник', quantity: '2', price: '1500' }],
      specificationExcludedLines: [{ name: 'Отлив', quantity: '3', price: '500' }],
    };
    // 2×1500 − 3×500 = 1500.
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.WINDOWS, slot, 0)).toBe(1500);
  });

  it('keeps repair addendum as snapshot with slot discount (без исключений)', () => {
    const slot = {
      status: 'SIGNED',
      discountType: 'PERCENT',
      discountPercent: '10',
      snapshot: { total: 5000 },
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.REPAIR, slot, 0)).toBe(4500);
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.REPAIR, null, 0)).toBeNull();
  });

  it('subtracts excluded works for repair addendum (договор 1931р-3: 6220 − 3389.6)', () => {
    // Слот Д/с №1 реального договора 1931р-3 (REPAIR): добавлен потолок ПВХ
    // на 6220, исключён «потолок маляр» на 3389.6 — к доплате 2830.4,
    // в печати Д/с — 2830 ₽ (целыми рублями).
    const slot = {
      status: 'SIGNED',
      discountType: 'INHERIT',
      snapshot: { total: 6220 },
      excludedSnapshot: { total: 3389.6 },
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.REPAIR, slot, 0)).toBe(2830);
  });

  it('rounds addendum total to whole rubles as in print (договор 1931р-5: 4500 − 3346.5 = 1154)', () => {
    // 1,5 шт × 2231 = 3346.5 непроводимых: итог 1153.5. Клиент платит 1154 ₽ из
    // подписанного Д/с — итог в модели оплат должен быть тем же (иначе остаток ±0.5 ₽).
    const slot = {
      status: 'SIGNED',
      discountType: 'INHERIT',
      snapshot: { total: 4500 },
      excludedSnapshot: { total: 3346.5 },
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.REPAIR, slot, 0)).toBe(1154);

    // Отрицательный итог тоже целыми рублями и остаётся уменьшением договора.
    const slotNegative = {
      status: 'SIGNED',
      discountType: 'INHERIT',
      excludedSnapshot: { total: 3389.6 },
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.REPAIR, slotNegative, 0)).toBe(
      -3390,
    );

    // Продуктовое направление: 1.2 × 999 = 1198.8 → в печати 1199 ₽.
    const slotProduct = {
      status: 'SIGNED',
      discountType: 'INHERIT',
      specificationAddedLines: [{ name: 'Подоконник', quantity: '1.2', price: '999' }],
      specificationExcludedLines: [],
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.WINDOWS, slotProduct, 0)).toBe(
      1199,
    );
  });

  it('nets repair addendum with own discount on positive part and passes negative through', () => {
    // Скидка Д/с применяется к положительной разнице «добавления − исключения».
    const slotPositive = {
      discountType: 'PERCENT',
      discountPercent: '10',
      snapshot: { total: 5000 },
      excludedSnapshot: { total: 1000 },
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.REPAIR, slotPositive, 0)).toBe(
      3600,
    );
    // Исключено больше, чем добавлено: отрицательный итог без скидки — уменьшение договора.
    const slotNegative = {
      discountType: 'INHERIT',
      snapshot: { total: 1000 },
      excludedSnapshot: { total: 3000 },
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.REPAIR, slotNegative, 10)).toBe(
      -2000,
    );
    // Д/с только из исключений — итог отрицательный, null быть не должно.
    const slotExcludedOnly = { discountType: 'INHERIT', excludedSnapshot: { total: 1500 } };
    expect(
      computeAddendumSlotTotalRub(ContractDocumentPackageKind.REPAIR, slotExcludedOnly, 0),
    ).toBe(-1500);
  });

  it('applies discount only to positive net part and allows negative total', () => {
    // Добавлено 1000, исключено 3000, скидка 10% — итог отрицательный, скидка не применяется.
    const slot = {
      discountType: 'INHERIT',
      snapshot: { total: 1000 },
      excludedSnapshot: { total: 3000 },
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.DOORS, slot, 10)).toBe(-2000);
    // Добавлено 5000, исключено 1000, скидка 10% — скидка с положительной части: 4000×0.9.
    const slotPositive = {
      discountType: 'INHERIT',
      snapshot: { total: 5000 },
      excludedSnapshot: { total: 1000 },
    };
    expect(computeAddendumSlotTotalRub(ContractDocumentPackageKind.DOORS, slotPositive, 10)).toBe(
      3600,
    );
  });
});

describe('computePackageSignedAddendaTotalRub / computePackageJournalPaidNetRub', () => {
  // Слоты Д/с реального договора 1931р-5: 15 696 − 6 400 и 4 500 − 3 346,50.
  const slots1931r5 = [
    { status: 'SIGNED', snapshot: { total: 15696 }, excludedSnapshot: { total: 6400 } },
    { status: 'SIGNED', snapshot: { total: 4500 }, excludedSnapshot: { total: 3346.5 } },
  ];

  it('сумма подписанных Д/с — как «СД итог.» в списке договоров (договор 1931р-5)', () => {
    expect(
      computePackageSignedAddendaTotalRub(ContractDocumentPackageKind.REPAIR, {
        contract: { totalAmount: '110167' },
        addendumSlotCount: 2,
        addendumSlots: slots1931r5,
      }),
    ).toBe(10450); // 9296 + 1154
  });

  it('неподписанный Д/с в сумму к оплате не входит; оплаченный (PAID) — входит', () => {
    const formData = {
      contract: { totalAmount: '110167' },
      addendumSlotCount: 2,
      addendumSlots: [
        { ...slots1931r5[0], status: 'OPEN' },
        { ...slots1931r5[1], status: 'PAID' },
      ],
    };
    expect(computePackageSignedAddendaTotalRub(ContractDocumentPackageKind.REPAIR, formData)).toBe(
      1154,
    );
  });

  it('отрицательный Д/с (уменьшение договора) вычитается из суммы', () => {
    expect(
      computePackageSignedAddendaTotalRub(ContractDocumentPackageKind.REPAIR, {
        contract: { totalAmount: '110167' },
        addendumSlots: [{ status: 'SIGNED', excludedSnapshot: { total: 3389.6 } }],
      }),
    ).toBe(-3390);
  });

  it('нет пакета или подписанных Д/с — 0', () => {
    expect(computePackageSignedAddendaTotalRub(ContractDocumentPackageKind.REPAIR, {})).toBe(0);
    expect(computePackageSignedAddendaTotalRub(ContractDocumentPackageKind.REPAIR, null)).toBe(0);
    expect(
      computePackageSignedAddendaTotalRub(ContractDocumentPackageKind.REPAIR, {
        contract: { totalAmount: '110167' },
        addendumSlotCount: 2,
        addendumSlots: [
          { ...slots1931r5[0], status: 'OPEN' },
          { ...slots1931r5[1], status: 'OPEN' },
        ],
      }),
    ).toBe(0);
  });

  it('продуктовое направление: Д/с по строкам спецификации', () => {
    expect(
      computePackageSignedAddendaTotalRub(ContractDocumentPackageKind.WINDOWS, {
        contract: { totalAmount: '100000' },
        addendumSlots: [
          {
            status: 'SIGNED',
            specificationAddedLines: [{ name: 'Подоконник', quantity: '2', price: '1500' }],
          },
        ],
      }),
    ).toBe(3000);
  });

  it('оплачено нетто: возвраты вычитаются из журнала', () => {
    expect(
      computePackageJournalPaidNetRub([
        { amount: '78000', paymentType: 'PREPAYMENT' },
        { amount: '20000', paymentType: 'REFUND' },
        { amount: '9296', paymentType: 'AMENDMENT', addendumNumber: 1 },
      ]),
    ).toBe(67296);
    expect(computePackageJournalPaidNetRub([])).toBe(0);
  });
});

describe('computePackagePaidPercent', () => {
  const base = {
    kind: ContractDocumentPackageKind.REPAIR,
    status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED as ContractDocumentPackageStatus,
  };

  it('counts payments share of payable total, refunds subtracted', () => {
    expect(
      computePackagePaidPercent({
        ...base,
        formData: { contract: { totalAmount: '100000' } },
        payments: [{ amount: '25000', paymentType: 'PREPAYMENT' }],
      }),
    ).toBe(25);

    expect(
      computePackagePaidPercent({
        ...base,
        formData: { contract: { totalAmount: '100000' } },
        payments: [
          { amount: '50000', paymentType: 'PREPAYMENT' },
          { amount: '10000', paymentType: 'REFUND' },
        ],
      }),
    ).toBe(40);
  });

  it('includes addendum payments and addendum totals in the share', () => {
    expect(
      computePackagePaidPercent({
        ...base,
        formData: {
          contract: { totalAmount: '100000' },
          addendumSlotCount: 1,
          addendumSlots: [{ snapshot: { total: 50000 } }],
        },
        payments: [
          { amount: '100000', paymentType: 'FINAL' },
          { amount: '25000', paymentType: 'AMENDMENT', addendumNumber: 1 },
        ],
      }),
    ).toBe(83);
  });

  it('rounds to whole percent and returns null without payable base', () => {
    expect(
      computePackagePaidPercent({
        ...base,
        formData: { contract: { totalAmount: '30000' } },
        payments: [{ amount: '10000', paymentType: 'PREPAYMENT' }],
      }),
    ).toBe(33);

    expect(
      computePackagePaidPercent({
        ...base,
        formData: {},
        payments: [{ amount: '10000', paymentType: 'PREPAYMENT' }],
      }),
    ).toBeNull();
  });
});

describe('computePackageEffectiveManagerUserId', () => {
  it('prefers responsibleManagerId over signatory and createdBy', () => {
    expect(
      computePackageEffectiveManagerUserId({
        responsibleManagerId: 'resp-1',
        createdById: 'created-1',
        formData: { executor: { signatoryCrmUserId: 'sign-1' } },
      }),
    ).toBe('resp-1');
  });

  it('falls back to signatory then createdBy', () => {
    expect(
      computePackageEffectiveManagerUserId({
        responsibleManagerId: null,
        createdById: 'created-1',
        formData: { executor: { signatoryCrmUserId: 'sign-1' } },
      }),
    ).toBe('sign-1');

    expect(
      computePackageEffectiveManagerUserId({
        responsibleManagerId: null,
        createdById: 'created-1',
        formData: {},
      }),
    ).toBe('created-1');
  });
});

describe('packageMatchesListSearch / packageMatchesDateRange', () => {
  it('matches search by contract number and customer', () => {
    expect(
      packageMatchesListSearch(
        {
          contract: { number: 'Д-100' },
          customer: { type: 'PERSON', fullName: 'Иванов Иван' },
          object: { objectAddress: 'ул. Ленина 1' },
        },
        'д-100',
      ),
    ).toBe(true);
    expect(
      packageMatchesListSearch(
        {
          contract: { number: 'Д-100' },
          customer: { type: 'PERSON', fullName: 'Иванов Иван' },
        },
        'петров',
      ),
    ).toBe(false);
  });

  // Cyrillic lookalikes are written via code points: they are indistinguishable from Latin in source.
  const CYR_P = '\u0440';

  it('matches the contract number typed in the other keyboard layout', () => {
    const formData = {
      contract: { number: `7751${CYR_P}-8` },
      customer: { type: 'PERSON', fullName: 'Иванова Ирина Олеговна' },
    };

    expect(packageMatchesListSearch(formData, `7751${CYR_P}-8`)).toBe(true);
    expect(packageMatchesListSearch(formData, '7751p-8')).toBe(true);
    expect(packageMatchesListSearch(formData, ' 7751P-8 ')).toBe(true);
    expect(packageMatchesListSearch({ contract: { number: '7751p-8' } }, `7751${CYR_P}-8`)).toBe(
      true,
    );
    expect(packageMatchesListSearch(formData, '7752p-8')).toBe(false);
    expect(packageMatchesListSearch(formData, '   ')).toBe(true);
  });

  it('matches by the customer address shown in the schedule', () => {
    const formData = {
      contract: { number: '3742п-7' },
      customer: {
        type: 'PERSON',
        fullName: 'Иванова Ирина Олеговна',
        address: 'Мурманск, Ленина 5-12',
      },
      object: { objectAddress: 'Мурманск, Заводская 1' },
    };

    expect(packageMatchesListSearch(formData, 'ленина 5')).toBe(true);
    expect(packageMatchesListSearch(formData, 'заводская')).toBe(true);
    expect(packageMatchesListSearch(formData, 'петрова')).toBe(false);
  });

  it('matches date range by signing date', () => {
    expect(
      packageMatchesDateRange(
        { contractConcludedAt: '2026-02-15T10:00:00.000Z' },
        '2026-02-01',
        '2026-02-28',
      ),
    ).toBe(true);
    expect(
      packageMatchesDateRange(
        { contractConcludedAt: '2026-03-15T10:00:00.000Z' },
        '2026-02-01',
        '2026-02-28',
      ),
    ).toBe(false);
  });
});
