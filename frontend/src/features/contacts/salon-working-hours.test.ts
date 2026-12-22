import {
  type TemporaryWorkingHoursFormRow,
  toTemporaryWorkingHoursInput,
  toWorkingHoursInput,
  validateTemporaryWorkingHours,
} from './salon-working-hours';

function row(patch: Partial<TemporaryWorkingHoursFormRow> = {}): TemporaryWorkingHoursFormRow {
  return {
    key: 'row',
    title: '',
    dateFrom: '',
    dateTo: '',
    weekdays: '',
    saturday: '',
    sunday: '',
    ...patch,
  };
}

describe('toWorkingHoursInput', () => {
  it('пустые строки становятся null, заполненные — без пробелов по краям', () => {
    expect(
      toWorkingHoursInput({ weekdays: ' пн-пт: 10-20 ', saturday: '', sunday: '   ' })
    ).toEqual({ weekdays: 'пн-пт: 10-20', saturday: null, sunday: null });
  });
});

describe('toTemporaryWorkingHoursInput', () => {
  it('заполненная строка — с поводом и периодом, пустые поля — null', () => {
    expect(
      toTemporaryWorkingHoursInput([
        row({ title: ' Отпуск ', dateFrom: '2027-06-01', weekdays: 'пн-пт: 10-14' }),
      ])
    ).toEqual([
      {
        title: 'Отпуск',
        dateFrom: '2027-06-01',
        dateTo: null,
        weekdays: 'пн-пт: 10-14',
        saturday: null,
        sunday: null,
      },
    ]);
  });

  it('совсем пустая строка списка в запрос не попадает', () => {
    expect(
      toTemporaryWorkingHoursInput([row({ title: 'Отпуск' }), row({ weekdays: '   ' })])
    ).toEqual([
      {
        title: 'Отпуск',
        dateFrom: null,
        dateTo: null,
        weekdays: null,
        saturday: null,
        sunday: null,
      },
    ]);
  });
});

describe('validateTemporaryWorkingHours', () => {
  it('начало позже окончания — ошибка с номером строки', () => {
    const rows = [
      row({ dateFrom: '2027-06-01', dateTo: '2027-06-08' }),
      row({ dateFrom: '2027-06-10', dateTo: '2027-06-01' }),
    ];

    expect(validateTemporaryWorkingHours(rows)).toBe(
      'Во временном режиме 2 дата начала периода позже даты окончания'
    );
  });

  it('корректный период, одна граница или пустые даты — без ошибки', () => {
    expect(
      validateTemporaryWorkingHours([
        row({ dateFrom: '2027-06-01', dateTo: '2027-06-01' }),
        row({ dateFrom: '2027-06-01' }),
        row({ dateTo: '2027-06-08' }),
        row(),
      ])
    ).toBeNull();
  });
});
