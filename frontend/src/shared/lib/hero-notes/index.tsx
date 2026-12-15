import { CheckBadgeIcon } from '@heroicons/react/24/outline';

import { serviceCatalogIconMap } from '@/shared/lib/serviceCatalogIcons';

/** Пункт с иконкой в шапке раздела («Бесплатный замер», «Гарантия до 15 лет» и т.п.). */
export interface HeroNote {
  /** Имя иконки из общего справочника; null — иконка по умолчанию */
  icon: string | null;
  text: string;
}

/** Стандартные пункты раздела «Мебель» — пока не заполнены в админке. */
export const DEFAULT_FURNITURE_HERO_NOTES: HeroNote[] = [
  { icon: 'ClipboardDocumentCheck', text: 'Бесплатный замер и 3D-проект' },
  { icon: 'WrenchScrewdriver', text: 'Собственное производство' },
  { icon: 'Clock', text: 'Изготовление от 14 дней' },
  { icon: 'ShieldCheck', text: 'Гарантия до 5 лет' },
  { icon: 'CurrencyDollar', text: 'Рассрочка' },
];

/** Стандартные пункты раздела «Окна» — пока не заполнены в админке. */
export const DEFAULT_WINDOWS_HERO_NOTES: HeroNote[] = [
  { icon: 'ShieldCheck', text: 'Монтаж по стандартам' },
  { icon: 'Clock', text: 'Бесплатный замер' },
  { icon: 'CheckBadge', text: 'Гарантия на окна и работы' },
];

/** Стандартные пункты раздела «Натяжные потолки» — пока не заполнены в админке. */
export const DEFAULT_STRETCH_CEILINGS_HERO_NOTES: HeroNote[] = [
  { icon: 'Clock', text: 'Бесплатный замер' },
  { icon: 'Truck', text: 'Монтаж за 1 день' },
  { icon: 'ShieldCheck', text: 'Гарантия до 15 лет' },
  { icon: 'CurrencyDollar', text: 'Без предоплаты' },
];

/** Стандартные пункты раздела «Жалюзи» — пока не заполнены в админке. */
export const DEFAULT_BLINDS_HERO_NOTES: HeroNote[] = [
  { icon: 'Clock', text: 'Бесплатный замер' },
  { icon: 'Clock', text: 'Изготовление от 2 дней' },
  { icon: 'WrenchScrewdriver', text: 'Монтаж за один визит' },
  { icon: 'ShieldCheck', text: 'Гарантия до 3 лет' },
  { icon: 'CurrencyDollar', text: 'Фиксация цены в договоре' },
];

/** Пункты из настроек раздела; если список пуст — стандартные. */
export function resolveHeroNotes(
  notes: HeroNote[] | null | undefined,
  defaults: HeroNote[]
): HeroNote[] {
  return notes && notes.length > 0 ? notes : defaults;
}

/**
 * Пункты для формы админки: из настроек, а если их нет — стандартные.
 * Возвращается копия, чтобы форму можно было менять без опаски за константы.
 */
export function toEditableHeroNotes(
  notes: HeroNote[] | null | undefined,
  defaults: HeroNote[]
): HeroNote[] {
  return resolveHeroNotes(notes, defaults).map((note) => ({
    icon: note.icon ?? null,
    text: note.text,
  }));
}

/**
 * Пункты для сохранения в настройки: без пустых текстов.
 * null — если ничего не осталось (на сайте покажутся стандартные пункты).
 */
export function compactHeroNotes(notes: HeroNote[]): HeroNote[] | null {
  const result = notes
    .map((note) => ({ icon: note.icon?.trim() || null, text: note.text.trim() }))
    .filter((note) => note.text !== '');
  return result.length > 0 ? result : null;
}

/** Иконка пункта по имени из справочника; неизвестное имя — «галочка в круге». */
export function HeroNoteIcon({ icon }: { icon: string | null }) {
  const IconComponent = icon ? serviceCatalogIconMap[icon] : null;
  if (IconComponent) return <IconComponent aria-hidden="true" />;
  return <CheckBadgeIcon aria-hidden="true" />;
}
