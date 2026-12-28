import { ContractDocumentPackageKind } from '@prisma/client';

import {
  type AccruedInstallerTotal,
  computeInstallerAccrual,
  computePackageWorkOrderDistribution,
  type InstallerSalaryAdvanceRow,
  installerSalaryOverpaid,
  type InstallerSalarySummary,
  parseInstallerGradePercent,
  summarizeInstallerSalary,
} from './installer-accrual';

const ROOM_LINE = (
  name: string,
  unit: string,
  quantity: number,
  amount: number,
  itemId?: string,
) => ({
  name,
  unit,
  quantity,
  price: quantity > 0 ? amount / quantity : 0,
  amount,
  ...(itemId ? { itemId } : {}),
});

describe('parseInstallerGradePercent', () => {
  it('разряд ≥6 → 10%, 5 → 5%, иначе 0', () => {
    expect(parseInstallerGradePercent('6 разряд')).toBe(10);
    expect(parseInstallerGradePercent('5')).toBe(5);
    expect(parseInstallerGradePercent('4 разряд')).toBe(0);
    expect(parseInstallerGradePercent('без разряда')).toBe(0);
  });
});

describe('installerSalaryOverpaid', () => {
  const summary = (patch: {
    total: number | null;
    paid: number;
    paidPercent: number | null;
  }): InstallerSalarySummary => ({ ...patch, advances: [], overpaidMasters: [] });

  it('переплата — только при проценте выдачи больше 100', () => {
    expect(
      installerSalaryOverpaid(summary({ total: 10_000, paid: 15_000, paidPercent: 150 })),
    ).toBe(true);
    expect(
      installerSalaryOverpaid(summary({ total: 10_000, paid: 10_500, paidPercent: 105 })),
    ).toBe(true);
    expect(
      installerSalaryOverpaid(summary({ total: 10_000, paid: 10_000, paidPercent: 100 })),
    ).toBe(false);
  });

  it('неизвестная полная з/п и пустая сводка — не переплата', () => {
    expect(installerSalaryOverpaid(summary({ total: null, paid: 5_000, paidPercent: null }))).toBe(
      false,
    );
    expect(installerSalaryOverpaid(null)).toBe(false);
  });
});

describe('summarizeInstallerSalary: переплатившие мастера', () => {
  const advance = (
    id: string,
    installerId: string | null,
    amount: number,
    installerName: string | null = 'Мастер',
  ): InstallerSalaryAdvanceRow => ({
    id,
    installerId,
    paidAt: '2026-12-11',
    amount,
    installerName,
    paymentMethod: 'CASH',
    note: null,
    createdByName: null,
  });
  const accrued = (installerId: string, total: number): [string, AccruedInstallerTotal] => [
    installerId,
    { installerId, total, lineCount: 1 },
  ];

  it('выданное мастером против его начисления: по убыванию суммы, без недоплаченных', () => {
    const summary = summarizeInstallerSalary(
      new Map([accrued('a', 50_000), accrued('b', 20_000)]),
      73_500,
      [
        advance('1', 'a', 30_000),
        advance('2', 'a', 25_000.5),
        // Мастер без назначений: вся его выдача — переплата.
        advance('3', 'c', 10_000),
        // Мастер удалён из справочника (аванс по имени).
        advance('4', null, 8_000, 'Удалённый М.'),
        advance('5', 'b', 500),
      ],
    );

    expect(summary.overpaidMasters).toEqual([
      { installerId: 'c', installerName: 'Мастер', amount: 10_000 },
      { installerId: null, installerName: 'Удалённый М.', amount: 8_000 },
      { installerId: 'a', installerName: 'Мастер', amount: 5_000.5 },
    ]);
    expect(summary.paid).toBe(73_500);
  });

  it('без превышения у мастеров список пуст; без журнала — тоже', () => {
    const balanced = summarizeInstallerSalary(new Map([accrued('a', 50_000)]), 50_000, [
      advance('1', 'a', 50_000),
    ]);
    expect(balanced.overpaidMasters).toEqual([]);
    expect(
      summarizeInstallerSalary(new Map([accrued('a', 50_000)]), 60_000).overpaidMasters,
    ).toEqual([]);
  });
});

describe('computeInstallerAccrual', () => {
  const grades = new Map<string, string>([
    ['master-a', '5 разряд'],
    ['master-c', '6 разряд'],
  ]);

  it('ремонт: скидка × налог × наценка × разряд мастера, назначенные строки', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '10' },
        workOrder: { taxPercent: '8', markupPercent: '43', gradeIncreasePercent: 10 },
        estimate: {
          snapshot: {
            rooms: [
              {
                name: 'Кухня',
                lines: [ROOM_LINE('Плитка', 'м²', 10, 1000), ROOM_LINE('Сантехника', 'шт', 5, 500)],
              },
            ],
          },
        },
        addendumSlotCount: 0,
        addendumSlots: [],
        finalEstimateInstallerAssignments: {
          'Кухня::Плитка::м²': { installerId: 'master-a' },
          'Кухня::Сантехника::шт': { installerId: 'master-b' },
        },
      },
    });

    // master-a: 1000 × 0.9 × 0.92 × 0.57 × 1.05 = 495.558
    expect(accrued.get('master-a')?.lineCount).toBe(1);
    expect(accrued.get('master-a')?.total).toBeCloseTo(495.558, 6);
    // master-b нет в справочнике → разряд из поля заказ-наряда (10%):
    // 500 × 0.9 × 0.92 × 0.57 × 1.1 = 259.578
    expect(accrued.get('master-b')?.lineCount).toBe(1);
    expect(accrued.get('master-b')?.total).toBeCloseTo(259.578, 6);
  });

  it('товарное направление: без налога и разряда, наценка из настроек направления', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.WINDOWS,
      productMarkupPercent: 40,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '5' },
        // Налог/наценка пакета и разряд мастера игнорируются для товарных направлений.
        workOrder: { taxPercent: '20', markupPercent: '10', gradeIncreasePercent: 10 },
        estimate: {
          snapshot: { rooms: [{ name: 'Объект', lines: [ROOM_LINE('Монтаж', 'шт', 2, 2000)] }] },
        },
        addendumSlotCount: 0,
        addendumSlots: [],
        finalEstimateInstallerAssignments: {
          'Объект::Монтаж::шт': { installerId: 'master-c' },
        },
      },
    });

    // 2000 × 0.95 × (1 − 0.4) = 1140
    expect(accrued.get('master-c')).toEqual({
      installerId: 'master-c',
      total: 1140,
      lineCount: 1,
    });
  });

  it('Д/с: доп. работы плюсуются, исключённые вычитаются, слоты за пределами addendumSlotCount не считаются', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '0' },
        workOrder: { taxPercent: '0', markupPercent: '0', gradeIncreasePercent: 0 },
        estimate: {
          snapshot: { rooms: [{ name: 'Зал', lines: [ROOM_LINE('Полы', 'м²', 10, 1000)] }] },
        },
        addendumSlotCount: 1,
        addendumSlots: [
          {
            snapshot: { rooms: [{ name: 'Зал', lines: [ROOM_LINE('Плинтус', 'м', 4, 200)] }] },
            excludedSnapshot: {
              rooms: [{ name: 'Зал', lines: [ROOM_LINE('Полы', 'м²', 4, 400)] }],
            },
          },
          {
            // Слот №2 неактивен (addendumSlotCount = 1) — прибавка не учитывается.
            snapshot: { rooms: [{ name: 'Зал', lines: [ROOM_LINE('Полы', 'м²', 1, 9999)] }] },
            excludedSnapshot: null,
          },
        ],
        // master-x нет в справочнике → разряд из заказ-наряда (0%)
        finalEstimateInstallerAssignments: {
          'Зал::Полы::м²': { installerId: 'master-x' },
          'Зал::Плинтус::м': { installerId: 'master-x' },
        },
      },
    });

    // Полы: 1000 − 400 = 600; Плинтус: +200 → итого 800
    expect(accrued.get('master-x')?.total).toBe(800);
    expect(accrued.get('master-x')?.lineCount).toBe(2);
  });

  it('без назначений мастеров начислений нет', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '0' },
        estimate: {
          snapshot: { rooms: [{ name: 'Зал', lines: [ROOM_LINE('Полы', 'м²', 10, 1000)] }] },
        },
      },
    });
    expect(accrued.size).toBe(0);
  });

  it('разряд, переопределённый для договора, приоритетнее разряда справочника на дату договора', () => {
    // Справочник на дату договора: master-a — 5 разряд (5%), master-b в справочнике нет.
    const gradesOnDate = new Map<string, string>([['master-a', '5 разряд']]);
    const formData = {
      contract: { discountPercent: '0' },
      workOrder: { taxPercent: '0', markupPercent: '0', gradeIncreasePercent: 0 },
      estimate: {
        snapshot: {
          rooms: [{ name: 'Зал', lines: [ROOM_LINE('Полы', 'м²', 10, 1000)] }],
        },
      },
      finalEstimateInstallerAssignments: { 'Зал::Полы::м²': { installerId: 'master-a' } },
    };

    // Без переопределения: разряд справочника → 1000 × 1.05
    const byDirectory = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: gradesOnDate,
      formData,
    });
    expect(byDirectory.get('master-a')?.total).toBeCloseTo(1050, 6);

    // Переопределение для этого договора: 6 разряд → 1000 × 1.10
    const overridden = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: gradesOnDate,
      formData: {
        ...formData,
        installerGradeOverrides: { 'master-a': '6 разряд' },
      },
    });
    expect(overridden.get('master-a')?.total).toBeCloseTo(1100, 6);
  });

  it('переопределение действует и для мастера, которого нет в карте разрядов', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: new Map(),
      formData: {
        contract: { discountPercent: '0' },
        workOrder: { taxPercent: '0', markupPercent: '0', gradeIncreasePercent: 10 },
        estimate: {
          snapshot: { rooms: [{ name: 'Зал', lines: [ROOM_LINE('Полы', 'м²', 10, 1000)] }] },
        },
        finalEstimateInstallerAssignments: { 'Зал::Полы::м²': { installerId: 'master-x' } },
        // Без переопределения был бы разряд из поля заказ-наряда (10%) — здесь 0%
        installerGradeOverrides: { 'master-x': '4 разряд' },
      },
    });
    expect(accrued.get('master-x')?.total).toBe(1000);
  });

  it('скидка по источникам: своя скидка Д/с замещает договоровую', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '10' },
        workOrder: { taxPercent: '0', markupPercent: '0', gradeIncreasePercent: 0 },
        estimate: {
          snapshot: {
            total: 1000,
            rooms: [{ name: 'Зал', lines: [ROOM_LINE('Полы', 'м²', 10, 1000)] }],
          },
        },
        addendumSlotCount: 1,
        addendumSlots: [
          {
            discountType: 'PERCENT',
            discountPercent: '50',
            snapshot: {
              total: 200,
              rooms: [{ name: 'Зал', lines: [ROOM_LINE('Плинтус', 'м', 4, 200)] }],
            },
            excludedSnapshot: null,
          },
        ],
        finalEstimateInstallerAssignments: {
          'Зал::Полы::м²': { installerId: 'master-x' },
          'Зал::Плинтус::м': { installerId: 'master-x' },
        },
      },
    });
    // Полы (смета договора, скидка 10%): 1000 × 0.9 = 900;
    // Плинтус (Д/с со своей скидкой 50%, договоровая не применяется): 200 × 0.5 = 100.
    expect(accrued.get('master-x')?.total).toBeCloseTo(1000, 6);
  });

  it('рублёвая скидка: договор — от итога сметы, Д/с — от итога работ Д/с', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: grades,
      formData: {
        contract: { discountType: 'AMOUNT', discountAmount: '250', discountPercent: '25' },
        workOrder: { taxPercent: '0', markupPercent: '0', gradeIncreasePercent: 0 },
        estimate: {
          snapshot: {
            total: 1000,
            rooms: [{ name: 'Зал', lines: [ROOM_LINE('Полы', 'м²', 10, 1000)] }],
          },
        },
        addendumSlotCount: 1,
        addendumSlots: [
          {
            // 100 руб. от итога Д/с 200 руб. → 50%
            discountType: 'AMOUNT',
            discountAmount: '100',
            snapshot: {
              total: 200,
              rooms: [{ name: 'Зал', lines: [ROOM_LINE('Плинтус', 'м', 4, 200)] }],
            },
            excludedSnapshot: null,
          },
        ],
        finalEstimateInstallerAssignments: {
          'Зал::Полы::м²': { installerId: 'master-x' },
          'Зал::Плинтус::м': { installerId: 'master-x' },
        },
      },
    });
    // Полы: 1000 − 250 = 750; Плинтус: 200 − 100 = 100.
    expect(accrued.get('master-x')?.total).toBeCloseTo(850, 6);
  });
});

describe('computeInstallerAccrual: непроводимые работы Д/с', () => {
  const grades = new Map<string, string>([
    ['master-a', '5 разряд'],
    ['master-c', '6 разряд'],
  ]);

  it('договор 1931р-5: непроводимые работы в Д/с набраны иначе, чем в смете договора, — всё равно исключаются', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '0' },
        workOrder: { taxPercent: '8', markupPercent: '43', gradeIncreasePercent: 10 },
        estimate: {
          snapshot: {
            rooms: [
              {
                name: 'Туалет',
                lines: [
                  ROOM_LINE('Перепайка стояков', 'шт', 2, 6400, 'est-custom:1792156879394_s3x7abf'),
                  ROOM_LINE(
                    'Штробление гнезда под розетку/выключатель одиночную',
                    'шт',
                    1.5,
                    3346.5,
                    'cmnyobku600ikc3l6yr9737wy',
                  ),
                  ROOM_LINE('Установка водонагревателя', 'шт', 1, 8280),
                ],
              },
            ],
          },
        },
        addendumSlotCount: 2,
        addendumSlots: [
          {
            // «дс на -»: работа набрана вручную, со строчной буквы
            snapshot: {
              rooms: [
                {
                  name: 'Туалет',
                  lines: [ROOM_LINE('Разводка водопроводных труб', 'точка', 4, 14_400)],
                },
              ],
            },
            excludedSnapshot: {
              rooms: [
                {
                  name: 'Туалет',
                  lines: [
                    ROOM_LINE(
                      'перепайка стояков',
                      'шт',
                      2,
                      6400,
                      'est-custom:1796809166037_0g5j3wq',
                    ),
                  ],
                },
              ],
            },
          },
          {
            // «дс 2 на -»: другое помещение и сокращённое имя
            snapshot: {
              rooms: [{ name: 'Помещение 1', lines: [ROOM_LINE('Монтаж пенала', 'шт', 1, 2500)] }],
            },
            excludedSnapshot: {
              rooms: [
                {
                  name: 'Помещение 1',
                  lines: [
                    ROOM_LINE(
                      'Штробление гнезда под розетку',
                      'шт',
                      1.5,
                      3346.5,
                      'est-custom:1796898798847_dgp7e1p',
                    ),
                  ],
                },
              ],
            },
          },
        ],
        finalEstimateInstallerAssignments: {
          'Туалет::Перепайка стояков::шт': { installerId: 'master-a' },
          'Туалет::Штробление гнезда под розетку/выключатель одиночную::шт': {
            installerId: 'master-a',
          },
          'Туалет::Установка водонагревателя::шт': { installerId: 'master-a' },
          'Туалет::Разводка водопроводных труб::точка': { installerId: 'master-c' },
        },
      },
    });

    // master-a: осталась одна позиция — 8280 × 0.92 × 0.57 × 1.05 = 4559.13
    expect(accrued.get('master-a')?.lineCount).toBe(1);
    expect(accrued.get('master-a')?.total).toBeCloseTo(4559.1336, 6);
    // master-c: 14 400 × 0.92 × 0.57 × 1.1 = 8306.50
    expect(accrued.get('master-c')?.lineCount).toBe(1);
    expect(accrued.get('master-c')?.total).toBeCloseTo(8306.496, 6);
  });

  it('товарное направление (ОДПЖ): непроводимые работы Д/с без точного ключа тоже исключаются из начислений', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.WINDOWS,
      productMarkupPercent: 33,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '0' },
        estimate: {
          snapshot: {
            rooms: [
              {
                name: 'Кухня',
                lines: [
                  ROOM_LINE('Демонтаж окна', 'шт', 2, 3000, 'item-dismantle'),
                  ROOM_LINE('Монтаж окна', 'шт', 2, 10_000, 'item-mount'),
                ],
              },
            ],
          },
        },
        addendumSlotCount: 1,
        addendumSlots: [
          {
            snapshot: {
              rooms: [{ name: 'Кухня', lines: [ROOM_LINE('Отделка откоса', 'м', 4, 4000)] }],
            },
            // Непроводимая работа набрана вручную: другой регистр имени.
            excludedSnapshot: {
              rooms: [
                {
                  name: 'Кухня',
                  lines: [ROOM_LINE('демонтаж окна', 'шт', 2, 3000, 'est-custom:1')],
                },
              ],
            },
          },
        ],
        finalEstimateInstallerAssignments: {
          'Кухня::Демонтаж окна::шт': { installerId: 'master-a' },
          'Кухня::Монтаж окна::шт': { installerId: 'master-a' },
          'Кухня::Отделка откоса::м': { installerId: 'master-c' },
        },
      },
    });

    // Наценка 33%: (10 000 + 4 000) × 0,67; демонтаж исключён.
    expect(accrued.get('master-a')).toMatchObject({ lineCount: 1 });
    expect(accrued.get('master-a')?.total).toBeCloseTo(6700, 6);
    expect(accrued.get('master-c')?.total).toBeCloseTo(2680, 6);
  });

  it('исключение без похожей строки уменьшает начисления на свою сумму: пропорционально, сначала смета договора', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '0' },
        workOrder: { taxPercent: '0', markupPercent: '0', gradeIncreasePercent: 0 },
        estimate: {
          snapshot: {
            rooms: [
              {
                name: 'Зал',
                lines: [ROOM_LINE('Полы', 'м²', 10, 1000), ROOM_LINE('Плинтус', 'м', 4, 200)],
              },
            ],
          },
        },
        addendumSlotCount: 1,
        addendumSlots: [
          {
            snapshot: { rooms: [{ name: 'Зал', lines: [ROOM_LINE('Потолок', 'м²', 5, 1000)] }] },
            excludedSnapshot: {
              rooms: [{ name: '—', lines: [ROOM_LINE('Уменьшение стоимости', '—', 1, 300)] }],
            },
          },
        ],
        finalEstimateInstallerAssignments: {
          'Зал::Полы::м²': { installerId: 'master-x' },
          'Зал::Плинтус::м': { installerId: 'master-y' },
          'Зал::Потолок::м²': { installerId: 'master-y' },
        },
      },
    });

    // Со сметы договора (1 200) снимается 300 → 75 % у каждой строки; работы Д/с не тронуты.
    expect(accrued.get('master-x')?.total).toBe(750);
    expect(accrued.get('master-y')?.total).toBe(1150);
  });

  it('исключение больше своей строки: остаток уменьшает договор, а не одноимённую работу в другом помещении', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '0' },
        workOrder: { taxPercent: '0', markupPercent: '0', gradeIncreasePercent: 0 },
        estimate: {
          snapshot: {
            rooms: [
              {
                name: 'Зал',
                lines: [ROOM_LINE('Полы', 'м²', 10, 1000), ROOM_LINE('Плинтус', 'м', 2, 100)],
              },
              { name: 'Кухня', lines: [ROOM_LINE('Полы', 'м²', 5, 500)] },
            ],
          },
        },
        addendumSlotCount: 1,
        addendumSlots: [
          {
            snapshot: null,
            excludedSnapshot: {
              rooms: [{ name: 'Зал', lines: [ROOM_LINE('Полы', 'м²', 15, 1500)] }],
            },
          },
        ],
        finalEstimateInstallerAssignments: {
          'Зал::Полы::м²': { installerId: 'master-x' },
          'Кухня::Полы::м²': { installerId: 'master-y' },
          'Зал::Плинтус::м': { installerId: 'master-y' },
        },
      },
    });

    // Полы в зале сняты целиком (1 000); остаток 500 — с остальных 600 сметы договора.
    expect(accrued.has('master-x')).toBe(false);
    expect(accrued.get('master-y')?.lineCount).toBe(2);
    expect(accrued.get('master-y')?.total).toBeCloseTo(100, 6);
  });

  it('непроводимая работа — та же позиция каталога под другим именем и в другом помещении: исключается по позиции', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      installerGradeById: grades,
      formData: {
        contract: { discountPercent: '0' },
        workOrder: { taxPercent: '0', markupPercent: '0', gradeIncreasePercent: 0 },
        estimate: {
          snapshot: {
            rooms: [
              {
                name: 'Зал',
                lines: [
                  ROOM_LINE('Оклейка обоями (флизелин)', 'м²', 20, 6000, 'item-wallpaper'),
                  ROOM_LINE('Окраска стен', 'м²', 10, 2500, 'item-paint'),
                ],
              },
            ],
          },
        },
        addendumSlotCount: 1,
        addendumSlots: [
          {
            snapshot: null,
            excludedSnapshot: {
              rooms: [
                { name: 'Кухня', lines: [ROOM_LINE('Обои', 'м²', 20, 6000, 'item-wallpaper')] },
              ],
            },
          },
        ],
        finalEstimateInstallerAssignments: {
          'Зал::Оклейка обоями (флизелин)::м²': { installerId: 'master-x' },
          'Зал::Окраска стен::м²': { installerId: 'master-y' },
        },
      },
    });

    expect(accrued.has('master-x')).toBe(false);
    expect(accrued.get('master-y')?.total).toBe(2500);
  });
});

describe('computeInstallerAccrual: углы потолков', () => {
  const CEILINGS = ContractDocumentPackageKind.CEILINGS;
  const noGrades = new Map<string, string>();

  /** Строка «Доп.» потолка спецификации: для «Углы» qty — число углов. */
  const extra = (name: string, qty: string) => ({ name, qty, unit: 'шт', unitPrice: '170' });
  const spec = (...extrasPerCeiling: Array<Array<ReturnType<typeof extra>>>) => ({
    ceilings: extrasPerCeiling.map((extras) => ({ extras })),
  });

  it('договор 3742п-7: смета × наценка + углы по цене настройки — как итог заказ-наряда мастера', () => {
    const rooms = [
      {
        name: 'Комната',
        lines: [ROOM_LINE('Установка багета разделителя', 'п.м.', 1.27, 508)],
      },
      {
        name: 'Комната',
        lines: [
          ROOM_LINE('Монтаж потолка на ПВХ-профиль', 'м²', 17.03, 6386.25),
          ROOM_LINE('Установка точечных светильников по прямой', 'шт', 10, 5250),
          ROOM_LINE('Разводка дополнительной линии подсветки', 'точка', 10, 2250),
          ROOM_LINE('Установка закладной', 'п.м.', 1.27, 666.75),
          ROOM_LINE('Установка окантовочной ленты', 'п.м.', 17.5, 1050),
          ROOM_LINE('Обвод труб', 'шт', 4, 1320),
        ],
      },
      {
        name: 'Помещение 2',
        lines: [
          ROOM_LINE('Монтаж потолка на ПВХ-профиль', 'м²', 7.69, 2883.75),
          ROOM_LINE('Установка точечных светильников по прямой', 'шт', 4, 2100),
          ROOM_LINE('Установка окантовочной ленты', 'п.м.', 15, 900),
          ROOM_LINE('Разводка дополнительной линии подсветки', 'точка', 4, 900),
        ],
      },
    ];
    const accrued = computeInstallerAccrual({
      kind: CEILINGS,
      productMarkupPercent: 43,
      ceilingsCornerPrice: 60,
      installerGradeById: noGrades,
      formData: {
        contract: { discountPercent: '' },
        estimate: { snapshot: { rooms } },
        ceilingsSpecification: spec([extra('Углы', '5'), extra('Углы', '6'), extra('Брус', '2')]),
        finalEstimateInstallerAssignments: {
          ...Object.fromEntries(
            rooms.flatMap((room) =>
              room.lines.map((line) => [
                `${room.name}::${line.name}::${line.unit}`,
                { installerId: 'master-t' },
              ]),
            ),
          ),
          'ceilings-corners::Комната': { installerId: 'master-t' },
        },
      },
    });

    // Смета 24 214,75 × (1 − 43%) = 13 802,4075 + углы (5 + 6) × 60 = 660 → 14 462,4075;
    // позиций: 11 строк сметы + 1 строка углов.
    expect(accrued.size).toBe(1);
    expect(accrued.get('master-t')?.total).toBeCloseTo(14462.4075, 6);
    expect(accrued.get('master-t')?.lineCount).toBe(12);
  });

  it('i-й потолок ↔ i-е помещение сметы по алфавиту; лишние потолки — в последнее помещение', () => {
    const accrued = computeInstallerAccrual({
      kind: CEILINGS,
      productMarkupPercent: 43,
      ceilingsCornerPrice: 100,
      installerGradeById: noGrades,
      formData: {
        // В смете спальня идёт первой, но помещения заказ-наряда — по алфавиту: Кухня, Спальня.
        contract: { discountPercent: '50' },
        estimate: {
          snapshot: {
            rooms: [
              { name: 'Спальня', lines: [ROOM_LINE('Полы', 'м²', 10, 1000)] },
              { name: 'Кухня', lines: [ROOM_LINE('Плитка', 'шт', 10, 1000)] },
            ],
          },
        },
        ceilingsSpecification: spec(
          [extra('Углы', '2')],
          [extra('Углы', '3')],
          [extra('Углы', '4')],
        ),
        finalEstimateInstallerAssignments: {
          'Кухня::Плитка::шт': { installerId: 'master-a' },
          'ceilings-corners::Кухня': { installerId: 'master-a' },
          'ceilings-corners::Спальня': { installerId: 'master-b' },
        },
      },
    });

    // master-a: плитка 1000 × (1 − 50%) × (1 − 43%) = 285 + углы 1-го потолка 2 × 100;
    // master-b: углы 2-го потолка 3 × 100 + лишний 3-й потолок 4 × 100.
    expect(accrued.get('master-a')?.total).toBeCloseTo(485, 6);
    expect(accrued.get('master-a')?.lineCount).toBe(2);
    expect(accrued.get('master-b')).toEqual({ installerId: 'master-b', total: 700, lineCount: 1 });
  });

  it('потолок без углов сохраняет нумерацию: 3-й потолок → 3-е помещение', () => {
    const accrued = computeInstallerAccrual({
      kind: CEILINGS,
      productMarkupPercent: 43,
      ceilingsCornerPrice: 60,
      installerGradeById: noGrades,
      formData: {
        contract: { discountPercent: '' },
        estimate: {
          snapshot: {
            rooms: [
              { name: 'Кухня', lines: [ROOM_LINE('Монтаж', 'м²', 1, 100)] },
              { name: 'Зал', lines: [ROOM_LINE('Монтаж', 'м²', 1, 100)] },
              { name: 'Санузел', lines: [ROOM_LINE('Монтаж', 'м²', 1, 100)] },
            ],
          },
        },
        ceilingsSpecification: spec(
          [extra('Углы', '1')],
          [extra('Углы', '0')],
          [extra('Углы', '5')],
        ),
        // По алфавиту: Зал, Кухня, Санузел — углы 3-го потолка попадают в санузел.
        finalEstimateInstallerAssignments: {
          'ceilings-corners::Санузел': { installerId: 'master-x' },
        },
      },
    });

    expect(accrued.get('master-x')).toEqual({ installerId: 'master-x', total: 300, lineCount: 1 });
  });

  it('без помещений сметы — блок «Доп. работы»', () => {
    const accrued = computeInstallerAccrual({
      kind: CEILINGS,
      productMarkupPercent: 43,
      ceilingsCornerPrice: 60,
      installerGradeById: noGrades,
      formData: {
        contract: { discountPercent: '' },
        ceilingsSpecification: spec([extra('Углы', '4')]),
        finalEstimateInstallerAssignments: {
          'ceilings-corners::Доп. работы': { installerId: 'master-x' },
        },
      },
    });

    expect(accrued.get('master-x')).toEqual({ installerId: 'master-x', total: 240, lineCount: 1 });
  });

  it('«Углы» — без учёта регистра и пробелов; количество «5,5» и «1 200»; другие строки не считаются', () => {
    const accrued = computeInstallerAccrual({
      kind: CEILINGS,
      productMarkupPercent: 43,
      ceilingsCornerPrice: 2,
      installerGradeById: noGrades,
      formData: {
        contract: { discountPercent: '' },
        ceilingsSpecification: spec([
          extra(' УГЛЫ ', '5,5'),
          extra('Углы', '1 200'),
          extra('Угол', '100'),
        ]),
        finalEstimateInstallerAssignments: {
          'ceilings-corners::Доп. работы': { installerId: 'master-x' },
        },
      },
    });

    // (5,5 + 1200) × 2
    expect(accrued.get('master-x')?.total).toBeCloseTo(2411, 6);
  });

  it('цена угла не задана или нулевая — углы не начисляются', () => {
    for (const ceilingsCornerPrice of [undefined, null, 0]) {
      const accrued = computeInstallerAccrual({
        kind: CEILINGS,
        productMarkupPercent: 43,
        ceilingsCornerPrice,
        installerGradeById: noGrades,
        formData: {
          contract: { discountPercent: '' },
          estimate: {
            snapshot: { rooms: [{ name: 'Зал', lines: [ROOM_LINE('Монтаж', 'м²', 1, 1000)] }] },
          },
          ceilingsSpecification: spec([extra('Углы', '4')]),
          finalEstimateInstallerAssignments: {
            'Зал::Монтаж::м²': { installerId: 'master-a' },
            'ceilings-corners::Зал': { installerId: 'master-a' },
          },
        },
      });
      // Только строка сметы: 1000 × (1 − 43%).
      expect(accrued.get('master-a')?.lineCount).toBe(1);
      expect(accrued.get('master-a')?.total).toBeCloseTo(570, 6);
    }
  });

  it('не товарное направление — углы не начисляются даже при заданной цене', () => {
    const accrued = computeInstallerAccrual({
      kind: ContractDocumentPackageKind.REPAIR,
      ceilingsCornerPrice: 60,
      installerGradeById: noGrades,
      formData: {
        contract: { discountPercent: '' },
        ceilingsSpecification: spec([extra('Углы', '4')]),
        finalEstimateInstallerAssignments: {
          'ceilings-corners::Доп. работы': { installerId: 'master-x' },
        },
      },
    });

    expect(accrued.size).toBe(0);
  });

  it('углы без назначенного мастера никому не начисляются', () => {
    const accrued = computeInstallerAccrual({
      kind: CEILINGS,
      productMarkupPercent: 43,
      ceilingsCornerPrice: 60,
      installerGradeById: noGrades,
      formData: {
        contract: { discountPercent: '' },
        estimate: {
          snapshot: { rooms: [{ name: 'Зал', lines: [ROOM_LINE('Монтаж', 'м²', 1, 1000)] }] },
        },
        ceilingsSpecification: spec([extra('Углы', '2')], [extra('Углы', '3')]),
        finalEstimateInstallerAssignments: {
          'Зал::Монтаж::м²': { installerId: 'master-a' },
          'ceilings-corners::Зал': { installerId: '' },
        },
      },
    });

    expect(accrued.size).toBe(1);
    expect(accrued.get('master-a')?.lineCount).toBe(1);
    expect(accrued.get('master-a')?.total).toBeCloseTo(570, 6);
  });
});

describe('computePackageWorkOrderDistribution', () => {
  const estimate = (lines: Array<ReturnType<typeof ROOM_LINE>>) => ({
    estimate: { snapshot: { rooms: [{ name: 'Зал', lines }] } },
  });

  it('все позиции назначены мастерам — full', () => {
    expect(
      computePackageWorkOrderDistribution({
        ...estimate([ROOM_LINE('Полы', 'м²', 10, 1000), ROOM_LINE('Плинтус', 'м', 4, 200)]),
        finalEstimateInstallerAssignments: {
          'Зал::Полы::м²': { installerId: 'master-a' },
          'Зал::Плинтус::м': { installerId: 'master-b' },
        },
      }),
    ).toEqual({ status: 'full', totalRows: 2, assignedRows: 2 });
  });

  it('часть позиций назначена — partial; пустой id мастера — не назначение', () => {
    expect(
      computePackageWorkOrderDistribution({
        ...estimate([ROOM_LINE('Полы', 'м²', 10, 1000), ROOM_LINE('Плинтус', 'м', 4, 200)]),
        finalEstimateInstallerAssignments: {
          'Зал::Полы::м²': { installerId: 'master-a' },
          'Зал::Плинтус::м': { installerId: '  ' },
        },
      }),
    ).toEqual({ status: 'partial', totalRows: 2, assignedRows: 1 });
  });

  it('без назначений или без позиций в заказ-наряде — null', () => {
    expect(
      computePackageWorkOrderDistribution(estimate([ROOM_LINE('Полы', 'м²', 10, 1000)])),
    ).toEqual({ status: null, totalRows: 1, assignedRows: 0 });
    expect(computePackageWorkOrderDistribution(null)).toEqual({
      status: null,
      totalRows: 0,
      assignedRows: 0,
    });
  });

  it('строки «Углы» потолков не считаются позициями сметы — как на фронтенде', () => {
    const info = computePackageWorkOrderDistribution({
      ...estimate([ROOM_LINE('Монтаж потолка', 'м²', 17.03, 6386.25)]),
      ceilingsSpecification: { ceilings: [{ extras: [{ name: 'Углы', qty: '11' }] }] },
      finalEstimateInstallerAssignments: {
        'Зал::Монтаж потолка::м²': { installerId: 'master-a' },
      },
    });

    expect(info).toEqual({ status: 'full', totalRows: 1, assignedRows: 1 });
  });
});
