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
export interface BlindsStep {
  title: string;
  description: string;
}

/** Вопрос-ответ блока FAQ. */
export interface BlindsFaqItem {
  question: string;
  answer: string;
}

/** Карточка «заголовок + текст» (преимущества жалюзи на заказ). */
export interface BlindsInfoCard {
  title: string;
  text: string;
}

/** Карточка ткани, материала или механизма внутри группы (Blackout, Алюминий, Электропривод и т.д.). */
export interface BlindsMaterialItem {
  name: string;
  tagline: string | null;
  description: string;
  imageUrl: string | null;
  advantages: string[];
  /** Значения параметров группы — по порядку params (строки таблицы сравнения) */
  values: string[];
}

/** Группа тканей, материалов или механизмов (ткани, ламели, управление, установка) с параметрами для таблицы сравнения. */
export interface BlindsMaterialGroup {
  name: string;
  description: string | null;
  /** Названия параметров — строки таблицы сравнения группы */
  params: string[];
  items: BlindsMaterialItem[];
}

/** Система/модель изделия в категории (UNI-2, зебра MINI, ламели 89 мм и т.д.). */
export interface BlindsProduct {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  tagline: string | null;
  description: string;
  imageUrl: string | null;
  /** Видео об изделии (Rutube/YouTube/VK или прямой файл) */
  videoUrl: string | null;
  /** Способ установки: «На створку», «На проём», «На стену / потолок» */
  mountType: string | null;
  /** Материал полотна или ламелей: «Ткань blackout», «Алюминий 25 мм», «Дерево» */
  material: string | null;
  /** Управление: «Цепочное», «Пружинное», «Электропривод», «Без сверления» */
  controlType: string | null;
  characteristics: ProductCharacteristicItem[] | null;
  advantages: string[];
  badge: string | null;
  sortOrder: number;
  isActive: boolean;
}

/** Категория солнцезащитных изделий (Рулонные шторы, Зебра, Вертикальные...). */
export interface BlindsCategory {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  products: BlindsProduct[];
}

/** Настройки публичной страницы «Жалюзи». Цен и калькулятора нет: раздел не привязан к ценам. */
export interface BlindsPageSettings {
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
  advantages: BlindsInfoCard[] | null;
  // Таблица сравнения изделий (систем)
  comparisonShow: boolean;
  comparisonTitle: string | null;
  comparisonNote: string | null;
  comparisonShowMount: boolean;
  comparisonShowMaterial: boolean;
  comparisonShowControl: boolean;
  // Ткани, материалы и механизмы: группы с карточками и сравнением по параметрам
  materialsShow: boolean;
  materialsTitle: string | null;
  materials: BlindsMaterialGroup[] | null;
  /** Показывать таблицу сравнения под карточками каждой группы */
  materialsComparisonShow: boolean;
  materialsComparisonNote: string | null;
  steps: BlindsStep[] | null;
  /** Показывать блок «Этапы работ» */
  stepsShow: boolean;
  faq: BlindsFaqItem[] | null;
  /** Заголовок и текст блока «Поможем выбрать жалюзи»; null — стандартные */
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

/** Полный набор данных раздела «Жалюзи» (GET /blinds). */
export interface BlindsSectionData {
  settings: BlindsPageSettings;
  categories: BlindsCategory[];
}

/**
 * Загружает раздел «Жалюзи» на сервере (page.tsx). При ошибке возвращает null,
 * чтобы страница отработала на встроенном фолбэке.
 */
export async function fetchBlindsSection(apiBaseUrl: string): Promise<BlindsSectionData | null> {
  try {
    const res = await serverFetch(`${apiBaseUrl}/blinds`, {
      next: { revalidate: 60 },
    } as RequestInit & { next?: { revalidate?: number } });
    if (!res.ok) return null;
    const data: BlindsSectionData = await res.json();
    if (!data || !Array.isArray(data.categories)) return null;
    return data;
  } catch {
    return null;
  }
}

/** Загружает раздел «Жалюзи» на клиенте (обновление после SSR). */
export async function getBlindsSection(): Promise<BlindsSectionData> {
  const res = await apiFetch(`${API_URL}/blinds`);
  if (!res.ok) throw new Error('Не удалось загрузить раздел «Жалюзи»');
  return res.json();
}
