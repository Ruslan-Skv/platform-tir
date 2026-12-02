/** Общие параметры: форма ↔ значения периода и описание изменений для истории. */
import type { SalaryGlobalParamsValues } from '@/shared/api/accounting/admin-salary';
import { SALARY_GLOBAL_PARAM_KEYS } from '@/shared/api/accounting/admin-salary';

import {
  describeGlobalParamsDiff,
  globalParamsFormFromValues,
  globalParamsValuesFromForm,
  pickGlobalParamFields,
} from './GlobalParamsFields';

// Стили-модули в jest не транслируются: достаточно имён классов
jest.mock(
  './SalaryPage.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);

const values: SalaryGlobalParamsValues = {
  taxPercent: 8,
  workModeEnforced: false,
  workModePenaltyRub: 50,
  autoCloseEnforced: false,
  autoClosePenaltyRub: 50,
  cashQrBonusEnforced: true,
  cashQrBonusPercent: 0.5,
  truancyEnforced: false,
  salesBonusFirstPlace: 0,
  salesBonusSecondPlace: 0,
  salesBonusThirdPlace: 0,
  salesBonusMinSales: 0,
  materialsManagerPercent: 3,
  materialsVsPercent: 2,
  materialsTaxEnforced: false,
};

describe('форма общих параметров', () => {
  it('значения периода проходят через форму без потерь (включая «Материалы»)', () => {
    const form = globalParamsFormFromValues(values);
    expect(form).toMatchObject({
      materialsManagerPercent: '3',
      materialsVsPercent: '2',
      materialsTaxEnforced: false,
    });
    expect(globalParamsValuesFromForm(form)).toEqual(values);
  });

  it('поля формы покрывают все ключи, которые запрос отправляет в API', () => {
    // Иначе поле выпало бы из сравнения периодов и форма молча отправляла бы не всё
    const formKeys = Object.keys(pickGlobalParamFields(globalParamsFormFromValues(values))).sort();
    expect(formKeys).toEqual([...SALARY_GLOBAL_PARAM_KEYS].sort());
  });

  it('не число в ставке «Материалов» — значения не собираются', () => {
    const form = { ...globalParamsFormFromValues(values), materialsVsPercent: 'два' };
    expect(globalParamsValuesFromForm(form)).toBeNull();
    expect(globalParamsValuesFromForm({ ...form, materialsVsPercent: '-1' })).toBeNull();
  });

  it('запятая в поле читается как десятичный разделитель', () => {
    const form = { ...globalParamsFormFromValues(values), materialsManagerPercent: '2,5' };
    expect(globalParamsValuesFromForm(form)?.materialsManagerPercent).toBe(2.5);
  });
});

describe('describeGlobalParamsDiff — изменения для истории периодов', () => {
  it('перечисляет изменившиеся ставки и чекбокс налога «Материалов»', () => {
    expect(
      describeGlobalParamsDiff(
        {
          ...values,
          materialsManagerPercent: 0,
          materialsVsPercent: 1,
          materialsTaxEnforced: true,
        },
        {
          ...values,
          materialsManagerPercent: 3,
          materialsVsPercent: 1,
          materialsTaxEnforced: false,
        }
      )
    ).toEqual([
      '% менеджера «Материалы»: 0% → 3%',
      'налог на «Материалы»: удерживается → не удерживается',
    ]);
  });

  it('без изменений — пусто', () => {
    expect(describeGlobalParamsDiff(values, values)).toEqual([]);
  });
});
