import { apiFetch } from '@/shared/lib/api-fetch';
import { serverFetch } from '@/shared/lib/fetch-with-timeout';

import {
  COMPANY_IMAGE_MAX_BYTES,
  getAdminCompanyProfile,
  revalidateCompanyProfileCache,
  updateAdminCompanyProfile,
  uploadCompanyImage,
} from './admin-company-profile';
import {
  COMPANY_PROFILE_CACHE_TAG,
  EMPTY_COMPANY_PROFILE,
  FALLBACK_SITE_TITLE,
  fetchCompanyProfile,
  resolveShortSiteName,
  resolveSiteName,
  toCompanyProfile,
} from './company-profile';

jest.mock('@/shared/lib/fetch-with-timeout', () => ({ serverFetch: jest.fn() }));
jest.mock('@/shared/lib/server-api-base-url', () => ({
  getServerApiBaseUrl: () => 'http://backend:3001/api/v1',
}));
jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));

const serverFetchMock = serverFetch as jest.Mock;
const apiFetchMock = apiFetch as jest.Mock;

const apiProfile = {
  name: 'Территория интерьерных решений',
  shortName: 'ТИР',
  city: 'Мурманск',
  phone: '8 (8152) 60-12-70',
  email: 'mail@example.ru',
  domain: 'example.ru',
  siteUrl: 'https://example.ru',
  logoUrl: '/uploads/company/brand-1.svg',
  logoDarkUrl: null,
  brandPreset: '',
  icon192Url: null,
  icon512Url: null,
  faviconUrl: null,
  ogImageUrl: null,
  yandexMetrikaCounterId: null,
};

const response = (ok: boolean, data: unknown) => ({ ok, json: async () => data });

describe('company profile API', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('toCompanyProfile', () => {
    it('полный ответ → профиль', () => {
      expect(toCompanyProfile(apiProfile)).toEqual(apiProfile);
    });

    it('нет обязательного поля — null (старый бэкенд не должен ломать сайт)', () => {
      const withoutName: Record<string, unknown> = { ...apiProfile };
      delete withoutName.name;

      expect(toCompanyProfile(withoutName)).toBeNull();
      expect(toCompanyProfile(undefined)).toBeNull();
      expect(toCompanyProfile('строка')).toBeNull();
    });

    it('поля, которых старый бэкенд не знает: отсутствие — пусто, неверный тип — null', () => {
      const older: Record<string, unknown> = { ...apiProfile };
      delete older.faviconUrl;
      delete older.ogImageUrl;

      expect(toCompanyProfile(older)).toEqual({
        ...apiProfile,
        faviconUrl: null,
        ogImageUrl: null,
      });
      expect(toCompanyProfile({ ...apiProfile, ogImageUrl: 123 })).toBeNull();
    });

    it('в nullable-поле допустимы только строка или null', () => {
      expect(toCompanyProfile({ ...apiProfile, logoUrl: 123 })).toBeNull();
      expect(toCompanyProfile({ ...apiProfile, icon192Url: '/icons/a.png' })).toMatchObject({
        icon192Url: '/icons/a.png',
      });
    });
  });

  describe('resolveSiteName / resolveShortSiteName', () => {
    it('подставляет полное название и запасной заголовок', () => {
      expect(resolveSiteName(apiProfile)).toBe('Территория интерьерных решений');
      expect(resolveSiteName(EMPTY_COMPANY_PROFILE)).toBe(FALLBACK_SITE_TITLE);
    });

    it('короткое название → полное → запасное', () => {
      expect(resolveShortSiteName(apiProfile)).toBe('ТИР');
      expect(resolveShortSiteName({ ...apiProfile, shortName: '  ' })).toBe(
        'Территория интерьерных решений'
      );
      expect(resolveShortSiteName(EMPTY_COMPANY_PROFILE)).toBe(FALLBACK_SITE_TITLE);
    });
  });

  describe('fetchCompanyProfile — SSR', () => {
    it('запрашивает профиль с тегом кэша', async () => {
      serverFetchMock.mockResolvedValue(response(true, apiProfile));

      expect(await fetchCompanyProfile()).toEqual(apiProfile);
      expect(serverFetchMock).toHaveBeenCalledWith(
        'http://backend:3001/api/v1/company-profile',
        expect.objectContaining({ next: { revalidate: 300, tags: [COMPANY_PROFILE_CACHE_TAG] } })
      );
    });

    it('ошибка бэкенда или сети — null', async () => {
      serverFetchMock.mockResolvedValueOnce(response(false, {}));
      serverFetchMock.mockRejectedValueOnce(new Error('timeout'));

      expect(await fetchCompanyProfile()).toBeNull();
      expect(await fetchCompanyProfile()).toBeNull();
    });
  });

  describe('admin company profile API', () => {
    const adminProfile = {
      ...apiProfile,
      configuredDomain: 'example.ru',
      updatedAt: '2027-01-01T00:00:00.000Z',
      updatedBy: { id: 'u1', firstName: 'Иван', lastName: null },
    };

    it('getAdminCompanyProfile возвращает профиль со служебными полями', async () => {
      apiFetchMock.mockResolvedValue(response(true, adminProfile));

      expect(await getAdminCompanyProfile()).toEqual(adminProfile);
    });

    it('getAdminCompanyProfile: пустой или неполный ответ — ошибка', async () => {
      apiFetchMock.mockResolvedValueOnce(response(false, {}));
      apiFetchMock.mockResolvedValueOnce(response(true, { name: 'без остальных полей' }));

      await expect(getAdminCompanyProfile()).rejects.toThrow(
        'Не удалось загрузить профиль компании'
      );
      await expect(getAdminCompanyProfile()).rejects.toThrow(
        'Не удалось загрузить профиль компании'
      );
    });

    it('updateAdminCompanyProfile отправляет PATCH и возвращает сохранённый профиль', async () => {
      apiFetchMock.mockResolvedValue(response(true, adminProfile));

      await updateAdminCompanyProfile({ name: 'Новое название', domain: 'new-site.ru' });

      expect(apiFetchMock).toHaveBeenCalledWith(
        'http://localhost:3001/api/v1/admin/company-profile',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ name: 'Новое название', domain: 'new-site.ru' }),
        })
      );
    });

    it('updateAdminCompanyProfile показывает сообщение бэкенда', async () => {
      apiFetchMock.mockResolvedValue(response(false, { message: 'Некорректный email' }));

      await expect(updateAdminCompanyProfile({ email: 'x' })).rejects.toThrow('Некорректный email');
    });

    it('uploadCompanyImage отправляет файл и возвращает адрес', async () => {
      apiFetchMock.mockResolvedValue(response(true, { imageUrl: '/uploads/company/brand-2.png' }));
      const file = new File(['abc'], 'logo.png', { type: 'image/png' });

      const url = await uploadCompanyImage(file);

      expect(url).toBe('/uploads/company/brand-2.png');
      const [, init] = apiFetchMock.mock.calls[0] as [string, RequestInit];
      expect(apiFetchMock.mock.calls[0][0]).toBe(
        'http://localhost:3001/api/v1/admin/company-profile/upload'
      );
      expect(init.method).toBe('POST');
      expect(init.body).toBeInstanceOf(FormData);
      expect((init.body as FormData).get('file')).toBe(file);
    });

    it('uploadCompanyImage: файл больше 5 МБ не отправляется', async () => {
      const big = { size: COMPANY_IMAGE_MAX_BYTES + 1 } as File;

      await expect(uploadCompanyImage(big)).rejects.toThrow('Файл больше 5 МБ');
      expect(apiFetchMock).not.toHaveBeenCalled();
    });

    it('uploadCompanyImage: бэкенд не вернул адрес — ошибка', async () => {
      apiFetchMock.mockResolvedValueOnce(response(false, { message: 'Допустимы изображения' }));
      apiFetchMock.mockResolvedValueOnce(response(true, {}));

      await expect(uploadCompanyImage(new File(['a'], 'a.txt'))).rejects.toThrow(
        'Допустимы изображения'
      );
      await expect(uploadCompanyImage(new File(['a'], 'a.png'))).rejects.toThrow(
        'Ошибка загрузки файла'
      );
    });

    it('revalidateCompanyProfileCache сбрасывает кэш по тегу и не ждёт ответа', async () => {
      apiFetchMock.mockResolvedValue(response(true, { revalidated: true }));

      revalidateCompanyProfileCache();
      await Promise.resolve();

      expect(apiFetchMock).toHaveBeenCalledWith(
        '/api/revalidate',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ tags: [COMPANY_PROFILE_CACHE_TAG] }),
        })
      );
    });
  });
});
