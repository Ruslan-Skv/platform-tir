export interface FooterLink {
  name: string;
  href: string;
}

export interface FooterSection {
  title: string;
  links: FooterLink[];
}

export interface CompanyInfo {
  workingHours: {
    weekdays: string;
    saturday: string;
    sunday: string;
  };
  phone: string;
  email: string;
  developer: string;
}

export interface SocialLink {
  name: string;
  href: string;
  icon: string;
  ariaLabel: string;
}

export interface SocialLinks {
  vk: SocialLink;
}

/**
 * Пустой режим работы — подставляется, пока общий график из подвала не загрузился.
 * Контакты и название компании — не здесь, а в профиле («Настройки → Компания и бренд»).
 */
export const EMPTY_WORKING_HOURS: CompanyInfo['workingHours'] = {
  weekdays: '',
  saturday: '',
  sunday: '',
};

export const footerSections: FooterSection[] = [
  {
    title: 'О нас',
    links: [
      { name: 'Контакты', href: '/contacts' },
      { name: 'Наши работы', href: '/portfolio' },
      { name: 'Вакансии', href: '/careers' },
    ],
  },
  {
    title: 'Каталог',
    links: [
      { name: 'Ремонт квартир', href: '/repair' },
      { name: 'Двери', href: '/doors' },
      { name: 'Окна', href: '/windows' },
      { name: 'Потолки', href: '/stretch-ceilings' },
      { name: 'Жалюзи', href: '/blinds' },
      { name: 'Мебель', href: '/furniture' },
      { name: 'Акции', href: '/sales' },
    ],
  },
];
