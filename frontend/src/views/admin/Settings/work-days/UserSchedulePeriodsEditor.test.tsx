/** Редактор периодов индивидуального графика: список, добавление «с даты», конфликты, удаление с подтверждением. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type {
  WorkDaySchedulePeriod,
  WorkDaySchedulePeriodInput,
} from '@/shared/api/crm/admin-work-days';

import { UserSchedulePeriodsEditor } from './UserSchedulePeriodsEditor';

// Стили-модули в jest не транслируются: достаточно имён классов
// (служебные ключи interop вроде __esModule не подменяем).
jest.mock(
  './UserSchedulePeriodsEditor.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);
jest.mock(
  './WeeklyScheduleEditor.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);
// Модалка подтверждения (headlessui, portal) — простая обёртка, чтобы проверять содержимое
jest.mock('@/shared/ui/ConfirmModal', () => ({
  ConfirmModal: ({
    isOpen,
    title,
    message,
    confirmText,
    onConfirm,
    onClose,
  }: {
    isOpen: boolean;
    title?: string;
    message: string;
    confirmText?: string;
    onConfirm: () => void;
    onClose: () => void;
  }) =>
    isOpen ? (
      <section role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <p>{message}</p>
        <button type="button" onClick={onConfirm}>
          {confirmText}
        </button>
        <button type="button" onClick={onClose}>
          Закрыть
        </button>
      </section>
    ) : null,
}));

const weekly = (startTime: string) =>
  Object.fromEntries(
    ['1', '2', '3', '4', '5', '6', '7'].map((key) => [
      key,
      { enabled: key !== '6' && key !== '7', startTime, endTime: '18:00', gracePeriodMinutes: 10 },
    ])
  );

const period = (
  id: string,
  dateFrom: string | null,
  dateTo: string | null,
  startTime: string
): WorkDaySchedulePeriod => ({ id, dateFrom, dateTo, weeklySchedule: weekly(startTime) });

const TODAY = '2026-12-15';

type SaveFn = ReturnType<typeof makeSaveFn>;

function makeSaveFn() {
  return jest.fn((_periods: WorkDaySchedulePeriodInput[]) => Promise.resolve());
}

function renderEditor(
  {
    periods,
    onSave = makeSaveFn(),
    currentWeekly = null,
    officeName = 'Главный',
  }: {
    periods: WorkDaySchedulePeriod[];
    onSave?: SaveFn;
    currentWeekly?: ReturnType<typeof weekly> | null;
    officeName?: string | null;
  } = { periods: [] }
) {
  const onFormOpenChange = jest.fn();
  render(
    <UserSchedulePeriodsEditor
      periods={periods}
      currentWeekly={currentWeekly}
      officeName={officeName}
      busy={false}
      onSave={onSave}
      onFormOpenChange={onFormOpenChange}
    />
  );
  return { onSave, onFormOpenChange };
}

const inputDates = (calls: jest.Mock) =>
  calls.mock.calls.map((call) =>
    (call[0] as WorkDaySchedulePeriodInput[]).map((period) => [period.dateFrom, period.dateTo])
  );

describe('UserSchedulePeriodsEditor', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(`${TODAY}T10:00:00.000Z`));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('показывает периоды с их статусом и график офиса, когда сегодня свой период не действует', () => {
    renderEditor({
      periods: [
        period('a', '2026-11-01', '2026-11-30', '09:00'),
        period('b', '2026-12-20', null, '10:00'),
      ],
      currentWeekly: weekly('08:00'),
    });

    expect(screen.getByText('с 01.11.2026 по 30.11.2026')).toBeInTheDocument();
    expect(screen.getByText('истёк')).toBeInTheDocument();
    expect(screen.getByText('с 20.12.2026 · бессрочно')).toBeInTheDocument();
    expect(screen.getByText('будущий')).toBeInTheDocument();
    expect(
      screen.getByText(/Сейчас — график офиса «Главный»: Пн–Пт 08:00–18:00/)
    ).toBeInTheDocument();
  });

  it('показывает действующий период и предупреждает, что открытая форма разворачивает карточку', () => {
    const { onFormOpenChange } = renderEditor({
      periods: [period('a', '2026-12-01', null, '10:00')],
    });

    expect(screen.getByText('действует')).toBeInTheDocument();
    expect(screen.queryByText(/Сейчас — график офиса/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '+ Добавить период' }));
    expect(onFormOpenChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(onFormOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('добавляет график с даты: обрезает прежний накануне и возвращает его после временного периода', () => {
    const existing = period('a', '2026-12-01', null, '09:00');
    const { onSave } = renderEditor({ periods: [existing], currentWeekly: weekly('09:00') });

    fireEvent.click(screen.getByRole('button', { name: '+ Добавить период' }));
    fireEvent.change(screen.getByLabelText(/Начало/), { target: { value: '2026-12-20' } });
    fireEvent.change(screen.getByLabelText(/Окончание/), { target: { value: '2026-12-24' } });
    expect(
      screen.getByText(/График с 01.12.2026 · бессрочно будет действовать по 19.12.2026/)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: /Вернуть прежний график/ }));
    fireEvent.submit(screen.getByRole('button', { name: 'Сохранить' }).closest('form')!);

    return waitFor(() => expect(onSave).toHaveBeenCalledTimes(1)).then(() => {
      // Новый период — копия графика, действующего сегодня, поэтому данные прежнего сохраняются
      expect(inputDates(onSave)[0]).toEqual([
        ['2026-12-01', '2026-12-19'],
        ['2026-12-20', '2026-12-24'],
        ['2026-12-25', null],
      ]);
      const saved = onSave.mock.calls[0]![0];
      expect(saved[0]).toMatchObject({ id: 'a' });
      expect(saved[1]).not.toHaveProperty('id');
      expect(saved[2]).not.toHaveProperty('id');
    });
  });

  it('не даёт сохранить пересекающийся период и показывает, с каким именно', () => {
    renderEditor({
      periods: [
        period('a', '2026-11-01', '2026-11-30', '09:00'),
        period('b', '2026-12-10', null, '10:00'),
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: '+ Добавить период' }));
    fireEvent.change(screen.getByLabelText(/Начало/), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText(/Окончание/), { target: { value: '2026-12-15' } });

    expect(
      screen.getByText(
        'Период пересекается с периодом с 10.12.2026 · бессрочно. Удалите или сократите его.'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  });

  it('при начале в прошедшей дате просит подтвердить пересчёт и только потом сохраняет', async () => {
    const { onSave } = renderEditor({
      periods: [period('a', '2026-12-01', '2026-12-31', '09:00')],
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'Изменить' })[0]!);
    fireEvent.change(screen.getByLabelText(/Окончание/), { target: { value: '2026-12-10' } });
    expect(
      screen.getByText(/учёт рабочих дней с 01.12.2026 по сегодня будет пересчитан/)
    ).toBeInTheDocument();

    fireEvent.submit(screen.getByRole('button', { name: 'Сохранить' }).closest('form')!);
    expect(onSave).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Изменение затрагивает прошедшие дни/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(inputDates(onSave)[0]).toEqual([['2026-12-01', '2026-12-10']]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('удаляет будущий период без подтверждения, а прошедший — после подтверждения', async () => {
    const { onSave } = renderEditor({
      periods: [
        period('a', '2026-11-01', '2026-11-30', '09:00'),
        period('b', '2026-12-20', null, '10:00'),
      ],
    });

    const deleteButtons = screen.getAllByRole('button', { name: 'Удалить' });
    fireEvent.click(deleteButtons[1]!);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(inputDates(onSave)[0]).toEqual([['2026-11-01', '2026-11-30']]);

    fireEvent.click(screen.getAllByRole('button', { name: 'Удалить' })[0]!);
    expect(onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    // Реквизит periods в тесте не обновляется после первого сохранения: удаляется «a» из исходного списка
    expect(inputDates(onSave)[1]).toEqual([['2026-12-20', null]]);
  });

  it('показывает ошибку сервера в форме и оставляет её открытой', async () => {
    const onSave = jest.fn((_periods: WorkDaySchedulePeriodInput[]) =>
      Promise.reject(new Error('Периоды графика пересекаются'))
    );
    renderEditor({ periods: [], onSave });

    fireEvent.click(screen.getByRole('button', { name: '+ Добавить период' }));
    fireEvent.change(screen.getByLabelText(/Начало/), { target: { value: '2026-12-20' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Сохранить' }).closest('form')!);

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Периоды графика пересекаются')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Новый период графика' })).toBeInTheDocument();
  });
});
