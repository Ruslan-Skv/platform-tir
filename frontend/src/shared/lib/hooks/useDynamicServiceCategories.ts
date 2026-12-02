'use client';

import { useQueryClient } from '@tanstack/react-query';

import {
  SERVICE_CATALOG_MENU_QUERY_KEY,
  useServiceCatalogMenu,
} from '@/shared/lib/hooks/useServiceCatalog';

export interface ServiceCategoryForNav {
  id: string;
  name: string;
  slug: string;
  href: string;
  icon?: string | null;
  image?: string | null;
}

export function useDynamicServiceCategories() {
  const queryClient = useQueryClient();
  // отдельный лёгкий запрос: полный каталог шапка тягала на каждой странице (1,8 МБ)
  const { data } = useServiceCatalogMenu();

  const serviceCategories: ServiceCategoryForNav[] = (data?.categories ?? []).map((cat) => ({
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    href: `/catalog/services/${cat.slug}`,
    icon: cat.icon ?? null,
    image: cat.image ?? null,
  }));

  return {
    serviceCategories,
    refetch: () => queryClient.invalidateQueries({ queryKey: SERVICE_CATALOG_MENU_QUERY_KEY }),
  };
}
