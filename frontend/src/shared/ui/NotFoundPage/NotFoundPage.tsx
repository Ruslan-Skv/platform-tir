import Link from 'next/link';

import { Logo } from '@/shared/ui/Logo';

import styles from './NotFoundPage.module.css';

export type NotFoundPageLink = {
  href: string;
  label: string;
};

type NotFoundPageProps = {
  /** Куда предложить перейти; первый — акцентной кнопкой. По умолчанию — главная и каталог. */
  links?: NotFoundPageLink[];
  /** Логотип со ссылкой на главную (в админке он лишний — там своя шапка). */
  withLogo?: boolean;
  /** Занимать весь экран (отдельная страница) или только высоту содержимого (внутри чужой оболочки). */
  fullScreen?: boolean;
};

const DEFAULT_LINKS: NotFoundPageLink[] = [
  { href: '/', label: 'На главную' },
  { href: '/catalog/products', label: 'Перейти в каталог' },
];

/**
 * Страница 404: отдельные оболочки (сайт, админка, квизы) отличаются ссылками и логотипом.
 * Рендерится вне layout'а сайта, поэтому цвета наследуются от body и меняются вместе с темой.
 */
export const NotFoundPage = ({
  links = DEFAULT_LINKS,
  withLogo = true,
  fullScreen = true,
}: NotFoundPageProps) => (
  <main className={fullScreen ? styles.page : `${styles.page} ${styles.embedded}`}>
    {withLogo ? <Logo linkClassName={styles.logo} /> : null}
    <p className={styles.code} aria-hidden="true">
      404
    </p>
    <h1 className={styles.title}>Страница не найдена</h1>
    <p className={styles.text}>Возможно, страница была перемещена или в адресе опечатка.</p>
    <nav className={styles.actions} aria-label="Куда перейти">
      {links.map((link, index) => (
        <Link
          key={link.href}
          href={link.href}
          className={index === 0 ? styles.primaryLink : styles.secondaryLink}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  </main>
);
