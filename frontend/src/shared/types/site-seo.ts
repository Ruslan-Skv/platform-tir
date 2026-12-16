/** SEO главной страницы (GET /site-seo). */
export interface SiteSeo {
  metaTitle: string;
  metaDescription: string;
}

/** SEO главной страницы для админки (GET и PATCH /admin/settings/site-seo). */
export interface AdminSiteSeo extends SiteSeo {
  /** Значения по умолчанию — кнопка «Вернуть значения по умолчанию». */
  defaults: SiteSeo;
}

export type UpdateSiteSeo = Partial<SiteSeo>;

/** Те же ограничения, что в DTO бэкенда (UpdateSiteSeoDto). */
export const SITE_SEO_MAX_LENGTH = {
  metaTitle: 120,
  metaDescription: 300,
} as const;
