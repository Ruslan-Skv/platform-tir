'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';

import {
  ServiceCatalogData,
  getServiceCatalog,
  getServiceCatalogCategory,
  getServiceCatalogMenu,
} from '@/shared/api/service-catalog';

export const SERVICE_CATALOG_QUERY_KEY = ['service-catalog'] as const;
export const SERVICE_CATALOG_MENU_QUERY_KEY = [...SERVICE_CATALOG_QUERY_KEY, 'menu'] as const;

export const serviceCatalogCategoryQueryKey = (slug: string) =>
  ['service-catalog', 'category', slug] as const;

const SERVICE_CATALOG_STALE_TIME = 60_000;
const SERVICE_CATALOG_GC_TIME = 5 * 60_000;

/** SSR-данные каталога ускоряют первую отрисовку, на клиенте react-query их обновляет. */
export function useServiceCatalog(initialData?: ServiceCatalogData | null) {
  return useQuery({
    queryKey: SERVICE_CATALOG_QUERY_KEY,
    queryFn: getServiceCatalog,
    staleTime: SERVICE_CATALOG_STALE_TIME,
    gcTime: SERVICE_CATALOG_GC_TIME,
    ...(initialData ? { initialData } : {}),
  });
}

/** Категории для выпадающего меню в шапке — отдельный лёгкий запрос вместо всего каталога. */
export function useServiceCatalogMenu() {
  return useQuery({
    queryKey: SERVICE_CATALOG_MENU_QUERY_KEY,
    queryFn: getServiceCatalogMenu,
    staleTime: SERVICE_CATALOG_STALE_TIME,
    gcTime: SERVICE_CATALOG_GC_TIME,
  });
}

export function useServiceCatalogCategory(slug: string) {
  return useQuery({
    queryKey: serviceCatalogCategoryQueryKey(slug),
    queryFn: () => getServiceCatalogCategory(slug),
    staleTime: SERVICE_CATALOG_STALE_TIME,
    gcTime: SERVICE_CATALOG_GC_TIME,
    placeholderData: keepPreviousData,
  });
}
