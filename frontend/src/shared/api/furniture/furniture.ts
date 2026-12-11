import { apiFetch } from '@/shared/lib/api-fetch';
import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import type { HeroNote } from '@/shared/lib/hero-notes';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/** Дополнительная характеристика изделия («название — значение»). */
export interface ProductCharacteristicItem {
  label: string;
  value: string;
}

/** Этап работы над заказом (блок «Этапы работ»). */
export interface FurnitureStep {
  title: string;
  description: string;
}

/** Вопрос-ответ блока FAQ. */
export interface FurnitureFaqItem {
  question: string;
  answer: string;
}

/** Карточка «заголовок + текст» (преимущества мебели на заказ). */
export interface FurnitureInfoCard {
  title: string;
  text: string;
}

/** Карточка материала или бренда внутри группы (Blum, МДФ в эмали и т.д.). */
export interface FurnitureMaterialItem {
  name: string;
  tagline: string | null;
  description: string;
  imageUrl: string | null;
  advantages: string[];
  /** Значения параметров группы — по порядку params (строки таблицы сравнения) */
  values: string[];
}

/** Группа материалов (фурнитура, фасады, столешницы...) с параметрами для таблицы сравнения. */
export interface FurnitureMaterialGroup {
  name: string;
  description: string | null;
  /** Названия параметров — строки таблицы сравнения группы */
  params: string[];
  items: FurnitureMaterialItem[];
}

/** Изделие в категории (прямая кухня, угловой шкаф-купе, модульная гардеробная и т.д.). */
export interface FurnitureProduct {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  tagline: string | null;
  description: string;
  imageUrl: string | null;
  /** Видео об изделии (Rutube/YouTube/VK или прямой файл) */
  videoUrl: string | null;
  /** Конфигурация: «Прямая», «Угловая», «П-образная», «Встроенная», «Корпусная» */
  configuration: string | null;
  characteristics: ProductCharacteristicItem[] | null;
  advantages: string[];
  badge: string | null;
  sortOrder: number;
  isActive: boolean;
}

/** Категория мебельных изделий (Кухни, Шкафы-купе, Гардеробные...). */
export interface FurnitureCategory {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  products: FurnitureProduct[];
}

/** Настройки публичной страницы «Мебель». Цен и калькулятора нет: раздел не привязан к ценам. */
export interface FurniturePageSettings {
  id: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  heroImageUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  /** Пункты с иконками в шапке страницы; null — стандартные пункты */
  heroNotes: HeroNote[] | null;
  advantagesShow: boolean;
  advantagesTitle: string | null;
  advantages: FurnitureInfoCard[] | null;
  materialsShow: boolean;
  materialsTitle: string | null;
  materials: FurnitureMaterialGroup[] | null;
  /** Показывать таблицу сравнения под карточками каждой группы материалов */
  comparisonShow: boolean;
  comparisonNote: string | null;
  steps: FurnitureStep[] | null;
  /** Показывать блок «Этапы работ» */
  stepsShow: boolean;
  faq: FurnitureFaqItem[] | null;
  /** Заголовок и текст блока «Поможем спроектировать мебель»; null — стандартные */
  ctaTitle: string | null;
  ctaText: string | null;
  ctaBackgroundColor: string | null;
  ctaBackgroundImage: string | null;
  /** Вариант размещения фоновой картинки: cover | contain | tile */
  ctaBackgroundFit: string;
  ctaBackgroundImageOpacity: number;
  ctaTextColor: string | null;
  ctaShowButtons: boolean;
  updatedAt: string;
}

/** Полный набор данных раздела «Мебель» (GET /furniture). */
export interface FurnitureSectionData {
  settings: FurniturePageSettings;
  categories: FurnitureCategory[];
}

/**
 * Загружает раздел «Мебель» на сервере (page.tsx). При ошибке возвращает null,
 * чтобы страница отработала на встроенном фолбэке.
 */
export async function fetchFurnitureSection(
  apiBaseUrl: string
): Promise<FurnitureSectionData | null> {
  try {
    const res = await serverFetch(`${apiBaseUrl}/furniture`, {
      next: { revalidate: 60 },
    } as RequestInit & { next?: { revalidate?: number } });
    if (!res.ok) return null;
    const data: FurnitureSectionData = await res.json();
    if (!data || !Array.isArray(data.categories)) return null;
    return data;
  } catch {
    return null;
  }
}

/** Загружает раздел «Мебель» на клиенте (обновление после SSR). */
export async function getFurnitureSection(): Promise<FurnitureSectionData> {
  const res = await apiFetch(`${API_URL}/furniture`);
  if (!res.ok) throw new Error('Не удалось загрузить раздел «Мебель»');
  return res.json();
}
