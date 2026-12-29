import { buildReSignedFormData } from './contract-conclusion-resign';
import { revertContractConclusionForm } from './contract-conclusion-revert';

const CONCLUDED_AT = '2026-12-25T08:15:39.999Z';
const FROZEN_AT = '2026-12-25T08:15:45.215Z';
const NOW = new Date('2026-12-29T09:00:00.000Z');

/** Договор, подписанный 25.12: смета из расчёта est_main, Д/с №1 подписан и оплачен, №2 открыт. */
function signedForm(): Record<string, unknown> {
  return {
    contract: {
      number: '3742п-11',
      date: '25.12.2026',
      totalAmount: '21336',
      totalAmountWords: 'двадцать одна тысяча триста тридцать шесть',
      recommendedPrepayment: '14935',
      discountType: 'PERCENT',
      discountPercent: '',
      discountAmount: '',
      workPeriod: '50',
    },
    contractConcludedAt: CONCLUDED_AT,
    contractPaidAt: '',
    estimateFrozenAt: FROZEN_AT,
    estimate: {
      selectedPresetIds: ['est_main'],
      notes: 'Объединённая смета (1 расч.): 10 513',
      snapshot: { rooms: [{ name: 'Помещение 1', total: 10512.6 }], total: 10512.6 },
    },
    addendumDocumentDates: ['26.12.2026', '', '', '', ''],
    addendumSlots: [
      {
        status: 'PAID',
        signedAt: '2026-12-26T10:00:00.000Z',
        paidAt: '2026-12-26T12:00:00.000Z',
        selectedPresetIds: ['est_add'],
        snapshot: { rooms: [{ name: 'Помещение 1', total: 820 }], total: 820 },
        notes: 'д/с 1',
      },
      { status: 'OPEN', selectedPresetIds: [], snapshot: null, notes: '' },
      { status: 'OPEN' },
      { status: 'OPEN' },
      { status: 'OPEN' },
    ],
    customer: { type: 'PERSON', fullName: 'Фомина Наталья Викторовна' },
    object: { objectAddress: 'Г.Мурманск ул З.Космодемьянской 26-41' },
  };
}

type CurrentForm = Record<string, unknown>;

/** Форма после отмены подписания и открытия договора «в работе»: смета пересчитана, Д/с открыты. */
function revertedForm(
  overrides: {
    estimate?: unknown;
    addendumSlots?: unknown;
    addendumDocumentDates?: unknown;
  } = {},
): CurrentForm {
  const reverted = revertContractConclusionForm(signedForm());
  return {
    ...reverted,
    // Открытие договора «в работе»: смета и суммы пересчитались из изменившегося расчёта.
    estimate:
      overrides.estimate ??
      ({
        ...(reverted.estimate as Record<string, unknown>),
        snapshot: { rooms: [{ name: 'Помещение 1', total: 11000 }], total: 11000 },
      } as unknown),
    contract: { ...(reverted.contract as Record<string, unknown>), totalAmount: '22000' },
    addendumSlots: overrides.addendumSlots ?? reverted.addendumSlots,
    addendumDocumentDates: overrides.addendumDocumentDates ?? reverted.addendumDocumentDates,
  };
}

describe('buildReSignedFormData — повторное подписание после отмены', () => {
  it('возвращает дату заключения, отметку оплаты и фиксацию сметы из подписанного снимка', () => {
    const current = revertedForm();

    const result = buildReSignedFormData(current, signedForm(), { now: NOW });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.formData.contractConcludedAt).toBe(CONCLUDED_AT);
    expect(result.formData.contractPaidAt).toBe('');
    expect(result.formData.estimateFrozenAt).toBe(FROZEN_AT);
    expect(result.restored).toContain('contractConcludedAt');
  });

  it('правки, внесённые после отмены, сохраняются', () => {
    const current: CurrentForm = {
      ...revertedForm(),
      _linkedCrmCustomerId: 'cm_customer_1',
      customer: {
        type: 'PERSON',
        fullName: 'Фомина Наталья Викторовна',
        phone: '8(902)-130-26-05',
      },
    };

    const result = buildReSignedFormData(current, signedForm());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.formData._linkedCrmCustomerId).toBe('cm_customer_1');
    expect(result.formData.customer).toEqual(current.customer);
    expect(result.formData.object).toEqual(signedForm().object);
  });

  it('при тех же расчётах смета и суммы договора возвращаются как подписаны', () => {
    const result = buildReSignedFormData(revertedForm(), signedForm());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.formData.estimate).toEqual(signedForm().estimate);
    expect(result.restored).toContain('estimate');
    const contract = result.formData.contract as Record<string, unknown>;
    expect(contract.totalAmount).toBe('21336');
    expect(contract.totalAmountWords).toBe('двадцать одна тысяча триста тридцать шесть');
    // Порядок расчётов в списке на сравнение не влияет.
    expect(contract.number).toBe('3742п-11');
    expect(contract.date).toBe('25.12.2026');
  });

  it('переприкреплённая смета остаётся новой — её подписывают и фиксируют заново', () => {
    const current = revertedForm({
      estimate: { selectedPresetIds: ['est_other'], snapshot: { total: 33000 }, notes: 'новая' },
    });

    const result = buildReSignedFormData(current, signedForm());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.formData.estimate).toEqual(current.estimate);
    expect(result.restored).not.toContain('estimate');
    // Суммы договора — пересчитанные из новой сметы.
    expect((result.formData.contract as Record<string, unknown>).totalAmount).toBe('22000');
    // Фиксация ставится: подписанный договор больше не пересобирается из расчётов.
    expect(result.formData.estimateFrozenAt).toBe(FROZEN_AT);
  });

  it('подписанные и оплаченные Д/с без правок возвращают подписание и оплату с прежними датами', () => {
    const result = buildReSignedFormData(revertedForm(), signedForm());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.formData.addendumSlots).toEqual(signedForm().addendumSlots);
    expect(result.restored).toContain('addendumSlots[0].status=PAID');
  });

  it('правленое после отмены Д/с остаётся открытым, остальные возвращаются', () => {
    const slots = revertedForm().addendumSlots as unknown as Record<string, unknown>[];
    const current = revertedForm({
      addendumSlots: [
        { ...slots[0], notes: 'гарпун, брус' },
        slots[1],
        slots[2],
        slots[3],
        slots[4],
      ],
    });

    const result = buildReSignedFormData(current, signedForm());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.formData.addendumSlots).toEqual(current.addendumSlots);
    expect(result.restored).not.toContain('addendumSlots[0].status=PAID');
  });

  it('у Д/с с изменённой датой документа подписание не возвращается', () => {
    const current = revertedForm({ addendumDocumentDates: ['29.12.2026', '', '', '', ''] });

    const result = buildReSignedFormData(current, signedForm());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.formData.addendumSlots).toEqual(current.addendumSlots);
  });

  it('изменённая после отмены дата заключения — отказ с прежней датой в тексте', () => {
    const current = revertedForm();
    current.contract = { ...(current.contract as Record<string, unknown>), date: '29.12.2026' };

    const result = buildReSignedFormData(current, signedForm());

    expect(result).toEqual({
      ok: false,
      error:
        'Дата заключения изменена после отмены подписания. Верните прежнюю дату («25.12.2026») ' +
        'на вкладке «Данные» или подпишите договор обычным способом.',
    });
  });

  it('в снимке без фиксации сметы (подписан до появления фиксации) ставится текущее время', () => {
    const signed = signedForm();
    delete signed.estimateFrozenAt;

    const result = buildReSignedFormData(revertedForm(), signed, { now: NOW });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.formData.estimateFrozenAt).toBe(NOW.toISOString());
  });

  it('порядок ключей в содержимом Д/с на сравнение не влияет', () => {
    const signed = signedForm();
    const [first, ...rest] = signed.addendumSlots as Record<string, unknown>[];
    signed.addendumSlots = [
      {
        notes: 'д/с 1',
        snapshot: first.snapshot,
        selectedPresetIds: ['est_add'],
        paidAt: first.paidAt,
        signedAt: first.signedAt,
        status: 'PAID',
      },
      ...rest,
    ];

    const result = buildReSignedFormData(revertedForm(), signed);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.restored).toContain('addendumSlots[0].status=PAID');
  });

  it('не изменяет исходную форму и снимок', () => {
    const current = revertedForm();
    const signed = signedForm();
    const before = JSON.stringify({ current, signed });

    buildReSignedFormData(current, signed);

    expect(JSON.stringify({ current, signed })).toBe(before);
  });

  it('нет данных формы или снимка — отказ', () => {
    expect(buildReSignedFormData(null, signedForm())).toMatchObject({ ok: false });
    expect(buildReSignedFormData(revertedForm(), null)).toMatchObject({ ok: false });
  });
});
