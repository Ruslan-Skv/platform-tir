/**
 * Профиль компании-владельца экземпляра: GET /company-profile
 * или блок `company` публичной конфигурации (GET /site-public/config).
 */
export interface CompanyProfile {
  /** Полное название; пусто, пока профиль не заполнен */
  name: string;
  /** Короткое название для логотипа и PWA; если не задано — полное */
  shortName: string;
  city: string;
  phone: string;
  email: string;
  /** Домен без протокола: из профиля или из SITE_URL бэкенда */
  domain: string;
  /** Адрес сайта с протоколом, без слеша в конце */
  siteUrl: string;
  logoUrl: string | null;
  logoDarkUrl: string | null;
  /** Пресет встроенных фирменных материалов («tir» — логотип и фото-макет для экземпляра, работавшего до профиля компании); пусто — логотип из logoUrl или короткое название */
  brandPreset: string;
  icon192Url: string | null;
  icon512Url: string | null;
  /** Фавикон (ICO, PNG или SVG) — значок вкладки браузера; null — стандартный */
  faviconUrl: string | null;
  /** Изображение для соцсетей (Open Graph), 1200×630; null — стандартная карточка */
  ogImageUrl: string | null;
  /** Номер счётчика Яндекс.Метрики (цифры); null — счётчик не подключается */
  yandexMetrikaCounterId: string | null;
}

/** Профиль для админки (GET и PATCH /admin/company-profile). */
export interface AdminCompanyProfile extends CompanyProfile {
  /** Домен, указанный в профиле (без подстановки из SITE_URL) */
  configuredDomain: string;
  updatedAt: string;
  updatedBy: { id: string; firstName: string | null; lastName: string | null } | null;
}

export type UpdateCompanyProfile = Partial<
  Pick<
    CompanyProfile,
    | 'name'
    | 'shortName'
    | 'city'
    | 'phone'
    | 'email'
    | 'logoUrl'
    | 'logoDarkUrl'
    | 'faviconUrl'
    | 'icon192Url'
    | 'icon512Url'
    | 'ogImageUrl'
    | 'yandexMetrikaCounterId'
  >
> & {
  /** Домен сайта с протоколом или без; пустая строка — брать из SITE_URL */
  domain?: string;
};

/** Те же ограничения, что в DTO бэкенда (UpdateCompanyProfileDto). */
export const COMPANY_PROFILE_MAX_LENGTH = {
  name: 200,
  shortName: 50,
  city: 100,
  phone: 50,
  email: 254,
  domain: 253,
  yandexMetrikaCounterId: 10,
} as const;
