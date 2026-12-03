/** Оклады по сотрудникам: способ деления на дневные доли — в значении периода, в истории и в запросе сохранения. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import {
  type SalaryEmployeeSalaryEntry,
  type SalaryEmployeeSalaryPeriodInput,
  saveSalaryEmployeePeriods,
} from '@/shared/api/accounting/admin-salary';

import { EmployeePeriodsSection } from './EmployeePeriodsSection';

jest.mock('@/shared/api/accounting/admin-salary', () => ({
  ...jest.requireActual('@/shared/api/accounting/admin-salary'),
  saveSalaryEmployeePeriods: jest.fn(() => Promise.resolve({})),
}));

// Стили-модули в jest не транслируются: достаточно имён классов
function mockStyle() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}
jest.mock('./SalaryPage.module.css', mockStyle);
jest.mock('./periods/EffectivePeriods.module.css', mockStyle);
jest.mock('@/shared/ui/Modal', () => ({
  Modal: ({ children, title }: { children: ReactNode; title: ReactNode }) => (
    <section role="dialog" aria-label={typeof title === 'string' ? title : undefined}>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));
jest.mock('@/shared/ui/ConfirmModal', () => ({ ConfirmModal: () => null }));

const mockedSave = saveSalaryEmployeePeriods as jest.Mock;
const entry: SalaryEmployeeSalaryEntry = {
  userId: 'u1',
  userName: 'Иван Иванов',
  periods: [
    { id: 'p1', dateFrom: null, dateTo: null, monthlySalary: 46000, dayBasis: 'CALENDAR_DAYS' },
  ],
};

// Подписи полей ищем по началу текста: label способа деления содержит ещё варианты селекта и подсказку
const BASIS_LABEL = /Дневная доля оклада/;
const SALARY_LABEL = /Месячный оклад/;

function renderSection(value: SalaryEmployeeSalaryEntry) {
  render(
    <EmployeePeriodsSection
      kind="salary"
      entries={[value]}
      users={[]}
      busy={false}
      onChanged={jest.fn().mockResolvedValue(undefined)}
      onError={jest.fn()}
      onNotice={jest.fn()}
    />
  );
}

/** Периоды, с которыми сохранили: [userId, periods] единственного вызова. */
function savedPeriods(): [string, SalaryEmployeeSalaryPeriodInput[]] {
  return mockedSave.mock.calls[0] as unknown as [string, SalaryEmployeeSalaryPeriodInput[]];
}

beforeEach(() => {
  mockedSave.mockClear();
});

describe('EmployeePeriodsSection — способ деления оклада на дневные доли', () => {
  it('новый период наследует действующий способ деления; выбранный способ уходит в запрос', async () => {
    renderSection(entry);

    // Строка сотрудника: сумма и способ деления периода, действующего на сегодня
    expect(screen.getByText(/сейчас: .* \/ мес · по календарным дням/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '+ Добавить период оклада' }));
    const dialog = within(screen.getByRole('dialog'));
    const basis = dialog.getByLabelText(BASIS_LABEL) as HTMLSelectElement;
    expect(basis.value).toBe('CALENDAR_DAYS');

    fireEvent.change(dialog.getByLabelText(SALARY_LABEL), { target: { value: '50000' } });
    fireEvent.change(basis, { target: { value: 'WORK_DAYS' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Применить' }));

    await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1));
    const [userId, periods] = savedPeriods();
    expect(userId).toBe('u1');
    expect(periods.find((period) => period.dayBasis === 'WORK_DAYS')).toMatchObject({
      monthlySalary: 50000,
      dateTo: null,
      // Новый период — «с сегодняшнего дня»; точная дата не важна
      dateFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    // Прежний период обрезан накануне и сохраняет свой способ деления
    expect(periods.find((period) => period.id === 'p1')).toMatchObject({
      monthlySalary: 46000,
      dayBasis: 'CALENDAR_DAYS',
    });
  });

  it('история показывает способ деления периода; правка подставляет его и сохраняет изменение', async () => {
    renderSection({ ...entry, periods: [{ ...entry.periods[0]!, dayBasis: 'WORK_DAYS' }] });

    fireEvent.click(screen.getByRole('button', { name: 'История (1)' }));
    // Способ деления виден и в строке сотрудника, и в истории периодов
    expect(screen.getAllByText(/46\s000 .* \/ мес · по рабочим дням графика/)).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    const dialog = within(screen.getByRole('dialog'));
    expect((dialog.getByLabelText(BASIS_LABEL) as HTMLSelectElement).value).toBe('WORK_DAYS');
    expect((dialog.getByLabelText(SALARY_LABEL) as HTMLInputElement).value).toBe('46000');

    // Правка периода «с начала учёта» открывается с датой начала «сегодня» (как у всех периодов);
    // очищаем её, чтобы период остался бессрочным
    fireEvent.change(dialog.getByLabelText(/Начало действия/), { target: { value: '' } });
    fireEvent.change(dialog.getByLabelText(BASIS_LABEL), { target: { value: 'CALENDAR_DAYS' } });
    // Бессрочный период покрывает прошедшие дни: смена способа их пересчитает
    fireEvent.click(dialog.getByRole('button', { name: 'Сохранить и пересчитать' }));

    await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1));
    // Модалка заменяет период новым (без id) — прежний удаляется, создаётся период с теми же границами
    expect(savedPeriods()[1]).toEqual([
      { dateFrom: null, dateTo: null, monthlySalary: 46000, dayBasis: 'CALENDAR_DAYS' },
    ]);
  });
});
