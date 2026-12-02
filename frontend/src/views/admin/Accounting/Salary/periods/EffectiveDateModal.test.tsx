/** «Применить значения с даты»: обрезка прежнего периода, предупреждение о прошлом, правка периода. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import { EffectiveDateModal } from './EffectiveDateModal';

// Стили-модули в jest не транслируются: достаточно имён классов
jest.mock(
  './EffectivePeriods.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);
jest.mock('@/shared/ui/Modal', () => ({
  Modal: ({ children, title }: { children: ReactNode; title: ReactNode }) => (
    <section role="dialog" aria-label={typeof title === 'string' ? title : undefined}>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));

type Params = { id?: string; dateFrom: string | null; dateTo: string | null; tax: number };

const TODAY = '2026-12-15';

const period = (
  id: string,
  dateFrom: string | null,
  dateTo: string | null,
  tax: number
): Params => ({
  id,
  dateFrom,
  dateTo,
  tax,
});

const valueOf = (p: Params) => p.tax;

function renderModal({
  periods,
  continuous = false,
  replaceId,
  draftError,
  onApply = jest.fn((_next: Params[]) => Promise.resolve()),
}: {
  periods: Params[];
  continuous?: boolean;
  replaceId?: string;
  draftError?: string | null;
  onApply?: jest.Mock<Promise<void>, [Params[]]>;
}) {
  render(
    <EffectiveDateModal<Params>
      isOpen
      onClose={jest.fn()}
      subject="параметры"
      periods={periods}
      continuous={continuous}
      replaceId={replaceId}
      makeDraft={(range: { dateFrom: string | null; dateTo: string | null }) => ({
        id: undefined,
        ...range,
        tax: 10,
      })}
      valueOf={valueOf}
      draftError={draftError}
      busy={false}
      onApply={onApply}
    >
      <label>
        Налог
        <input type="text" aria-label="Налог" />
      </label>
    </EffectiveDateModal>
  );
  return { onApply };
}

const setStart = (value: string) =>
  fireEvent.change(screen.getByLabelText(/Начало действия/), { target: { value } });
const setEnd = (value: string) =>
  fireEvent.change(screen.getByLabelText(/Окончание/), { target: { value } });

describe('EffectiveDateModal', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(`${TODAY}T10:00:00.000Z`));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('сегодня по умолчанию: прежний период обрезается накануне, прошлое не затрагивается', async () => {
    const { onApply } = renderModal({ periods: [period('a', null, null, 8)] });

    expect(
      screen.getByText(
        /Значения периода с начала учёта · бессрочно будут действовать по 14\.12\.2026/
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/будет пересчитан/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply.mock.calls[0]![0]).toEqual([
      period('a', null, '2026-12-14', 8),
      { id: undefined, dateFrom: TODAY, dateTo: null, tax: 10 },
    ]);
  });

  it('дата в прошлом: предупреждает о пересчёте и меняет подпись кнопки', () => {
    renderModal({ periods: [period('a', null, null, 8)] });
    setStart('2026-12-01');

    expect(
      screen.getByText(/расчёт з\/п за прошедшие дни с 01\.12\.2026 будет пересчитан/)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Применить и пересчитать' })).toBeInTheDocument();
  });

  it('будущая дата: обрезает прежний период накануне, без предупреждения', async () => {
    const { onApply } = renderModal({ periods: [period('a', null, null, 8)] });
    setStart('2027-01-01');
    expect(screen.queryByText(/будет пересчитан/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply.mock.calls[0]![0][0]).toEqual(period('a', null, '2026-12-31', 8));
  });

  it('непрерывная шкала: без даты окончания и с датой начала по умолчанию', () => {
    renderModal({ periods: [period('a', null, null, 8)], continuous: true });
    expect(screen.queryByLabelText(/Окончание/)).not.toBeInTheDocument();
    expect((screen.getByLabelText(/Начало действия/) as HTMLInputElement).value).toBe(TODAY);
  });

  it('ограниченный период с возвратом прежних значений', async () => {
    const { onApply } = renderModal({ periods: [period('a', null, null, 8)] });
    setStart('2026-12-10');
    setEnd('2026-12-20');
    fireEvent.click(screen.getByRole('checkbox', { name: /Вернуть прежние значения/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Применить и пересчитать' }));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply.mock.calls[0]![0]).toEqual([
      period('a', null, '2026-12-09', 8),
      { id: undefined, dateFrom: '2026-12-10', dateTo: '2026-12-20', tax: 10 },
      { id: undefined, dateFrom: '2026-12-21', dateTo: null, tax: 8 },
    ]);
  });

  it('период, накрывающий дату начала, обрезается; пересечение с более поздним — ошибка', () => {
    renderModal({
      periods: [period('a', null, '2026-12-05', 8), period('b', '2026-12-10', '2026-12-20', 12)],
    });
    setStart('2026-12-01');
    setEnd('2026-12-12');

    expect(
      screen.getByText(/Период пересекается с периодом с 10\.12\.2026 по 20\.12\.2026/)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Применить/ })).toBeDisabled();
  });

  it('правка периода заменяет его и не конфликтует с самим собой', async () => {
    const { onApply } = renderModal({
      periods: [period('a', null, '2026-12-04', 8), period('b', '2026-12-05', null, 8)],
      replaceId: 'b',
    });
    expect((screen.getByLabelText(/Начало действия/) as HTMLInputElement).value).toBe('2026-12-05');
    expect(
      screen.getByText(/Ранее период действовал с 05\.12\.2026 · бессрочно/)
    ).toBeInTheDocument();

    // Значение меняется на уже начавшемся периоде — предупреждение о пересчёте
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить и пересчитать' }));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply.mock.calls[0]![0]).toEqual([
      period('a', null, '2026-12-04', 8),
      { id: undefined, dateFrom: '2026-12-05', dateTo: null, tax: 10 },
    ]);
  });

  it('правка периода не может заходить на соседний', () => {
    renderModal({
      periods: [period('a', null, '2026-12-04', 8), period('b', '2026-12-05', null, 8)],
      replaceId: 'b',
    });
    setStart('2026-12-01');
    expect(
      screen.getByText(/Период пересекается с периодом с начала учёта по 04\.12\.2026/)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Сохранить/ })).toBeDisabled();
  });

  it('ошибка заполнения блокирует применение', () => {
    renderModal({ periods: [period('a', null, null, 8)], draftError: 'Укажите оклад' });
    expect(screen.getByText('Укажите оклад')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Применить/ })).toBeDisabled();
  });

  it('ошибка сервера показывается в модалке', async () => {
    renderModal({
      periods: [period('a', null, null, 8)],
      onApply: jest.fn(() => Promise.reject(new Error('Периоды пересекаются'))),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(await screen.findByText('Периоды пересекаются')).toBeInTheDocument();
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Применить' })
    ).toBeInTheDocument();
  });

  it('первый период можно задать «с начала учёта»', async () => {
    const { onApply } = renderModal({ periods: [] });
    setStart('');
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply.mock.calls[0]![0]).toEqual([
      { id: undefined, dateFrom: null, dateTo: null, tax: 10 },
    ]);
  });

  const throwingDraft = jest.fn((): Params => {
    throw new Error('Ставки не выбраны');
  });
  const closedModal = (makeDraft: typeof throwingDraft) => (
    <EffectiveDateModal<Params>
      isOpen={false}
      onClose={jest.fn()}
      subject="ставки направления"
      periods={[]}
      makeDraft={makeDraft}
      valueOf={valueOf}
      busy={false}
      onApply={jest.fn()}
    />
  );

  it('закрытая модалка не считает предпросчёт: makeDraft не вызывается', () => {
    // Значения для makeDraft есть только у открытой модалки: закрытая с ними кидает
    expect(() => render(closedModal(throwingDraft))).not.toThrow();
    expect(throwingDraft).not.toHaveBeenCalled();
  });

  it('после закрытия makeDraft не вызывается, хотя панель ещё смонтирована', () => {
    const { rerender } = render(
      <EffectiveDateModal<Params>
        isOpen
        onClose={jest.fn()}
        subject="ставки направления"
        periods={[]}
        makeDraft={() => ({ id: undefined, dateFrom: null, dateTo: null, tax: 10 })}
        valueOf={valueOf}
        busy={false}
        onApply={jest.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'Применить' })).toBeInTheDocument();

    // Закрытие: вызывающий сбрасывает данные (makeDraft теперь кидает), анимация закрытия идёт
    rerender(closedModal(throwingDraft));
    expect(throwingDraft).not.toHaveBeenCalled();
  });
});
