/**
 * Страница «Контакты»: у менеджеров с учётом времени кружок у имени — залит, пока менеджер
 * на работе (ManagerWorkDayIndicator); у менеджеров без учёта времени кружка нет.
 */
import { render, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { PublicContactsData } from '@/shared/lib/contacts';

import { ContactsPageView } from './ContactsPageView';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./ContactsPageView.module.css', mockCssProxy);
jest.mock(
  '@/features/contacts/ManagerWorkDayIndicator/ManagerWorkDayIndicator.module.css',
  mockCssProxy
);
jest.mock('@/shared/ui/BadgeTooltip/BadgeTooltip.module.css', mockCssProxy);
jest.mock('@/features/contacts/SalonSchedule/SalonSchedule.module.css', mockCssProxy);

jest.mock('next/link', () => {
  function MockLink({ href, children }: { href: string; children?: ReactNode }) {
    return <a href={href}>{children}</a>;
  }
  return MockLink;
});

// Кружки «на работе» опрашивают сервер сами — здесь у опроса нет данных,
// кружки верят тому, что пришло со страницей
jest.mock('@/features/contacts/useManagersAtWork', () => ({
  useManagersAtWork: () => ({ data: undefined }),
}));

/** Рабочий день до 18:00 по Москве — далеко в будущем, чтобы тест не зависел от текущей даты */
const ENDS_AT = '2099-06-07T15:00:00.000Z';

const manager = (id: string, name: string, workDay?: { isOpen: boolean; endsAt: string }) => ({
  id,
  name,
  phone: null,
  email: null,
  responsibilities: null,
  photoUrl: null,
  sortOrder: 0,
  ...(workDay ? { workDay } : {}),
});

const data: PublicContactsData = {
  page: null,
  salons: [
    {
      id: 's1',
      name: 'Салон на Кипиловича',
      address: 'г. Мурманск ул. Книповича д. 25',
      phone: null,
      images: [],
      sortOrder: 0,
      isPublished: true,
      workingHoursMode: 'OFFICE',
      managers: [
        // Без учёта времени
        manager('m1', 'Татьяна'),
        // С учётом времени: день открыт
        manager('m2', 'Марина', { isOpen: true, endsAt: ENDS_AT }),
        // С учётом времени: день не открыт
        manager('m3', 'Ольга', { isOpen: false, endsAt: ENDS_AT }),
      ],
    },
  ],
};

describe('ContactsPageView — кружок «на работе» у имени менеджера', () => {
  it('залит у менеджера на работе, без заливки — когда день не открыт, у менеджера без учёта — кружка нет', () => {
    const { container } = render(<ContactsPageView data={data} />);
    const page = within(container);

    const marina = page.getByText('Марина');
    const dot = within(marina).getByRole('img', { name: 'Я уже на работе' });
    expect(dot.className).toContain('dotAtWork');

    const olga = page.getByText('Ольга');
    expect(within(olga).getByRole('img', { name: 'Пока не на работе' }).className).not.toContain(
      'dotAtWork'
    );

    expect(page.getByText('Татьяна').querySelector('[role="img"]')).toBeNull();
  });
});
