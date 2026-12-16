/**
 * Страница «SEO главной страницы»: заголовок и описание главной страницы сохраняются одним
 * запросом. Стили-модули в jest не транслируются: достаточно имён классов. API подменён.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ReactNode } from 'react';

import { getAdminSiteSeo, revalidateSiteSeoCache, updateAdminSiteSeo } from '@/shared/api/site-seo';

import { SiteSeoSettingsPageView } from './SiteSeoSettingsPageView';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./SiteSeoSettingsPage.module.css', mockCssProxy);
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

jest.mock('@/shared/api/site-seo', () => ({
  getAdminSiteSeo: jest.fn(),
  updateAdminSiteSeo: jest.fn(),
  revalidateSiteSeoCache: jest.fn(),
}));

const mockedGetSiteSeo = getAdminSiteSeo as jest.Mock;
const mockedUpdateSiteSeo = updateAdminSiteSeo as jest.Mock;
const mockedRevalidate = revalidateSiteSeoCache as jest.Mock;

const ADMIN_SEO = {
  metaTitle: 'Текущий заголовок',
  metaDescription: 'Текущее описание',
  defaults: {
    metaTitle: 'Территория интерьерных решений',
    metaDescription: 'Платформа для дизайна интерьеров и покупки товаров',
  },
};

const titleInput = () => screen.getByRole('textbox', { name: 'Заголовок (title)' });
const descriptionInput = () => screen.getByRole('textbox', { name: 'Описание (description)' });

async function renderLoaded() {
  render(<SiteSeoSettingsPageView />);
  await screen.findByRole('textbox', { name: 'Заголовок (title)' });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSiteSeo.mockResolvedValue(ADMIN_SEO);
  mockedUpdateSiteSeo.mockResolvedValue(ADMIN_SEO);
});

describe('SiteSeoSettingsPageView', () => {
  it('показывает сохранённые заголовок и описание', async () => {
    await renderLoaded();

    expect(screen.getByRole('heading', { name: 'SEO главной страницы' })).toBeInTheDocument();
    expect(titleInput()).toHaveValue('Текущий заголовок');
    expect(descriptionInput()).toHaveValue('Текущее описание');
  });

  it('сохраняет оба поля без пробелов по краям и сбрасывает кэш главной страницы', async () => {
    await renderLoaded();

    fireEvent.change(titleInput(), { target: { value: '  Новый заголовок  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(mockedUpdateSiteSeo).toHaveBeenCalledTimes(1);
    });
    expect(mockedUpdateSiteSeo).toHaveBeenCalledWith({
      metaTitle: 'Новый заголовок',
      metaDescription: 'Текущее описание',
    });
    expect(mockedRevalidate).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Сохранено')).toBeInTheDocument();
    // После сохранения значения перечитываются с сервера
    expect(mockedGetSiteSeo).toHaveBeenCalledTimes(2);
  });

  it('«Вернуть значения по умолчанию» подставляет их в поля, но не сохраняет', async () => {
    await renderLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Вернуть значения по умолчанию' }));

    expect(titleInput()).toHaveValue(ADMIN_SEO.defaults.metaTitle);
    expect(descriptionInput()).toHaveValue(ADMIN_SEO.defaults.metaDescription);
    expect(mockedUpdateSiteSeo).not.toHaveBeenCalled();
    expect(mockedRevalidate).not.toHaveBeenCalled();
  });

  it('подсказывает, когда заголовок длиннее рекомендованного', async () => {
    await renderLoaded();

    expect(screen.getByText('17 из рекомендуемых 60')).toBeInTheDocument();

    fireEvent.change(titleInput(), { target: { value: 'а'.repeat(61) } });

    expect(screen.getByText('61 — длиннее рекомендованных 60')).toBeInTheDocument();
  });

  it('показывает ошибку сохранения и оставляет введённое', async () => {
    mockedUpdateSiteSeo.mockRejectedValue(new Error('Заголовок длиннее 120 символов'));

    await renderLoaded();

    fireEvent.change(titleInput(), { target: { value: 'Слишком длинный заголовок' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Заголовок длиннее 120 символов')).toBeInTheDocument();
    expect(titleInput()).toHaveValue('Слишком длинный заголовок');
    expect(mockedRevalidate).not.toHaveBeenCalled();
  });

  it('когда настройки не загрузились — сообщение вместо формы', async () => {
    mockedGetSiteSeo.mockRejectedValue(new Error('Бэкенд недоступен'));

    render(<SiteSeoSettingsPageView />);

    expect(await screen.findByText('Не удалось загрузить настройки')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  });
});
