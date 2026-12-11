'use client';

import { CheckBadgeIcon, ChevronRightIcon } from '@heroicons/react/24/outline';

import Link from 'next/link';

import type { ServiceCatalogHeroNote, ServiceCatalogStep } from '@/shared/api/service-catalog';
import { serviceCatalogIconMap } from '@/shared/lib/serviceCatalogIcons';

import { ServiceCatalogCategories } from './ServiceCatalogCategories';
import { ServiceCatalogCtaBlock } from './ServiceCatalogCtaBlock';
import styles from './ServiceCatalogPage.module.css';
import type { ServiceCatalogPageModel } from './hooks/useServiceCatalogPage';

type ServiceCatalogPageViewProps = {
  model: ServiceCatalogPageModel;
};

/** Дефолтный подзаголовок hero-блока — пока не заполнен в админке. */
const DEFAULT_HERO_SUBTITLE = 'Виды работ с ценами: от демонтажа до чистовой отделки';

/** Дефолтное описание hero-блока — пока не заполнено в админке. */
const DEFAULT_HERO_DESCRIPTION =
  'Каталог работ по ремонту квартир и помещений: подготовка поверхностей, малярные и сантехнические работы, электрика, полы и кафель. ' +
  'Составим смету под ваш объект и зафиксируем стоимость в договоре.';

/** Дефолтные преимущества hero-блока — пока не заполнены в админке. */
const DEFAULT_HERO_NOTES: ServiceCatalogHeroNote[] = [
  { icon: 'ClipboardDocumentList', text: 'Смета до начала работ' },
  { icon: 'Banknotes', text: 'Фиксированные цены в договоре' },
  { icon: 'ShieldCheck', text: 'Гарантия на работы' },
];

const DEFAULT_STEPS_TITLE = 'Этапы работы';

/** Дефолтные этапы работы — пока не заполнены в админке. */
const DEFAULT_STEPS: ServiceCatalogStep[] = [
  {
    title: 'Заявка',
    description: 'Оставьте заявку или позвоните — уточним задачу и подскажем состав работ.',
  },
  {
    title: 'Замер и смета',
    description: 'Мастер выезжает на объект и составляет смету по каталогу видов работ.',
  },
  {
    title: 'Договор',
    description: 'Фиксируем перечень работ, сроки и стоимость — цены не меняются в процессе.',
  },
  {
    title: 'Выполнение',
    description: 'Выполняем работы поэтапно, вы принимаете результат и получаете гарантию.',
  },
];

function HeroNoteIcon({ icon }: { icon: string | null }) {
  const IconComponent = icon ? serviceCatalogIconMap[icon] : null;
  if (IconComponent) return <IconComponent aria-hidden="true" />;
  return <CheckBadgeIcon aria-hidden="true" />;
}

export function ServiceCatalogPageView({ model }: ServiceCatalogPageViewProps) {
  const { data, showLoading } = model;

  if (showLoading) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <p className={styles.loading}>Загрузка...</p>
        </div>
      </div>
    );
  }

  if (!data || data.categories.length === 0) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <nav className={styles.breadcrumbs} aria-label="Хлебные крошки">
            <Link href="/">Главная</Link>
            <ChevronRightIcon aria-hidden="true" />
            <span aria-current="page">{data?.block?.title ?? 'Ремонт квартир'}</span>
          </nav>
          <h1 className={styles.pageTitle}>{data?.block?.title ?? 'Ремонт квартир'}</h1>
          <p className={styles.empty}>
            Раздел в разработке. Скоро здесь появится каталог видов работ.
          </p>
        </div>
      </div>
    );
  }

  const block = data.block;
  const heroNotes =
    block.heroNotes && block.heroNotes.length > 0 ? block.heroNotes : DEFAULT_HERO_NOTES;
  const steps = block.steps && block.steps.length > 0 ? block.steps : DEFAULT_STEPS;
  const seoText = block.seoText?.trim();
  const seoTextTitle = block.seoTextTitle?.trim();

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <nav className={styles.breadcrumbs} aria-label="Хлебные крошки">
          <Link href="/">Главная</Link>
          <ChevronRightIcon aria-hidden="true" />
          <span aria-current="page">{block.title}</span>
        </nav>

        <h1 className={styles.pageTitle}>{block.title}</h1>

        <section className={styles.hero}>
          <div className={styles.heroText}>
            <p className={styles.heroSubtitle}>{block.subtitle?.trim() || DEFAULT_HERO_SUBTITLE}</p>
            <p className={styles.heroDescription}>
              {block.description?.trim() || DEFAULT_HERO_DESCRIPTION}
            </p>
            <ul className={styles.heroNotes}>
              {heroNotes.map((note) => (
                <li key={note.text}>
                  <HeroNoteIcon icon={note.icon} />
                  {note.text}
                </li>
              ))}
            </ul>
          </div>
          {block.heroImageUrl?.trim() ? (
            <div className={styles.heroImage}>
              <img src={block.heroImageUrl.trim()} alt={block.title} loading="eager" />
            </div>
          ) : null}
        </section>

        <ServiceCatalogCategories categories={data.categories} />

        <section className={styles.stepsSection} aria-label="Этапы работы">
          <h2 className={styles.sectionTitle}>{DEFAULT_STEPS_TITLE}</h2>
          <ol className={styles.stepsList}>
            {steps.map((step, index) => {
              const stepBg = step.backgroundImage?.trim();
              return (
                <li
                  key={step.title}
                  className={`${styles.stepItem} ${stepBg ? styles.stepItemHasBg : ''} ${block.stepsCardTransparent ? styles.stepItemTransparent : ''}`}
                  style={stepBg ? { backgroundImage: `url(${stepBg})` } : undefined}
                >
                  {stepBg ? <span className={styles.stepItemBgScrim} aria-hidden /> : null}
                  <span className={styles.stepNumber} aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <h3 className={styles.stepTitle}>{step.title}</h3>
                  {step.description?.trim() ? (
                    <p className={styles.stepDescription}>{step.description}</p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>

        {seoText ? (
          <section className={styles.seoSection} aria-label="О ремонте квартир">
            <h2 className={styles.sectionTitle}>{seoTextTitle || 'О ремонте квартир'}</h2>
            <p className={styles.seoText}>{seoText}</p>
          </section>
        ) : null}

        <ServiceCatalogCtaBlock block={block} />
      </div>
    </div>
  );
}
