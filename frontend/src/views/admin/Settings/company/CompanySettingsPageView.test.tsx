/**
 * Страница «Компания и бренд»: профиль компании сохраняется одним запросом, изображения
 * загружаются сразу. Стили-модули в jest не транслируются: достаточно имён классов. API подменён.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ReactNode } from 'react';

import {
  getAdminCompanyProfile,
  revalidateCompanyProfileCache,
  updateAdminCompanyProfile,
  uploadCompanyImage,
} from '@/shared/api/company';

import { CompanySettingsPageView } from './CompanySettingsPageView';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./CompanySettingsPage.module.css', mockCssProxy);
jest.mock('../shared/SettingsPage.module.css', mockCssProxy);
// Стили общих блоков страницы настроек
jest.mock('@/shared/ui/admin/AdminFormMessage/AdminFormMessage.module.css', mockCssProxy);
jest.mock('@/shared/ui/admin/AdminSaveNotice/AdminSaveNotice.module.css', mockCssProxy);

jest.mock('next/link', () => {
  // Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
  function MockLink({ href, children }: { href: string; children?: ReactNode }) {
    return <a href={href}>{children}</a>;
  }
  return MockLink;
});

jest.mock('@/shared/api/company', () => ({
  ...jest.requireActual('@/shared/api/company'),
  getAdminCompanyProfile: jest.fn(),
  updateAdminCompanyProfile: jest.fn(),
  uploadCompanyImage: jest.fn(),
  revalidateCompanyProfileCache: jest.fn(),
}));

const mockedGetProfile = getAdminCompanyProfile as jest.Mock;
const mockedUpdateProfile = updateAdminCompanyProfile as jest.Mock;
const mockedUpload = uploadCompanyImage as jest.Mock;
const mockedRevalidate = revalidateCompanyProfileCache as jest.Mock;

const ADMIN_PROFILE = {
  name: 'Территория интерьерных решений',
  shortName: 'ТИР',
  city: 'Мурманск',
  phone: '8 (8152) 60-12-70',
  email: 'mail@example.ru',
  configuredDomain: '',
  domain: 'example.ru',
  siteUrl: 'https://example.ru',
  logoUrl: '/uploads/company/brand-1.svg',
  logoDarkUrl: null,
  icon192Url: null,
  icon512Url: null,
  faviconUrl: null,
  ogImageUrl: null,
  updatedAt: '2027-01-01T10:00:00.000Z',
  updatedBy: { id: 'u1', firstName: 'Иван', lastName: 'Петров' },
};

const textField = (name: string) => screen.getByRole('textbox', { name });
const logoPreview = () => screen.getByRole('img', { name: 'Логотип, светлая тема' });

async function renderLoaded() {
  render(<CompanySettingsPageView />);
  await screen.findByRole('textbox', { name: 'Полное название' });
}

async function clickSave() {
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  await waitFor(() => expect(mockedUpdateProfile).toHaveBeenCalledTimes(1));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetProfile.mockResolvedValue(ADMIN_PROFILE);
  mockedUpdateProfile.mockResolvedValue(ADMIN_PROFILE);
});

describe('CompanySettingsPageView', () => {
  it('показывает сохранённые значения профиля', async () => {
    await renderLoaded();

    expect(screen.getByRole('heading', { name: 'Компания и бренд' })).toBeInTheDocument();
    expect(textField('Полное название')).toHaveValue('Территория интерьерных решений');
    expect(textField('Короткое название')).toHaveValue('ТИР');
    expect(textField('Город')).toHaveValue('Мурманск');
    expect(textField('Телефон')).toHaveValue('8 (8152) 60-12-70');
    expect(screen.getByRole('textbox', { name: 'E-mail' })).toHaveValue('mail@example.ru');
    expect(logoPreview()).toHaveAttribute('src', '/uploads/company/brand-1.svg');
    expect(screen.getByText('Иван Петров', { exact: false })).toBeInTheDocument();
  });

  it('подсказывает, какой домен используется, пока поле пустое', async () => {
    await renderLoaded();

    expect(
      screen.getByText(/Не указан — берётся адрес сайта из настроек сервера/)
    ).toHaveTextContent('example.ru');
  });

  it('сохраняет все поля без пробелов по краям и сбрасывает кэш профиля', async () => {
    await renderLoaded();

    fireEvent.change(textField('Полное название'), { target: { value: '  Новое название  ' } });
    fireEvent.change(textField('Город'), { target: { value: ' Москва ' } });
    await clickSave();

    expect(mockedUpdateProfile).toHaveBeenCalledWith({
      name: 'Новое название',
      shortName: 'ТИР',
      city: 'Москва',
      phone: '8 (8152) 60-12-70',
      email: 'mail@example.ru',
      domain: '',
      logoUrl: '/uploads/company/brand-1.svg',
      logoDarkUrl: '',
      faviconUrl: '',
      icon192Url: '',
      icon512Url: '',
      ogImageUrl: '',
      yandexMetrikaCounterId: '',
    });
    expect(mockedRevalidate).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Сохранено')).toBeInTheDocument();
  });

  it('загружает изображение и подставляет адрес в профиль', async () => {
    mockedUpload.mockResolvedValue('/uploads/company/brand-2.png');
    await renderLoaded();

    const file = new File(['png'], 'icon.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('company-profile-icon192Url-input'), {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'Иконка 192×192' })).toHaveAttribute(
        'src',
        '/uploads/company/brand-2.png'
      );
    });
    expect(mockedUpload).toHaveBeenCalledWith(file);

    await clickSave();
    expect(mockedUpdateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ icon192Url: '/uploads/company/brand-2.png' })
    );
  });

  it('«Удалить» очищает изображение: в профиль уходит пустая строка', async () => {
    await renderLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    expect(screen.queryByRole('img', { name: 'Логотип, светлая тема' })).not.toBeInTheDocument();

    await clickSave();
    expect(mockedUpdateProfile).toHaveBeenCalledWith(expect.objectContaining({ logoUrl: '' }));
  });

  it('файл неподходящего типа или слишком большой не отправляется', async () => {
    await renderLoaded();
    const input = screen.getByTestId('company-profile-logoUrl-input');

    fireEvent.change(input, {
      target: { files: [new File(['x'], 'doc.pdf', { type: 'application/pdf' })] },
    });
    expect(
      await screen.findByText('Допустимы изображения: jpg, png, webp, svg, ico')
    ).toBeInTheDocument();

    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [big] } });
    expect(await screen.findByText('Файл больше 5 МБ')).toBeInTheDocument();

    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('фавикон принимается в ICO и подставляется в профиль', async () => {
    mockedUpload.mockResolvedValue('/uploads/company/brand-3.ico');
    await renderLoaded();

    const ico = new File(['ico'], 'favicon.ico', { type: 'image/x-icon' });
    fireEvent.change(screen.getByTestId('company-profile-faviconUrl-input'), {
      target: { files: [ico] },
    });

    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'Фавикон' })).toHaveAttribute(
        'src',
        '/uploads/company/brand-3.ico'
      );
    });
    expect(screen.getByTestId('company-profile-faviconUrl-input')).toHaveAttribute(
      'accept',
      expect.stringContaining('.ico')
    );

    await clickSave();
    expect(mockedUpdateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ faviconUrl: '/uploads/company/brand-3.ico' })
    );
  });

  it('показывает ошибку сохранения и оставляет введённое', async () => {
    mockedUpdateProfile.mockRejectedValue(new Error('Некорректный email'));

    await renderLoaded();

    fireEvent.change(textField('Полное название'), { target: { value: 'Другое название' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Некорректный email')).toBeInTheDocument();
    expect(textField('Полное название')).toHaveValue('Другое название');
    expect(mockedRevalidate).not.toHaveBeenCalled();
  });

  it('когда профиль не загрузился — сообщение вместо формы', async () => {
    mockedGetProfile.mockRejectedValue(new Error('Бэкенд недоступен'));

    render(<CompanySettingsPageView />);

    expect(await screen.findByText('Не удалось загрузить профиль компании')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  });
});
