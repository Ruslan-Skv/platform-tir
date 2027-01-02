import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CompanyProfile } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UpdateCompanyProfileDto } from './dto/update-company-profile.dto';

/** Публичная часть профиля: то, что нужно сайту, договорам и письмам. */
export type EffectiveCompanyProfile = {
  /** Полное название; пусто, если профиль ещё не заполнен */
  name: string;
  /** Короткое название для логотипа и PWA; если не задано — полное */
  shortName: string;
  city: string;
  phone: string;
  email: string;
  /** Домен без протокола: из профиля или из SITE_URL */
  domain: string;
  /** Адрес сайта с протоколом, без слеша в конце */
  siteUrl: string;
  logoUrl: string | null;
  logoDarkUrl: string | null;
  /** Пресет встроенных фирменных материалов («tir» — логотип и фото-макет для экземпляра, работавшего до профиля компании); пусто — логотип из logoUrl или короткое название */
  brandPreset: string;
  icon192Url: string | null;
  icon512Url: string | null;
  /** Фавикон (ICO, PNG или SVG); null — стандартный */
  faviconUrl: string | null;
  /** Изображение для соцсетей (Open Graph); null — стандартная карточка */
  ogImageUrl: string | null;
  /** Номер счётчика Яндекс.Метрики; null — счётчик не подключается */
  yandexMetrikaCounterId: string | null;
};

export type AdminCompanyProfile = EffectiveCompanyProfile & {
  /** Домен, указанный в профиле (без подстановки из SITE_URL) */
  configuredDomain: string;
  updatedAt: Date;
  updatedBy: { id: string; firstName: string | null; lastName: string | null } | null;
};

/** Строка профиля на случай, когда таблица ещё пуста: ничего не вшиваем, всё пустое. */
const EMPTY_PROFILE: Pick<
  CompanyProfile,
  | 'name'
  | 'shortName'
  | 'city'
  | 'phone'
  | 'email'
  | 'domain'
  | 'logoUrl'
  | 'logoDarkUrl'
  | 'brandPreset'
  | 'icon192Url'
  | 'icon512Url'
  | 'faviconUrl'
  | 'ogImageUrl'
  | 'yandexMetrikaCounterId'
> = {
  name: '',
  shortName: '',
  city: '',
  phone: '',
  email: '',
  domain: '',
  logoUrl: null,
  logoDarkUrl: null,
  brandPreset: '',
  icon192Url: null,
  icon512Url: null,
  faviconUrl: null,
  ogImageUrl: null,
  yandexMetrikaCounterId: null,
};

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** Домен без протокола, пути и слешей: «https://site.ru/» → «site.ru». */
export function normalizeDomain(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';
  const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return hostOf(withProtocol);
}

/**
 * Профиль читают и публичные страницы (подвал, SEO, продавец), и договоры — на каждый запрос.
 * Кэш короткий, чтобы правка из админки была видна почти сразу даже на нескольких копиях приложения.
 */
const PROFILE_CACHE_MS = 5_000;

@Injectable()
export class CompanyProfileService {
  private cache: { value: EffectiveCompanyProfile; expiresAt: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Профиль с подстановками: домен из SITE_URL, короткое название из полного. */
  async getEffective(): Promise<EffectiveCompanyProfile> {
    const cached = this.cache;
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.value };
    }

    const row = await this.prisma.companyProfile.findUnique({ where: { id: 'main' } });
    const source = row ?? EMPTY_PROFILE;
    const siteUrl = (this.config.get<string>('SITE_URL') ?? '').trim().replace(/\/+$/, '');
    const name = source.name.trim();
    const profile: EffectiveCompanyProfile = {
      name,
      shortName: source.shortName.trim() || name,
      city: source.city.trim(),
      phone: source.phone.trim(),
      email: source.email.trim(),
      domain: source.domain.trim() || hostOf(siteUrl),
      siteUrl,
      logoUrl: source.logoUrl,
      logoDarkUrl: source.logoDarkUrl,
      brandPreset: source.brandPreset,
      icon192Url: source.icon192Url,
      icon512Url: source.icon512Url,
      faviconUrl: source.faviconUrl,
      ogImageUrl: source.ogImageUrl,
      yandexMetrikaCounterId: source.yandexMetrikaCounterId,
    };
    this.cache = { value: profile, expiresAt: Date.now() + PROFILE_CACHE_MS };
    return { ...profile };
  }

  async getAdmin(): Promise<AdminCompanyProfile> {
    const [row, effective] = await Promise.all([
      this.prisma.companyProfile.findUnique({
        where: { id: 'main' },
        include: { updatedBy: true },
      }),
      this.getEffective(),
    ]);
    return {
      ...effective,
      configuredDomain: row?.domain ?? '',
      updatedAt: row?.updatedAt ?? new Date(0),
      updatedBy: row?.updatedBy
        ? {
            id: row.updatedBy.id,
            firstName: row.updatedBy.firstName,
            lastName: row.updatedBy.lastName,
          }
        : null,
    };
  }

  async update(dto: UpdateCompanyProfileDto, userId: string | null): Promise<AdminCompanyProfile> {
    await this.prisma.companyProfile.upsert({
      where: { id: 'main' },
      create: {
        id: 'main',
        name: dto.name ?? '',
        shortName: dto.shortName ?? '',
        city: dto.city ?? '',
        phone: dto.phone ?? '',
        email: dto.email ?? '',
        domain: dto.domain === undefined ? '' : normalizeDomain(dto.domain),
        logoUrl: dto.logoUrl || null,
        logoDarkUrl: dto.logoDarkUrl || null,
        icon192Url: dto.icon192Url || null,
        icon512Url: dto.icon512Url || null,
        faviconUrl: dto.faviconUrl || null,
        ogImageUrl: dto.ogImageUrl || null,
        yandexMetrikaCounterId: dto.yandexMetrikaCounterId || null,
        updatedById: userId,
      },
      update: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.shortName !== undefined && { shortName: dto.shortName }),
        ...(dto.city !== undefined && { city: dto.city }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.domain !== undefined && { domain: normalizeDomain(dto.domain) }),
        ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl || null }),
        ...(dto.logoDarkUrl !== undefined && { logoDarkUrl: dto.logoDarkUrl || null }),
        ...(dto.icon192Url !== undefined && { icon192Url: dto.icon192Url || null }),
        ...(dto.icon512Url !== undefined && { icon512Url: dto.icon512Url || null }),
        ...(dto.faviconUrl !== undefined && { faviconUrl: dto.faviconUrl || null }),
        ...(dto.ogImageUrl !== undefined && { ogImageUrl: dto.ogImageUrl || null }),
        ...(dto.yandexMetrikaCounterId !== undefined && {
          yandexMetrikaCounterId: dto.yandexMetrikaCounterId || null,
        }),
        updatedById: userId,
      },
    });
    this.cache = null;
    return this.getAdmin();
  }
}
