'use client';

import React, { useCallback, useEffect, useState } from 'react';

import Link from 'next/link';

import { useAuth } from '@/features/auth';
import {
  getAdminSitePublicSettings,
  updateAdminSitePublicSettings,
} from '@/shared/api/admin-site-public';
import type { MobileViewVariant } from '@/shared/api/site-public';

import styles from './PublicHeaderSettingsPage.module.css';

type HeaderVariant = 'classic' | 'sticky';

const HEADER_VARIANTS: Array<{ value: HeaderVariant; name: string; description: string }> = [
  {
    value: 'classic',
    name: 'Классическая',
    description:
      'Текущий вариант: шапка прокручивается вместе со страницей, в начале страницы — три ряда (поиск, логотип с кнопками, навигация).',
  },
  {
    value: 'sticky',
    name: 'Липкая с трансформацией при прокрутке',
    description:
      'Шапка залипает у верха экрана при прокрутке. Верхняя панель (поиск, избранное, корзина, профиль) плавно сворачивается, фон становится полупрозрачным «стеклянным» с размытием — по аналогии с myaudza.ru. Как выглядит шапка на телефоне, задаёт отдельная настройка ниже.',
  },
];

/** Варианты отображения меню на телефоне (ширина до 768px): шапка и нижнее меню. */
const MOBILE_VIEW_VARIANTS: Array<{
  value: MobileViewVariant;
  name: string;
  description: string;
}> = [
  {
    value: 'classic',
    name: 'Классический',
    description: 'Шапка и нижнее меню — сплошные полосы на всю ширину экрана, у его краёв.',
  },
  {
    value: 'floating',
    name: '«Пилюли» с матовым стеклом при прокрутке',
    description:
      'При прокрутке шапка превращается в плавающую «пилюлю» из полупрозрачного стекла с размытием. Поле «Поиск» отклеивается от шапки и встаёт кнопкой-иконкой справа под ней (по нажатию разворачивается в поле), слева под шапкой — кнопка-иконка «Назад». Кнопка-иконка «Записаться на замер» видна всегда — под кнопкой «Назад». Нижнее меню при прокрутке тоже превращается в такую же «пилюлю».',
  },
];

export function PublicHeaderSettingsPageView() {
  const { user } = useAuth();
  const [headerVariant, setHeaderVariant] = useState<HeaderVariant | null>(null);
  const [mobileViewVariant, setMobileViewVariant] = useState<MobileViewVariant | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getAdminSitePublicSettings();
      setHeaderVariant(data.headerVariant === 'sticky' ? 'sticky' : 'classic');
      setMobileViewVariant(data.mobileViewVariant === 'floating' ? 'floating' : 'classic');
    } catch {
      setHeaderVariant(null);
      setMobileViewVariant(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!headerVariant || !mobileViewVariant) return;
    setSaving(true);
    setMessage(null);
    try {
      await updateAdminSitePublicSettings({ headerVariant, mobileViewVariant });
      setMessage({ text: 'Настройки сохранены' });
      await load();
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Ошибка сохранения',
        error: true,
      });
    } finally {
      setSaving(false);
    }
  };

  if (user?.role !== 'SUPER_ADMIN') {
    return (
      <div className={styles.page}>
        <p className={styles.accessDenied}>
          Настройка шапки публичного сайта доступна только супер-администратору.
        </p>
      </div>
    );
  }

  if (loading || !headerVariant || !mobileViewVariant) {
    return (
      <div className={styles.page}>
        <p className={styles.loading}>Загрузка настроек...</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Шапка публичного сайта</h1>
        <p className={styles.subtitle}>
          Выберите, как выглядят шапка и меню публичного сайта (601270.ru) — на компьютере и на
          телефоне. Настройка влияет только на публичную часть, админка не меняется.
        </p>
      </header>

      <form onSubmit={handleSubmit} className={styles.form}>
        {message && (
          <div className={message.error ? styles.toastError : styles.toastSuccess}>
            {message.text}
          </div>
        )}

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Вариант шапки на компьютере</h2>
          <p className={styles.hint}>
            Классический вариант останется доступен: в любой момент можно переключиться обратно.
          </p>
          <div className={styles.variantList}>
            {HEADER_VARIANTS.map(({ value, name, description }) => (
              <label key={value} className={styles.variantLabel}>
                <input
                  type="radio"
                  name="headerVariant"
                  value={value}
                  checked={headerVariant === value}
                  onChange={() => setHeaderVariant(value)}
                />
                <span className={styles.variantText}>
                  <span className={styles.variantName}>{name}</span>
                  <span className={styles.variantDescription}>{description}</span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Шапка и меню на телефоне</h2>
          <p className={styles.hint}>
            Шапка и нижнее меню в приложении на телефоне (ширина экрана до 768px). Не зависят от
            варианта шапки на компьютере.
          </p>
          <div className={styles.variantList}>
            {MOBILE_VIEW_VARIANTS.map(({ value, name, description }) => (
              <label key={value} className={styles.variantLabel}>
                <input
                  type="radio"
                  name="mobileViewVariant"
                  value={value}
                  checked={mobileViewVariant === value}
                  onChange={() => setMobileViewVariant(value)}
                />
                <span className={styles.variantText}>
                  <span className={styles.variantName}>{name}</span>
                  <span className={styles.variantDescription}>{description}</span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <div className={styles.actions}>
          <button data-admin-mutation type="submit" className={styles.saveButton} disabled={saving}>
            {saving ? 'Сохранение...' : 'Сохранить'}
          </button>
          <Link href="/" target="_blank" rel="noreferrer" className={styles.previewLink}>
            Открыть публичку →
          </Link>
        </div>
      </form>
    </div>
  );
}
