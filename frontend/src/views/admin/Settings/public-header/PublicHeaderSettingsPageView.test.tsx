/**
 * Страница «Шапка публичного сайта»: вариант шапки на компьютере и вариант отображения меню
 * на телефоне — сохраняются одним запросом. Стили-модули в jest не транслируются: достаточно
 * имён классов. API подменён.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ReactNode } from 'react';

import {
  getAdminSitePublicSettings,
  updateAdminSitePublicSettings,
} from '@/shared/api/admin-site-public';

import { PublicHeaderSettingsPageView } from './PublicHeaderSettingsPageView';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./PublicHeaderSettingsPage.module.css', mockCssProxy);

const mockState = {
  role: 'SUPER_ADMIN',
};

jest.mock('@/features/auth', () => ({
  useAuth: () => ({ user: { role: mockState.role } }),
}));

jest.mock('next/link', () => {
  // Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
  function MockLink({ href, children }: { href: string; children?: ReactNode }) {
    return <a href={href}>{children}</a>;
  }
  return MockLink;
});

jest.mock('@/shared/api/admin-site-public', () => ({
  getAdminSitePublicSettings: jest.fn(),
  updateAdminSitePublicSettings: jest.fn(),
}));

const mockedGetSettings = getAdminSitePublicSettings as jest.Mock;
const mockedUpdateSettings = updateAdminSitePublicSettings as jest.Mock;

const desktopRadio = (name: RegExp) => screen.getByRole('radio', { name });
const mobileRadio = (name: RegExp) => screen.getByRole('radio', { name });

beforeEach(() => {
  mockState.role = 'SUPER_ADMIN';
  jest.clearAllMocks();
  mockedGetSettings.mockResolvedValue({
    id: 'main',
    rolesShowAdminLink: null,
    headerVariant: 'classic',
    mobileViewVariant: 'classic',
    updatedAt: '2026-12-13T00:00:00.000Z',
  });
  mockedUpdateSettings.mockResolvedValue({});
});

async function renderLoaded() {
  render(<PublicHeaderSettingsPageView />);
  await screen.findByRole('radio', { name: /^Классическая/ });
}

describe('PublicHeaderSettingsPageView', () => {
  it('показывает оба переключателя с сохранёнными значениями', async () => {
    mockedGetSettings.mockResolvedValue({
      id: 'main',
      rolesShowAdminLink: null,
      headerVariant: 'sticky',
      mobileViewVariant: 'floating',
      updatedAt: '2026-12-13T00:00:00.000Z',
    });

    await renderLoaded();

    expect(
      screen.getByRole('heading', { name: 'Вариант шапки на компьютере' })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Шапка и меню на телефоне' })).toBeInTheDocument();
    expect(desktopRadio(/^Классическая/)).not.toBeChecked();
    expect(desktopRadio(/Липкая с трансформацией/)).toBeChecked();
    expect(mobileRadio(/^Классический/)).not.toBeChecked();
    expect(mobileRadio(/«Пилюли» с матовым стеклом/)).toBeChecked();
  });

  it('неизвестные значения варианта читаются как классические', async () => {
    mockedGetSettings.mockResolvedValue({
      id: 'main',
      rolesShowAdminLink: null,
      headerVariant: 'future-variant',
      mobileViewVariant: null,
      updatedAt: '2026-12-13T00:00:00.000Z',
    });

    await renderLoaded();

    expect(desktopRadio(/^Классическая/)).toBeChecked();
    expect(mobileRadio(/^Классический/)).toBeChecked();
  });

  it('сохраняет оба варианта одним запросом', async () => {
    await renderLoaded();

    fireEvent.click(desktopRadio(/Липкая с трансформацией/));
    fireEvent.click(mobileRadio(/«Пилюли» с матовым стеклом/));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(mockedUpdateSettings).toHaveBeenCalledTimes(1);
    });
    expect(mockedUpdateSettings).toHaveBeenCalledWith({
      headerVariant: 'sticky',
      mobileViewVariant: 'floating',
    });
    expect(await screen.findByText('Настройки сохранены')).toBeInTheDocument();
    // После сохранения значения перечитываются с сервера
    expect(mockedGetSettings).toHaveBeenCalledTimes(2);
  });

  it('показывает ошибку сохранения и оставляет выбранное', async () => {
    mockedUpdateSettings.mockRejectedValue(new Error('Бэкенд недоступен'));

    await renderLoaded();

    fireEvent.click(mobileRadio(/«Пилюли» с матовым стеклом/));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Бэкенд недоступен')).toBeInTheDocument();
    expect(mobileRadio(/«Пилюли» с матовым стеклом/)).toBeChecked();
    expect(screen.queryByText('Настройки сохранены')).not.toBeInTheDocument();
  });

  it('не показывает форму, пока настройки не загрузились', async () => {
    mockedGetSettings.mockRejectedValue(new Error('Бэкенд недоступен'));

    render(<PublicHeaderSettingsPageView />);

    expect(await screen.findByText('Загрузка настроек...')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  });

  it('настройка доступна только супер-администратору', async () => {
    mockState.role = 'ADMIN';

    render(<PublicHeaderSettingsPageView />);

    expect(await screen.findByText(/доступна только супер-администратору/)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  });
});
