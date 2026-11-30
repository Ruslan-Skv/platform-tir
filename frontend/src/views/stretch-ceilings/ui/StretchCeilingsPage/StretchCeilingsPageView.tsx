'use client';

import {
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  CubeIcon,
  CurrencyDollarIcon,
  LightBulbIcon,
  ShieldCheckIcon,
  TruckIcon,
} from '@heroicons/react/24/outline';

import Link from 'next/link';

import type {
  StretchCeilingsComparisonItem,
  StretchCeilingsInfoCard,
} from '@/shared/api/stretch-ceilings';
import type { CeilingFabric } from '@/shared/api/stretch-ceilings';
import { VideoPlayer } from '@/shared/ui/VideoPlayer';

import { CeilingCalculator } from './CeilingCalculator';
import { StretchCeilingsCtaBlock } from './StretchCeilingsCtaBlock';
import styles from './StretchCeilingsPage.module.css';
import type { StretchCeilingsPageModel } from './hooks/useStretchCeilingsPage';

const DEFAULT_ADVANTAGES_TITLE = 'Преимущества натяжных потолков';
const DEFAULT_COMPARISON_TITLE = 'Сравнение натяжных потолков с другими видами отделки';
const DEFAULT_COMPARISON_NOTE =
  'Сравниваем технические и эксплуатационные параметры и трудозатраты на монтаж. ' +
  'Стоимость указана относительно — «бюджетно», «средне», «дорого»: точную смету с учётом ' +
  'вашей комнаты составит замерщик после бесплатного выезда.';
const DEFAULT_CONSTRUCTIONS_TITLE = 'Современные конструкции и профильные системы';
const DEFAULT_LIGHTING_TITLE = 'Современные световые решения';

/** Параметры таблицы сравнения: ключ поля и подпись строки. */
const COMPARISON_PARAMS: { key: keyof StretchCeilingsComparisonItem; label: string }[] = [
  { key: 'installTime', label: 'Срок монтажа' },
  { key: 'labor', label: 'Трудозатраты и чистота монтажа' },
  { key: 'basePrep', label: 'Подготовка основания' },
  { key: 'heightLoss', label: 'Потеря высоты' },
  { key: 'moisture', label: 'Поведение при протечке' },
  { key: 'surface', label: 'Ровность поверхности' },
  { key: 'communications', label: 'Коммуникации и встроенный свет' },
  { key: 'repair', label: 'Ремонтопригодность' },
  { key: 'lifespan', label: 'Срок службы' },
  { key: 'costLevel', label: 'Относительная стоимость' },
];

/** Карточка вида полотна (глянец, сатин, матовый). */
function FabricCard({
  fabric,
  getImageUrl,
}: {
  fabric: CeilingFabric;
  getImageUrl: (url: string | null | undefined) => string;
}) {
  const imageUrl = getImageUrl(fabric.imageUrl);
  const specs: { label: string; value: string }[] = [
    ...(fabric.width ? [{ label: 'Ширина полотна', value: fabric.width }] : []),
    ...(fabric.characteristics ?? []),
  ];

  return (
    <article className={styles.fabricCard}>
      <div className={styles.fabricMedia}>
        {imageUrl ? (
          <img src={imageUrl} alt={`${fabric.name} — фактура полотна`} loading="lazy" />
        ) : (
          <div className={styles.fabricMediaPlaceholder} aria-hidden="true">
            <span className={styles.fabricMediaName}>{fabric.name}</span>
            <span className={styles.fabricMediaSpecs}>
              {fabric.textureType && <span>{fabric.textureType}</span>}
              {fabric.width && <span>{fabric.width}</span>}
            </span>
          </div>
        )}
        {fabric.badge && <span className={styles.badge}>{fabric.badge}</span>}
      </div>

      <div className={styles.fabricBody}>
        <h3 className={styles.fabricName}>{fabric.name}</h3>
        {fabric.tagline && <p className={styles.fabricTagline}>{fabric.tagline}</p>}
        <p className={styles.fabricDescription}>{fabric.description}</p>

        {specs.length > 0 && (
          <dl className={styles.specsList}>
            {specs.map((spec) => (
              <div key={spec.label} className={styles.specsRow}>
                <dt>{spec.label}</dt>
                <dd>{spec.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {fabric.advantages.length > 0 && (
          <ul className={styles.advantages}>
            {fabric.advantages.map((advantage) => (
              <li key={advantage}>
                <CheckIcon className={styles.advantageIcon} aria-hidden="true" />
                {advantage}
              </li>
            ))}
          </ul>
        )}

        {fabric.videoUrl && (
          <div className={styles.fabricVideo}>
            <VideoPlayer lazy url={fabric.videoUrl} title={`${fabric.name} — видео`} />
          </div>
        )}
      </div>
    </article>
  );
}

/** Преимущества натяжных потолков. */
function AdvantagesBlock({ items, title }: { items: StretchCeilingsInfoCard[]; title: string }) {
  return (
    <section className={styles.infoSection} aria-label="Преимущества натяжных потолков">
      <h2 className={styles.sectionTitle}>{title}</h2>
      <ul className={styles.infoGrid}>
        {items.map((item) => (
          <li key={item.title} className={styles.infoCard}>
            <span className={styles.infoIcon}>
              <CheckCircleIcon aria-hidden="true" />
            </span>
            <h3 className={styles.infoTitle}>{item.title}</h3>
            <p className={styles.infoText}>{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Универсальный блок карточек «заголовок + текст» (конструкции, световые решения). */
function InfoCardsBlock({
  items,
  title,
  label,
  icon,
}: {
  items: StretchCeilingsInfoCard[];
  title: string;
  label: string;
  icon: 'construction' | 'lighting';
}) {
  const Icon = icon === 'lighting' ? LightBulbIcon : CubeIcon;
  return (
    <section className={styles.infoSection} aria-label={label}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      <ul className={styles.infoGrid}>
        {items.map((item) => (
          <li key={item.title} className={styles.infoCard}>
            <span className={styles.infoIcon}>
              <Icon aria-hidden="true" />
            </span>
            <h3 className={styles.infoTitle}>{item.title}</h3>
            <p className={styles.infoText}>{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Таблица сравнения натяжных потолков с альтернативной отделкой (ГКЛ, штукатурка и т.д.). */
function ComparisonBlock({
  items,
  title,
  note,
}: {
  items: StretchCeilingsComparisonItem[];
  title: string;
  note: string | null;
}) {
  return (
    <section className={styles.comparisonSection} aria-label="Сравнение видов отделки потолка">
      <h2 className={styles.sectionTitle}>{title}</h2>
      <div className={styles.tableScroll}>
        <table className={styles.comparisonTable}>
          <thead>
            <tr>
              <th scope="col">Параметр</th>
              {items.map((item) => (
                <th key={item.name} scope="col" data-stretch={item.isStretch || undefined}>
                  {item.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARISON_PARAMS.map((param) => (
              <tr key={param.key}>
                <th scope="row">{param.label}</th>
                {items.map((item) => (
                  <td key={item.name} data-stretch={item.isStretch || undefined}>
                    {item[param.key] || '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {note && <p className={styles.comparisonNote}>{note}</p>}
    </section>
  );
}

/** Этапы работы. */
function StepsBlock({ steps }: { steps: { title: string; description: string }[] }) {
  return (
    <section className={styles.stepsSection} aria-label="Этапы работы">
      <h2 className={styles.sectionTitle}>Как мы работаем</h2>
      <ol className={styles.stepsList}>
        {steps.map((step, index) => (
          <li key={step.title} className={styles.stepItem}>
            <span className={styles.stepNumber}>{index + 1}</span>
            <div>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              <p className={styles.stepDescription}>{step.description}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** FAQ-аккордеон. */
function FaqBlock({ items }: { items: { question: string; answer: string }[] }) {
  return (
    <section className={styles.faqSection} aria-label="Частые вопросы">
      <h2 className={styles.sectionTitle}>Частые вопросы</h2>
      <div className={styles.faqList}>
        {items.map((item) => (
          <details key={item.question} className={styles.faqItem}>
            <summary className={styles.faqQuestion}>
              <span>{item.question}</span>
              <ChevronDownIcon className={styles.faqChevron} aria-hidden="true" />
            </summary>
            <p className={styles.faqAnswer}>{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function StretchCeilingsPageView({ model }: { model: StretchCeilingsPageModel }) {
  const { settings, fabrics, manufacturers, getImageUrl } = model;

  const advantages = settings.advantages ?? [];
  const comparisonItems = settings.comparisonItems ?? [];
  const constructions = settings.constructions ?? [];
  const lighting = settings.lighting ?? [];
  const steps = settings.steps ?? [];
  const faq = settings.faq ?? [];

  // Калькулятор имеет смысл только с фактурами, у которых заполнена цена
  const hasPricedFabrics = manufacturers.some((manufacturer) =>
    manufacturer.fabrics.some((fabric) => fabric.priceFrom != null)
  );

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <nav className={styles.breadcrumbs} aria-label="Хлебные крошки">
          <Link href="/">Главная</Link>
          <ChevronRightIcon aria-hidden="true" />
          <span aria-current="page">{settings.title}</span>
        </nav>

        <h1 className={styles.pageTitle}>{settings.title}</h1>

        <section className={styles.hero}>
          <div className={styles.heroText}>
            {settings.subtitle && <p className={styles.heroSubtitle}>{settings.subtitle}</p>}
            {settings.description && (
              <p className={styles.heroDescription}>{settings.description}</p>
            )}
            <ul className={styles.heroNotes}>
              <li>
                <ClockIcon aria-hidden="true" />
                Бесплатный замер
              </li>
              <li>
                <TruckIcon aria-hidden="true" />
                Монтаж за 1 день
              </li>
              <li>
                <ShieldCheckIcon aria-hidden="true" />
                Гарантия до 15 лет
              </li>
              <li>
                <CurrencyDollarIcon aria-hidden="true" />
                Без предоплаты
              </li>
            </ul>
          </div>
          {settings.heroImageUrl && (
            <div className={styles.heroImage}>
              <img src={getImageUrl(settings.heroImageUrl)} alt={settings.title} loading="eager" />
            </div>
          )}
        </section>

        {settings.advantagesShow !== false && advantages.length > 0 && (
          <AdvantagesBlock
            items={advantages}
            title={settings.advantagesTitle?.trim() || DEFAULT_ADVANTAGES_TITLE}
          />
        )}

        {fabrics.length > 0 && (
          <section className={styles.fabricsSection} aria-label="Виды полотен">
            <h2 className={styles.sectionTitle}>Виды полотен натяжных потолков</h2>
            <div className={styles.fabricsList}>
              {fabrics.map((fabric) => (
                <FabricCard key={fabric.slug} fabric={fabric} getImageUrl={getImageUrl} />
              ))}
            </div>
          </section>
        )}

        {settings.comparisonShow !== false && comparisonItems.length > 0 && (
          <ComparisonBlock
            items={comparisonItems}
            title={settings.comparisonTitle?.trim() || DEFAULT_COMPARISON_TITLE}
            note={
              settings.comparisonNote?.trim()
                ? settings.comparisonNote.trim()
                : DEFAULT_COMPARISON_NOTE
            }
          />
        )}

        {settings.constructionsShow !== false && constructions.length > 0 && (
          <InfoCardsBlock
            items={constructions}
            title={settings.constructionsTitle?.trim() || DEFAULT_CONSTRUCTIONS_TITLE}
            label="Конструкции и профильные системы"
            icon="construction"
          />
        )}

        {settings.lightingShow !== false && lighting.length > 0 && (
          <InfoCardsBlock
            items={lighting}
            title={settings.lightingTitle?.trim() || DEFAULT_LIGHTING_TITLE}
            label="Световые решения"
            icon="lighting"
          />
        )}

        {settings.calcShow !== false && hasPricedFabrics && (
          <CeilingCalculator settings={settings} manufacturers={manufacturers} />
        )}

        {steps.length > 0 && <StepsBlock steps={steps} />}

        {faq.length > 0 && <FaqBlock items={faq} />}

        <StretchCeilingsCtaBlock settings={settings} getImageUrl={getImageUrl} />
      </div>
    </div>
  );
}
