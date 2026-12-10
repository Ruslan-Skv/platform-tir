'use client';

import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClipboardDocumentCheckIcon,
  ClockIcon,
  CurrencyDollarIcon,
  ShieldCheckIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';

import Link from 'next/link';

import type { FurnitureMaterialGroup, FurnitureProduct } from '@/shared/api/furniture';
import { VideoPlayer } from '@/shared/ui/VideoPlayer';

import { FurnitureAdvantagesAccordion } from './FurnitureAdvantagesAccordion';
import { FurnitureCtaBlock } from './FurnitureCtaBlock';
import { FurnitureMaterialAccordion } from './FurnitureMaterialAccordion';
import styles from './FurniturePage.module.css';
import type { FurniturePageModel } from './hooks/useFurniturePage';

const DEFAULT_ADVANTAGES_TITLE = 'Преимущества мебели на заказ';
const DEFAULT_MATERIALS_TITLE = 'Материалы и фурнитура';
const DEFAULT_COMPARISON_NOTE =
  'Свойства указаны ориентировочно. Стоимость показана относительно — «бюджетно», «средне», ' +
  '«дорого»: точную смету дизайнер составит после бесплатного замера и 3D-проекта.';

function pluralProducts(count: number): string {
  if (count === 1) return 'изделие';
  if (count > 1 && count < 5) return 'изделия';
  return 'изделий';
}

/** Карточка выбранного изделия. */
function ProductCard({
  product,
  getImageUrl,
}: {
  product: FurnitureProduct;
  getImageUrl: (url: string | null | undefined) => string;
}) {
  const imageUrl = getImageUrl(product.imageUrl);
  const specs: { label: string; value: string }[] = [
    ...(product.configuration ? [{ label: 'Конфигурация', value: product.configuration }] : []),
    ...(product.characteristics ?? []),
  ];

  return (
    <article className={styles.productCard}>
      <div className={styles.productMedia}>
        {imageUrl ? (
          <img src={imageUrl} alt={`${product.name} — мебель на заказ`} loading="lazy" />
        ) : (
          <div className={styles.productMediaPlaceholder} aria-hidden="true">
            <span className={styles.productMediaName}>{product.name}</span>
            {product.configuration && (
              <span className={styles.productMediaSpecs}>
                <span>{product.configuration}</span>
              </span>
            )}
          </div>
        )}
        {product.badge && <span className={styles.badge}>{product.badge}</span>}
      </div>

      <div className={styles.productBody}>
        <h3 className={styles.productName}>{product.name}</h3>
        {product.tagline && <p className={styles.productTagline}>{product.tagline}</p>}
        <p className={styles.productDescription}>{product.description}</p>

        {specs.length > 0 && (
          <dl className={styles.specsList}>
            {specs.map((spec, index) => (
              // Подписи могут повторяться (напр., «Конфигурация» и в характеристиках)
              <div key={`${spec.label}-${index}`} className={styles.specsRow}>
                <dt>{spec.label}</dt>
                <dd>{spec.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {product.advantages.length > 0 && (
          <ul className={styles.advantages}>
            {product.advantages.map((advantage) => (
              <li key={advantage}>
                <CheckIcon className={styles.advantageIcon} aria-hidden="true" />
                {advantage}
              </li>
            ))}
          </ul>
        )}

        {product.videoUrl && (
          <div className={styles.productVideo}>
            <VideoPlayer lazy url={product.videoUrl} title={`${product.name} — видео`} />
          </div>
        )}
      </div>
    </article>
  );
}

/** Группа материалов: аккордеон карточек (материал или бренд) и таблица сравнения по параметрам группы. */
function MaterialGroupBlock({
  group,
  showComparison,
  getImageUrl,
}: {
  group: FurnitureMaterialGroup;
  showComparison: boolean;
  getImageUrl: (url: string | null | undefined) => string;
}) {
  const params = group.params ?? [];
  const items = group.items ?? [];
  if (items.length === 0) return null;

  return (
    <div className={styles.materialGroup}>
      <div className={styles.materialGroupHeader}>
        <h3 className={styles.materialGroupTitle}>{group.name}</h3>
        {group.description && (
          <p className={styles.materialGroupDescription}>{group.description}</p>
        )}
      </div>

      <FurnitureMaterialAccordion group={group} getImageUrl={getImageUrl} />

      {showComparison && params.length > 0 && (
        <div className={styles.materialComparison}>
          <h4 className={styles.materialComparisonTitle}>Сравнение по параметрам</h4>
          <div className={styles.tableScroll}>
            <table className={styles.comparisonTable} aria-label={`Сравнение: ${group.name}`}>
              <thead>
                <tr>
                  <th scope="col">Параметр</th>
                  {items.map((item) => (
                    <th key={item.name} scope="col">
                      {item.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {params.map((param, paramIndex) => (
                  <tr key={`${param}-${paramIndex}`}>
                    <th scope="row">{param}</th>
                    {items.map((item) => (
                      <td key={item.name}>{item.values?.[paramIndex] || '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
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

export function FurniturePageView({ model }: { model: FurniturePageModel }) {
  const {
    settings,
    categories,
    activeCategory,
    activeProduct,
    selectCategory,
    selectProduct,
    getImageUrl,
  } = model;

  const advantages = settings.advantages ?? [];
  const materials = settings.materials ?? [];
  const steps = settings.steps ?? [];
  const faq = settings.faq ?? [];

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
                <ClipboardDocumentCheckIcon aria-hidden="true" />
                Бесплатный замер и 3D-проект
              </li>
              <li>
                <WrenchScrewdriverIcon aria-hidden="true" />
                Собственное производство
              </li>
              <li>
                <ClockIcon aria-hidden="true" />
                Изготовление от 14 дней
              </li>
              <li>
                <ShieldCheckIcon aria-hidden="true" />
                Гарантия до 5 лет
              </li>
              <li>
                <CurrencyDollarIcon aria-hidden="true" />
                Рассрочка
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
          <FurnitureAdvantagesAccordion
            items={advantages}
            title={settings.advantagesTitle?.trim() || DEFAULT_ADVANTAGES_TITLE}
          />
        )}

        {categories.length > 0 && (
          <section className={styles.categoriesSection} aria-label="Виды мебели">
            <h2 className={styles.sectionTitle}>
              Виды мебели, которую мы производим по вашим индивидуальным размерам
            </h2>
            <div className={styles.categoryTabs} role="tablist" aria-label="Виды мебели">
              {categories.map((category) => {
                const isActive = activeCategory?.slug === category.slug;
                return (
                  <button
                    key={category.slug}
                    type="button"
                    role="tab"
                    id={`furniture-tab-${category.slug}`}
                    aria-selected={isActive}
                    aria-controls="furniture-category-panel"
                    data-active={isActive || undefined}
                    className={styles.categoryTab}
                    onClick={() => selectCategory(category.slug)}
                  >
                    <span>{category.name}</span>
                    <span className={styles.categoryTabCount}>
                      {category.products.length} {pluralProducts(category.products.length)}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeCategory && (
              <div
                id="furniture-category-panel"
                role="tabpanel"
                aria-labelledby={`furniture-tab-${activeCategory.slug}`}
                className={styles.categoryPanel}
              >
                <div className={styles.categoryHeader}>
                  <h3 className={styles.categoryName}>{activeCategory.name}</h3>
                  {activeCategory.description && (
                    <p className={styles.categoryDescription}>{activeCategory.description}</p>
                  )}
                </div>

                {activeCategory.products.length > 0 ? (
                  <>
                    <div
                      className={styles.productTabs}
                      role="tablist"
                      aria-label={`Изделия: ${activeCategory.name}`}
                    >
                      {activeCategory.products.map((product) => {
                        const isActive = activeProduct?.slug === product.slug;
                        return (
                          <button
                            key={product.slug}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            data-active={isActive || undefined}
                            className={styles.productTab}
                            onClick={() => selectProduct(product.slug)}
                          >
                            {product.name}
                          </button>
                        );
                      })}
                    </div>

                    {activeProduct && (
                      <ProductCard
                        key={activeProduct.slug}
                        product={activeProduct}
                        getImageUrl={getImageUrl}
                      />
                    )}
                  </>
                ) : (
                  <p className={styles.emptyProducts}>Изделия этой категории скоро появятся.</p>
                )}
              </div>
            )}
          </section>
        )}

        {settings.materialsShow !== false && materials.length > 0 && (
          <section className={styles.materialsSection} aria-label="Материалы и фурнитура">
            <h2 className={styles.sectionTitle}>
              {settings.materialsTitle?.trim() || DEFAULT_MATERIALS_TITLE}
            </h2>
            {materials.map((group, groupIndex) => (
              <MaterialGroupBlock
                key={`${groupIndex}-${group.name}`}
                group={group}
                showComparison={settings.comparisonShow !== false}
                getImageUrl={getImageUrl}
              />
            ))}
            {settings.comparisonShow !== false && (
              <p className={styles.comparisonNote}>
                {settings.comparisonNote?.trim() || DEFAULT_COMPARISON_NOTE}
              </p>
            )}
          </section>
        )}

        {steps.length > 0 && <StepsBlock steps={steps} />}

        {faq.length > 0 && <FaqBlock items={faq} />}

        <FurnitureCtaBlock settings={settings} getImageUrl={getImageUrl} />
      </div>
    </div>
  );
}
