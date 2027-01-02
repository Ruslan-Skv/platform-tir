import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { INSTANCE_SETUP_DISMISSED_KEY } from '@/shared/config/instance-setup';
import type { AdminCompanyProfile } from '@/shared/types/company-profile';

import { InstanceSetupPageView } from './InstanceSetupPageView';

const mockPush = jest.fn();
const mockUpdateCompany = jest.fn();
const mockRevalidate = jest.fn();
const mockUpdateSeller = jest.fn();
const mockSetCompany = jest.fn();

const EMPTY_PROFILE: AdminCompanyProfile = {
  name: '',
  shortName: '',
  city: '',
  phone: '',
  email: '',
  configuredDomain: '',
  domain: 'localhost:3000',
  siteUrl: 'http://localhost:3000',
  logoUrl: null,
  logoDarkUrl: null,
  brandPreset: '',
  faviconUrl: null,
  icon192Url: null,
  icon512Url: null,
  ogImageUrl: null,
  yandexMetrikaCounterId: null,
  updatedAt: '2027-01-01T00:00:00.000Z',
  updatedBy: null,
};

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

// Стили-модули в jest не транслируются: достаточно имён классов
jest.mock('./InstanceSetupPage.module.css', mockCssProxy);
jest.mock('../CompanySettingsPage.module.css', mockCssProxy);
jest.mock('../../seller-legal/SellerLegalSettingsPage.module.css', mockCssProxy);
jest.mock('../../shared/SettingsPage.module.css', mockCssProxy);
jest.mock('@/shared/ui/admin/AdminFormMessage/AdminFormMessage.module.css', mockCssProxy);
jest.mock('@/shared/ui/admin/AdminSaveNotice/AdminSaveNotice.module.css', mockCssProxy);

/** Ответ сервера: сохранённые значения, домен — как их вернул бы бэкенд. */
const savedProfile = (payload: Record<string, unknown>): AdminCompanyProfile => ({
  ...EMPTY_PROFILE,
  ...payload,
  configuredDomain: String(payload.domain ?? ''),
  domain: String(payload.domain ?? '') || 'localhost:3000',
});

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
}));
jest.mock('next/link', () => {
  function MockLink({ href, children }: { href: string; children?: React.ReactNode }) {
    return <a href={href}>{children}</a>;
  }
  return MockLink;
});
jest.mock('@/shared/api/company', () => ({
  getAdminCompanyProfile: jest.fn(async () => EMPTY_PROFILE),
  updateAdminCompanyProfile: (...args: unknown[]) => mockUpdateCompany(...args),
  revalidateCompanyProfileCache: (...args: unknown[]) => mockRevalidate(...args),
}));
jest.mock('@/shared/api/seller-legal', () => ({
  getAdminSellerLegal: jest.fn(async () => ({
    pageTitle: 'Информация о продавце',
    legalName: '',
    entityType: 'IP',
    inn: '',
    ogrn: '',
    ogrnLabel: 'ОГРНИП',
    legalAddress: '',
    phone: '',
    email: '',
    isPublished: false,
    isConfigured: false,
  })),
  updateAdminSellerLegal: (...args: unknown[]) => mockUpdateSeller(...args),
}));
jest.mock('@/shared/lib/contexts/SitePublicConfigContext', () => ({
  useSitePublicConfig: () => ({ setCompany: mockSetCompany }),
}));

async function renderLoaded() {
  render(<InstanceSetupPageView />);
  return screen.findByLabelText('Полное название');
}

const nextButton = () => screen.getByRole('button', { name: 'Сохранить и продолжить' });

async function fillCompanyAndContinue(name = 'Новая компания', city = 'Тестовск') {
  fireEvent.change(screen.getByLabelText('Полное название'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('Город'), { target: { value: city } });
  fireEvent.click(nextButton());
  await waitFor(() => expect(screen.getByText('Логотип, светлая тема')).toBeInTheDocument());
}

describe('InstanceSetupPageView — мастер первого входа', () => {
  beforeEach(() => {
    mockUpdateCompany.mockImplementation(async (payload: Record<string, unknown>) =>
      savedProfile(payload)
    );
    mockUpdateSeller.mockResolvedValue({});
    window.scrollTo = jest.fn();
  });

  afterEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
  });

  it('первый шаг — компания: поля пустые, название и город обязательны', async () => {
    const nameInput = await renderLoaded();

    expect(nameInput).toHaveValue('');
    expect(nameInput).toBeRequired();
    expect(screen.getByLabelText('Город')).toBeRequired();
    expect(screen.getByTestId('setup-step-company')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText('Заполнить позже')).toBeInTheDocument();
  });

  it('сохраняет компанию с обрезанными пробелами, обновляет бренд и ведёт к логотипу', async () => {
    await renderLoaded();

    fireEvent.change(screen.getByLabelText('Полное название'), {
      target: { value: '  Новая компания  ' },
    });
    fireEvent.change(screen.getByLabelText('Город'), { target: { value: ' Тестовск ' } });
    fireEvent.change(screen.getByLabelText('Телефон'), { target: { value: '+7 900 000-00-00' } });
    fireEvent.click(nextButton());

    await waitFor(() =>
      expect(mockUpdateCompany).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Новая компания',
          city: 'Тестовск',
          phone: '+7 900 000-00-00',
          domain: '',
        })
      )
    );
    expect(await screen.findByText('Логотип, светлая тема')).toBeInTheDocument();
    expect(mockSetCompany).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Новая компания', city: 'Тестовск' })
    );
    expect(mockRevalidate).toHaveBeenCalledTimes(1);
    // На шаге логотипа те же поля изображений, что на странице «Компания и бренд»
    expect(screen.getByText('Фавикон')).toBeInTheDocument();
    expect(screen.getByText('Изображение для соцсетей')).toBeInTheDocument();
  });

  it('ошибка сохранения показывается, шаг не меняется', async () => {
    mockUpdateCompany.mockRejectedValueOnce(new Error('Некорректный email'));
    await renderLoaded();

    fireEvent.change(screen.getByLabelText('Полное название'), { target: { value: 'Компания' } });
    fireEvent.change(screen.getByLabelText('Город'), { target: { value: 'Город' } });
    fireEvent.click(nextButton());

    expect(await screen.findByText('Некорректный email')).toBeInTheDocument();
    expect(screen.getByLabelText('Полное название')).toBeInTheDocument();
  });

  it('«Заполнить позже» запоминает отказ до конца сеанса и уходит в админку', async () => {
    await renderLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Заполнить позже' }));

    expect(sessionStorage.getItem(INSTANCE_SETUP_DISMISSED_KEY)).toBe('1');
    expect(mockPush).toHaveBeenCalledWith('/admin');
  });

  it('продавца можно пропустить; последний шаг — итог и переход в админку', async () => {
    await renderLoaded();
    await fillCompanyAndContinue();

    fireEvent.click(nextButton()); // логотипы — без изменений
    await screen.findByLabelText('Полное наименование продавца');

    fireEvent.click(screen.getByRole('button', { name: 'Пропустить шаг' }));

    expect(await screen.findByRole('heading', { name: 'Экземпляр настроен' })).toBeInTheDocument();
    expect(screen.getByText('Новая компания, Тестовск')).toBeInTheDocument();
    expect(screen.getByText('стандартный (текст)')).toBeInTheDocument();
    expect(screen.getByText('не заполнено')).toBeInTheDocument();
    expect(mockUpdateSeller).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Заполнить позже' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Перейти в админку' }));
    expect(mockPush).toHaveBeenCalledWith('/admin');
  });

  it('реквизиты продавца сохраняются с введёнными значениями', async () => {
    await renderLoaded();
    await fillCompanyAndContinue();
    fireEvent.click(nextButton());

    const legalName = await screen.findByLabelText('Полное наименование продавца');
    fireEvent.change(legalName, { target: { value: 'ИП Иванов И.И.' } });
    fireEvent.change(screen.getByLabelText('ОГРНИП'), { target: { value: '325150000000000' } });
    fireEvent.change(screen.getByLabelText('Юридический адрес'), {
      target: { value: 'г. Тестовск, ул. Примерная, 1' },
    });
    fireEvent.change(screen.getByLabelText('Контактный телефон'), {
      target: { value: '+7 900 000-00-00' },
    });
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'sale@example.ru' } });
    fireEvent.click(nextButton());

    await waitFor(() =>
      expect(mockUpdateSeller).toHaveBeenCalledWith(
        expect.objectContaining({
          legalName: 'ИП Иванов И.И.',
          ogrn: '325150000000000',
          legalAddress: 'г. Тестовск, ул. Примерная, 1',
          isPublished: true,
        })
      )
    );
    expect(await screen.findByRole('heading', { name: 'Экземпляр настроен' })).toBeInTheDocument();
    expect(screen.getByText('ИП Иванов И.И.')).toBeInTheDocument();
  });

  it('к пройденному шагу можно вернуться по шагателю', async () => {
    await renderLoaded();
    await fillCompanyAndContinue();

    fireEvent.click(screen.getByRole('button', { name: 'Вернуться к шагу «Компания»' }));

    expect(await screen.findByLabelText('Полное название')).toHaveValue('Новая компания');
    expect(screen.queryByRole('button', { name: 'Назад' })).not.toBeInTheDocument();
  });
});
