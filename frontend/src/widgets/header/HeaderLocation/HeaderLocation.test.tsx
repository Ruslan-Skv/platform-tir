/**
 * Локация компании в шапке: кнопка с городом (или только иконкой) и окошко контактов
 * по наведению. Окошко рисуется в портале — ищем его по всему документу. Контакты
 * приходят из хука (здесь — заглушка), показ — на таймерах (время продвигаем вручную).
 * Наведение — как в браузере: React считает вход и уход курсора из mouseover/mouseout.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { UseQueryResult } from '@tanstack/react-query';

import type { ContactSalonInfo, PublicContactsData } from '@/shared/lib/contacts';

import { HeaderLocation, LocationLabel } from './HeaderLocation';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./HeaderLocation.module.css', mockCssProxy);
jest.mock('./ContactsPopover.module.css', mockCssProxy);
jest.mock('@/shared/ui/BadgeTooltip/BadgeTooltip.module.css', mockCssProxy);
jest.mock('@/features/contacts/SalonSchedule/SalonSchedule.module.css', mockCssProxy);
jest.mock(
  '@/features/contacts/ManagerWorkDayIndicator/ManagerWorkDayIndicator.module.css',
  mockCssProxy
);

const mockState = { pathname: '/' };

jest.mock('next/navigation', () => ({
  usePathname: () => mockState.pathname,
}));

jest.mock('next/link', () => {
  function MockLink({
    href,
    className,
    onClick,
    children,
  }: {
    href: string;
    className?: string;
    onClick?: () => void;
    children?: ReactNode;
  }) {
    return (
      <a
        href={href}
        className={className}
        onClick={(e) => {
          e.preventDefault();
          onClick?.();
        }}
      >
        {children}
      </a>
    );
  }
  return MockLink;
});

const mockUsePublicContacts = jest.fn();
jest.mock('@/features/contacts/usePublicContacts', () => ({
  usePublicContacts: () => mockUsePublicContacts(),
}));

// Контакты и город компании — из профиля («Настройки → Компания и бренд»); здесь заданы явно
jest.mock('@/shared/lib/contexts/SitePublicConfigContext', () => ({
  ...jest.requireActual('@/shared/lib/contexts/SitePublicConfigContext'),
  useCompanyContacts: () => ({
    phone: '8 (8152) 60-12-70',
    email: 'skvirya@mail.ru',
    phoneHref: 'tel:+78152601270',
    cityLabel: 'г. Мурманск',
  }),
}));

// Кружки «на работе» у имён менеджеров опрашивают сервер сами — здесь у опроса нет данных,
// кружки верят тому, что пришло с контактами
jest.mock('@/features/contacts/useManagersAtWork', () => ({
  useManagersAtWork: () => ({ data: undefined }),
}));

const salons: ContactSalonInfo[] = [
  {
    id: 's1',
    name: 'Салон на Ленинградской',
    address: 'г. Мурманск, ул. Ленинградская, д. 24',
    phone: '8 (8152) 60-12-70',
    images: [],
    sortOrder: 0,
    isPublished: true,
    workingHours: { weekdays: 'пн-пт: 11-19', saturday: 'сб: 12-16', sunday: 'вс: выходной' },
    // В публичной выдаче приходят особые периоды, действующие сегодня или начинающиеся в ближайшие 10 дней
    temporaryWorkingHours: [
      {
        title: 'Отпуск',
        dateFrom: '2027-06-01',
        dateTo: '2027-06-08',
        weekdays: 'пн-пт: 10-14',
        saturday: 'выходной',
        sunday: 'выходной',
        active: true,
      },
    ],
    managers: [
      {
        id: 'm1',
        // Привязан к сотруднику: на сайте — только имя из аккаунта. Учёт времени включён,
        // рабочий день открыт — у имени залитый кружок
        name: 'Иванова Анна',
        displayName: 'Анна',
        phone: '+7 (911) 100-10-10',
        email: 'anna@example.ru',
        responsibilities: 'Жалюзи и карнизы: замер и договор',
        photoUrl: null,
        sortOrder: 0,
        workDay: { isOpen: true, endsAt: '2099-06-07T15:00:00.000Z' },
      },
      {
        id: 'm2',
        name: 'Пётр Смирнов',
        phone: null,
        email: null,
        responsibilities: null,
        photoUrl: null,
        sortOrder: 1,
      },
    ],
  },
  {
    id: 's2',
    name: 'Салон «Победа»',
    address: 'г. Мурманск, пр-т Ленина, д. 10',
    phone: null,
    images: [],
    sortOrder: 1,
    isPublished: true,
    workingHours: { weekdays: 'пн-пт: 10-20', saturday: null, sunday: null },
    managers: [],
  },
];

function contactsResult(
  overrides: Partial<UseQueryResult<PublicContactsData>> = {}
): UseQueryResult<PublicContactsData> {
  return {
    data: undefined,
    isLoading: false,
    isError: false,
    ...overrides,
  } as UseQueryResult<PublicContactsData>;
}

/** Продвинуть таймеры (мс) — паузы показа/закрытия окошка идут на них. */
function pass(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

function getDialog(): HTMLElement | null {
  return screen.queryByRole('dialog', { name: 'Контакты компании' });
}

function hover(element: HTMLElement) {
  fireEvent.mouseOver(element);
}

function unhover(element: HTMLElement) {
  fireEvent.mouseOut(element);
}

beforeEach(() => {
  jest.useFakeTimers();
  mockState.pathname = '/';
  mockUsePublicContacts.mockReset();
  mockUsePublicContacts.mockReturnValue(contactsResult({ data: { page: null, salons } }));
});

afterEach(() => {
  jest.useRealTimers();
});

describe('HeaderLocation — кнопка', () => {
  it('с подписью: иконка локации и название города, окошка нет', () => {
    render(<HeaderLocation />);

    const button = screen.getByRole('button', { name: 'г. Мурманск' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(getDialog()).not.toBeInTheDocument();
    // Контакты запрашиваются сразу, без наведения: по ним иконка знает, открыт ли салон
    expect(mockUsePublicContacts).toHaveBeenCalled();
  });

  it('без подписи («пилюля»): только иконка, название города — доступное имя кнопки', () => {
    render(<HeaderLocation showLabel={false} />);

    const button = screen.getByRole('button', { name: 'г. Мурманск' });
    expect(button).toHaveAttribute('aria-label', 'г. Мурманск');
    expect(button).toHaveTextContent('');
    expect(button.querySelector('svg')).toBeInTheDocument();
  });

  it('вид кнопки и иконки — классами потребителя, иконка локации — с собственным классом цвета', () => {
    render(<HeaderLocation buttonClassName="utilityButton" iconClassName="icon" />);

    const button = screen.getByRole('button', { name: 'г. Мурманск' });
    expect(button).toHaveClass('utilityButton');
    expect(button).toHaveClass('trigger');
    const icon = button.querySelector('svg');
    expect(icon).toHaveClass('icon');
    expect(icon).toHaveClass('locationIcon');
  });

  it('LocationLabel — иконка локации и название города одной подписью', () => {
    const { container } = render(<LocationLabel className="location" iconClassName="icon" />);

    const label = container.firstChild;
    expect(label).toHaveClass('location');
    expect(label).toHaveTextContent('г. Мурманск');
    const icon = (label as HTMLElement).querySelector('svg');
    expect(icon).toHaveClass('icon');
    expect(icon).toHaveClass('locationIcon');
    expect(icon).not.toHaveClass('locationIconOpen');
  });
});

describe('HeaderLocation — индикатор «открыт хотя бы один салон»', () => {
  /** День салона: открыт с opensAt (ISO-смещение от сейчас, мс) по closesAt. */
  const day = (opensInMs: number, closesInMs: number) => {
    const now = Date.now();
    return {
      date: '2027-06-03',
      isOpen: true,
      opensAt: new Date(now + opensInMs).toISOString(),
      closesAt: new Date(now + closesInMs).toISOString(),
      closedKind: null,
      holidayTitle: null,
      managers: [],
    };
  };
  const closedDay = {
    date: '2027-06-03',
    isOpen: false,
    opensAt: null,
    closesAt: null,
    closedKind: 'day_off',
    holidayTitle: null,
    managers: [],
  };
  const icon = (button: HTMLElement) => button.querySelector('svg') as HTMLElement;

  it('все салоны закрыты — кружок иконки не горит', () => {
    mockUsePublicContacts.mockReturnValue(
      contactsResult({
        data: {
          page: null,
          salons: [
            { ...salons[0], today: closedDay, nextOpenAt: null },
            { ...salons[1], today: day(2 * 60 * 60_000, 8 * 60 * 60_000), nextOpenAt: null },
          ],
        },
      })
    );
    render(<HeaderLocation />);

    expect(icon(screen.getByRole('button', { name: 'г. Мурманск' }))).not.toHaveClass(
      'locationIconOpen'
    );
  });

  it('открыт хотя бы один салон — кружок иконки зелёный, и с подписью, и без неё', () => {
    mockUsePublicContacts.mockReturnValue(
      contactsResult({
        data: {
          page: null,
          salons: [
            { ...salons[0], today: closedDay, nextOpenAt: null },
            { ...salons[1], today: day(-60 * 60_000, 3 * 60 * 60_000), nextOpenAt: null },
          ],
        },
      })
    );
    const first = render(<HeaderLocation />);
    expect(icon(screen.getByRole('button', { name: 'г. Мурманск' }))).toHaveClass(
      'locationIconOpen'
    );

    first.unmount();
    render(<HeaderLocation showLabel={false} iconClassName="pillIcon" />);
    const pillIcon = icon(screen.getByRole('button', { name: 'г. Мурманск' }));
    expect(pillIcon).toHaveClass('pillIcon');
    expect(pillIcon).toHaveClass('locationIconOpen');
  });

  it('салон закрывается — индикатор гаснет; открывается другой — загорается, без перезагрузки', () => {
    mockUsePublicContacts.mockReturnValue(
      contactsResult({
        data: {
          page: null,
          salons: [
            // Открыт ещё 40 минут; второй откроется через час
            { ...salons[0], today: day(-60 * 60_000, 40 * 60_000), nextOpenAt: null },
            { ...salons[1], today: day(60 * 60_000, 8 * 60 * 60_000), nextOpenAt: null },
          ],
        },
      })
    );
    render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });
    expect(icon(button)).toHaveClass('locationIconOpen');

    // Первый закрылся, второй ещё не открылся; пересчёт — каждые полминуты
    pass(41 * 60_000);
    expect(icon(button)).not.toHaveClass('locationIconOpen');

    pass(20 * 60_000);
    expect(icon(button)).toHaveClass('locationIconOpen');
  });

  it('данные о салонах ещё не получены или не получились — индикатор не горит', () => {
    mockUsePublicContacts.mockReturnValue(contactsResult({ isLoading: true }));
    const loading = render(<HeaderLocation />);
    expect(icon(screen.getByRole('button', { name: 'г. Мурманск' }))).not.toHaveClass(
      'locationIconOpen'
    );

    loading.unmount();
    mockUsePublicContacts.mockReturnValue(contactsResult({ isError: true }));
    render(<HeaderLocation />);
    expect(icon(screen.getByRole('button', { name: 'г. Мурманск' }))).not.toHaveClass(
      'locationIconOpen'
    );
  });

  it('LocationLabel — кружок зелёный, когда открыт хотя бы один салон', () => {
    const { container } = render(<LocationLabel className="location" anySalonOpen />);
    expect(container.querySelector('svg')).toHaveClass('locationIconOpen');
  });
});

describe('HeaderLocation — окошко контактов', () => {
  it('по наведению открывается после паузы и показывает салоны, адреса, телефоны и менеджеров', () => {
    render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });

    hover(button);
    pass(50);
    expect(getDialog()).not.toBeInTheDocument();
    pass(100);

    const dialog = getDialog();
    expect(dialog).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('aria-controls', dialog?.id);

    const first = within(dialog as HTMLElement).getByText('Салон на Ленинградской');
    const salon = first.closest('li') as HTMLElement;
    expect(within(salon).getByText('г. Мурманск, ул. Ленинградская, д. 24')).toBeInTheDocument();
    expect(within(salon).getByRole('link', { name: '8 (8152) 60-12-70' })).toHaveAttribute(
      'href',
      'tel:+78152601270'
    );
    // Привязанный к сотруднику менеджер — одной строкой, на сайте только имя из аккаунта,
    // без фамилии; чем занимается и контакты — там же
    const anna = within(salon).getByText('Анна').closest('li') as HTMLElement;
    expect(within(salon).queryByText('Анна Иванова')).not.toBeInTheDocument();
    expect(anna).toHaveTextContent(
      'Менеджер: Анна — Жалюзи и карнизы: замер и договор · +7 (911) 100-10-10 · anna@example.ru'
    );
    expect(within(anna).getByRole('link', { name: '+7 (911) 100-10-10' })).toHaveAttribute(
      'href',
      'tel:+79111001010'
    );
    expect(within(anna).getByRole('link', { name: 'anna@example.ru' })).toHaveAttribute(
      'href',
      'mailto:anna@example.ru'
    );
    // Менеджер без описания и контактов — только имя
    const pyotr = within(salon).getByText('Пётр Смирнов').closest('li') as HTMLElement;
    expect(pyotr).toHaveTextContent('Менеджер: Пётр Смирнов');
    expect(within(pyotr).queryByRole('link')).not.toBeInTheDocument();

    const second = within(dialog as HTMLElement)
      .getByText('Салон «Победа»')
      .closest('li');
    expect(second).toBeInTheDocument();
    // Рамка окошка — та же, что у подсказки знака «Победа» (BadgeTooltip)
    expect(dialog).toHaveClass('tooltip');
    expect(dialog).toHaveClass('tooltip_side_bottom');
    expect(dialog).toHaveClass('tooltipWide');
  });

  it('у менеджера с учётом времени — кружок «на работе» у имени; у остальных кружка нет', () => {
    render(<HeaderLocation />);
    hover(screen.getByRole('button', { name: 'г. Мурманск' }));
    pass(150);

    const dialog = getDialog() as HTMLElement;
    const salon = within(dialog).getByText('Салон на Ленинградской').closest('li') as HTMLElement;

    // У Анны рабочий день открыт — кружок залит, в строке имени
    const dot = within(salon).getByRole('img', { name: 'Я уже на работе' });
    expect(dot.className).toContain('dotAtWork');
    expect(within(salon).getByText('Анна')).toContainElement(dot);
    // Пётр без привязки к сотруднику — кружка нет
    const pyotr = within(salon).getByText('Пётр Смирнов').closest('li') as HTMLElement;
    expect(within(pyotr).queryByRole('img')).not.toBeInTheDocument();
  });

  it('показывает график салона; при действующем особом периоде — график периода и примечание о нём', () => {
    render(<HeaderLocation />);
    hover(screen.getByRole('button', { name: 'г. Мурманск' }));
    pass(200);

    const dialog = getDialog() as HTMLElement;
    const first = within(dialog).getByText('Салон на Ленинградской').closest('li') as HTMLElement;
    // Действующий период задаёт график салона; обычный график не повторяется
    expect(within(first).getByText('График работы салона:').closest('p')).toHaveTextContent(
      'График работы салона: пн-пт: 10-14 · выходной · выходной'
    );
    expect(within(first).queryByText(/пн-пт: 11-19/)).not.toBeInTheDocument();
    expect(within(first).getByRole('list', { name: 'Примечание' })).toHaveTextContent(
      'Отпуск — до 8 июня 2027'
    );

    // Без особого периода — недельный график салона, без примечаний
    const second = within(dialog).getByText('Салон «Победа»').closest('li') as HTMLElement;
    expect(within(second).getByText('График работы салона:').closest('p')).toHaveTextContent(
      'График работы салона: пн-пт: 10-20'
    );
    expect(within(second).queryByRole('list', { name: 'Примечание' })).not.toBeInTheDocument();
  });

  it('живой статус — в строке названия; сегодня выходной у менеджера — без строки об этом', () => {
    const now = Date.now();
    mockUsePublicContacts.mockReturnValue(
      contactsResult({
        data: {
          page: null,
          salons: [
            {
              ...salons[0],
              today: {
                date: '2027-06-03',
                isOpen: true,
                opensAt: new Date(now - 60 * 60_000).toISOString(),
                closesAt: new Date(now + 3 * 60 * 60_000).toISOString(),
                closedKind: null,
                holidayTitle: null,
                managers: [],
              },
              nextOpenAt: null,
              holidays: [],
              temporaryWorkingHours: [],
              schedule: {
                weeklyLines: ['пн-пт: 11-19', 'сб: 12-16', 'вс: выходной'],
                deviations: [],
              },
            },
          ],
        },
      })
    );
    render(<HeaderLocation />);
    hover(screen.getByRole('button', { name: 'г. Мурманск' }));
    pass(200);

    const salon = within(getDialog() as HTMLElement)
      .getByText('Салон на Ленинградской')
      .closest('li') as HTMLElement;
    expect(within(salon).getByText('Салон на Ленинградской')).toHaveTextContent(
      /^Салон на Ленинградской — сегодня открыто, закроется через 3 часа · в /
    );
    expect(within(salon).getByText('График работы салона:').closest('p')).toHaveTextContent(
      'График работы салона: пн-пт: 11-19 · сб: 12-16 · вс: выходной'
    );
    // Название со статусом, адрес, телефон, два менеджера и график — ничего лишнего:
    // сегодняшние выходные менеджеров и график офиса отдельной строкой не показываются
    expect(salon.querySelectorAll('p, li')).toHaveLength(5);
    expect(within(salon).queryByText(/Сегодня:/)).not.toBeInTheDocument();
    expect(within(salon).queryByText(/плавающий/)).not.toBeInTheDocument();
  });

  it('салон сегодня закрыт — в строке названия, когда откроется; праздник — в примечании', () => {
    jest.setSystemTime(new Date('2026-12-23T11:00:00Z'));
    mockUsePublicContacts.mockReturnValue(
      contactsResult({
        data: {
          page: null,
          salons: [
            {
              ...salons[0],
              today: {
                date: '2026-12-23',
                isOpen: false,
                opensAt: null,
                closesAt: null,
                closedKind: 'approved_day_off',
                holidayTitle: null,
                managers: [],
              },
              nextOpenAt: '2026-12-24T07:15:00.000Z',
              holidays: [{ title: 'Новый год!', dateFrom: '2026-12-31', dateTo: '2027-01-10' }],
              temporaryWorkingHours: [],
              schedule: {
                weeklyLines: ['пн: выходной', 'вт-пт: 10:15-17:30', 'сб: 12-16', 'вс: выходной'],
                deviations: [],
              },
            },
          ],
        },
      })
    );
    render(<HeaderLocation />);
    hover(screen.getByRole('button', { name: 'г. Мурманск' }));
    pass(200);

    const salon = within(getDialog() as HTMLElement)
      .getByText('Салон на Ленинградской')
      .closest('li') as HTMLElement;
    expect(within(salon).getByText('Салон на Ленинградской')).toHaveTextContent(
      'Салон на Ленинградской — сегодня закрыто, откроется завтра в 10:15'
    );
    expect(within(salon).getByText('График работы салона:').closest('p')).toHaveTextContent(
      'График работы салона: пн: выходной · вт-пт: 10:15-17:30 · сб: 12-16 · вс: выходной'
    );
    expect(within(salon).getByRole('list', { name: 'Примечание' })).toHaveTextContent(
      '31 декабря – 10 января салон закрыт — Новый год!'
    );
    // Порядок строк: название со статусом, адрес, телефон, менеджеры, график с примечанием
    expect(Array.from(salon.children).map((child) => child.className)).toEqual([
      'salonName',
      'salonAddress',
      'salonPhone',
      'managers',
      'schedule compact',
    ]);
  });

  it('салон без режима работы (старый бэкенд) — окошко без строк режима', () => {
    const legacy: ContactSalonInfo = {
      id: 's3',
      name: 'Салон без режима',
      address: 'г. Мурманск, пр-т Ленина, д. 10',
      phone: null,
      images: [],
      sortOrder: 0,
      isPublished: true,
      managers: [],
    };
    mockUsePublicContacts.mockReturnValue(
      contactsResult({ data: { page: null, salons: [legacy] } })
    );
    render(<HeaderLocation />);
    hover(screen.getByRole('button', { name: 'г. Мурманск' }));
    pass(200);

    const salon = within(getDialog() as HTMLElement)
      .getByText('Салон без режима')
      .closest('li') as HTMLElement;
    // Только название и адрес
    expect(within(salon).getByText(legacy.address)).toBeInTheDocument();
    expect(salon.querySelectorAll('p')).toHaveLength(2);
  });

  it('остаётся открытым, когда курсор переходит с кнопки на окошко, и закрывается, когда уходит с него', () => {
    render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });

    hover(button);
    pass(200);
    const dialog = getDialog();
    expect(dialog).toBeInTheDocument();

    unhover(button);
    pass(100);
    // Курсор в пути от кнопки к окошку — пауза перед закрытием ещё не прошла
    expect(getDialog()).toBeInTheDocument();

    hover(dialog as HTMLElement);
    pass(500);
    expect(getDialog()).toBeInTheDocument();

    unhover(dialog as HTMLElement);
    pass(100);
    expect(getDialog()).toBeInTheDocument();
    pass(150);
    expect(getDialog()).not.toBeInTheDocument();
  });

  it('не открывается, если курсор просто проехали: ушли раньше паузы показа', () => {
    render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });

    hover(button);
    pass(50);
    unhover(button);
    pass(500);

    expect(getDialog()).not.toBeInTheDocument();
  });

  it('по клику открывается и не закрывается, когда курсор уходит; закрывается кликом вне и по кнопке', () => {
    render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });

    // detail: 1 — нажатие мышью
    fireEvent.click(button, { detail: 1 });
    const dialog = getDialog();
    expect(dialog).toBeInTheDocument();

    unhover(button);
    pass(500);
    expect(getDialog()).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(getDialog()).not.toBeInTheDocument();

    fireEvent.click(button, { detail: 1 });
    expect(getDialog()).toBeInTheDocument();
    fireEvent.click(button, { detail: 1 });
    expect(getDialog()).not.toBeInTheDocument();
  });

  it('открытое с клавиатуры окошко принимает фокус — первая ссылка; Escape возвращает фокус кнопке', () => {
    render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });
    act(() => {
      button.focus();
    });

    // detail: 0 — нажатие Enter или пробелом
    fireEvent.click(button);
    const dialog = getDialog();
    expect(dialog).toBeInTheDocument();
    expect(within(dialog as HTMLElement).getAllByRole('link')[0]).toHaveFocus();

    fireEvent.keyDown(dialog as HTMLElement, { key: 'Escape' });
    expect(getDialog()).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('Escape закрывает окошко, открытое наведением, не трогая фокус вне его', () => {
    render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });

    hover(button);
    pass(200);
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(getDialog()).not.toBeInTheDocument();
    expect(button).not.toHaveFocus();
  });

  it('ссылка «Все контакты» ведёт на страницу контактов и закрывает окошко', () => {
    render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });
    hover(button);
    pass(200);

    fireEvent.click(within(getDialog() as HTMLElement).getByRole('link', { name: 'Все контакты' }));

    expect(getDialog()).not.toBeInTheDocument();
  });

  it('закрывается при смене страницы', () => {
    const { rerender } = render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });
    hover(button);
    pass(200);
    expect(getDialog()).toBeInTheDocument();

    act(() => {
      mockState.pathname = '/contacts';
    });
    rerender(<HeaderLocation />);

    expect(getDialog()).not.toBeInTheDocument();
  });

  it('когда место шапки скрыто — окошко закрывается и наведение его больше не открывает', () => {
    const { rerender } = render(<HeaderLocation />);
    const button = screen.getByRole('button', { name: 'г. Мурманск' });
    hover(button);
    pass(200);
    expect(getDialog()).toBeInTheDocument();

    rerender(<HeaderLocation disabled />);
    expect(getDialog()).not.toBeInTheDocument();

    unhover(button);
    pass(500);
    hover(button);
    pass(500);
    expect(getDialog()).not.toBeInTheDocument();
  });
});

describe('HeaderLocation — пока контакты не получены', () => {
  it('загрузка: статус и ссылка на страницу', () => {
    mockUsePublicContacts.mockReturnValue(contactsResult({ isLoading: true }));
    render(<HeaderLocation />);
    hover(screen.getByRole('button', { name: 'г. Мурманск' }));
    pass(200);

    const dialog = getDialog() as HTMLElement;
    expect(within(dialog).getByRole('status')).toHaveTextContent('Загрузка контактов…');
    expect(within(dialog).getByRole('link', { name: 'Все контакты' })).toHaveAttribute(
      'href',
      '/contacts'
    );
  });

  it('ошибка загрузки: сообщение и ссылка на страницу', () => {
    mockUsePublicContacts.mockReturnValue(contactsResult({ isError: true }));
    render(<HeaderLocation />);
    hover(screen.getByRole('button', { name: 'г. Мурманск' }));
    pass(200);

    const dialog = getDialog() as HTMLElement;
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Не удалось загрузить контакты.');
    expect(within(dialog).getByRole('link', { name: 'Все контакты' })).toBeInTheDocument();
  });

  it('салоны не заполнены: как на странице «Контакты» — телефон и почта компании', () => {
    mockUsePublicContacts.mockReturnValue(contactsResult({ data: { page: null, salons: [] } }));
    render(<HeaderLocation />);
    hover(screen.getByRole('button', { name: 'г. Мурманск' }));
    pass(200);

    const dialog = getDialog() as HTMLElement;
    expect(within(dialog).getByRole('link', { name: '8 (8152) 60-12-70' })).toHaveAttribute(
      'href',
      'tel:+78152601270'
    );
    expect(within(dialog).getByRole('link', { name: 'skvirya@mail.ru' })).toHaveAttribute(
      'href',
      'mailto:skvirya@mail.ru'
    );
    expect(within(dialog).queryByRole('list')).not.toBeInTheDocument();
  });
});
