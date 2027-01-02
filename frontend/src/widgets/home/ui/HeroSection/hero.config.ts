/**
 * Fallback-конфигурация Hero при недоступности API — пустая: заголовок, слайды и преимущества
 * приходят с сервера (админка → «Главная»), а запасной текст не должен быть чьим-то чужим.
 */

export type HeroSlideShowMode = 'auto' | 'manual' | 'static' | 'dissolve' | 'fade';

export interface HeroConfig {
  block: {
    titleMain: string;
    titleAccent: string;
    subtitle: string;
    slideShowMode: HeroSlideShowMode;
    slideGap: number;
  };
  slides: { id: string; imageUrl: string; sortOrder: number }[];
  features: { id: string; icon: string; title: string; sortOrder: number }[];
}

export const HERO_CONFIG: HeroConfig = {
  block: {
    titleMain: '',
    titleAccent: '',
    subtitle: '',
    slideShowMode: 'auto',
    slideGap: 16,
  },
  slides: [],
  features: [],
};
