'use client';

import { CheckIcon, ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';

import Link from 'next/link';

import type { BlindsMaterialGroup, BlindsProduct } from '@/shared/api/blinds';
import { DEFAULT_BLINDS_HERO_NOTES, HeroNoteIcon, resolveHeroNotes } from '@/shared/lib/hero-notes';
import { StepsTimeline } from '@/shared/ui/StepsTimeline';
import { VideoPlayer } from '@/shared/ui/VideoPlayer';

import { BlindsAdvantagesAccordion, BlindsMaterialAccordion } from './BlindsAccordions';
import { BlindsCtaBlock } from './BlindsCtaBlock';
import styles from './BlindsPage.module.css';
import type { BlindsPageModel } from './hooks/useBlindsPage';

const DEFAULT_ADVANTAGES_TITLE = 'Преимущества жалюзи на заказ';
const DEFAULT_MATERIALS_TITLE = 'Ткани, материалы и механизмы';
const DEFAULT_COMPARISON_TITLE = 'Сравнение систем жалюзи';
const DEFAULT_COMPARISON_NOTE =
  'Характеристики приведены по данным производителей и указаны ориентировочно. ' +
  'Подберём систему, ткань и способ установки под ваше окно на бесплатном замере.';
const DEFAULT_MATERIALS_COMPARISON_NOTE =
  'Свойства указаны ориентировочно — так ткани и механизмы ведут себя при обычной домашней ' +
  'эксплуатации. Стоимость показана относительно: «бюджетно», «средне», «дорого». ' +
  'Точную смету мастер составит после бесплатного замера.';

/** Колонка таблицы сравнения систем: ключ поля изделия и подпись. */
type ComparisonColumn = { key: 'mountType' | 'material' | 'controlType'; title: string };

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
  product: BlindsProduct;
  getImageUrl: (url: string | null | undefined) => string;
}) {
  const imageUrl = getImageUrl(product.imageUrl);
  const specs: { label: string; value: string }[] = [
    ...(product.mountType ? [{ label: 'Установка', value: product.mountType }] : []),
    ...(product.material ? [{ label: 'Материал', value: product.material }] : []),
    ...(product.controlType ? [{ label: 'Управление', value: product.controlType }] : []),
    ...(product.characteristics ?? []),
  ];

  return (
    <article className={styles.productCard}>
      <div className={styles.productMedia}>
        {imageUrl ? (
          <img src={imageUrl} alt={`${product.name} — система жалюзи`} loading="lazy" />
        ) : (
          <div className={styles.productMediaPlaceholder} aria-hidden="true">
            <span className={styles.productMediaName}>{product.name}</span>
            <span className={styles.productMediaSpecs}>
              {product.mountType && <span>{product.mountType}</span>}
              {product.material && <span>{product.material}</span>}
            </span>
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
              // Подписи могут повторяться (напр., «Установка» и в характеристиках)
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

/** Таблица сравнения изделий (систем): строка — изделие, колонки — установка, материал, управление. */
function ComparisonBlock({
  products,
  categoryNameByProductId,
  columns,
  title,
  note,
}: {
  products: BlindsProduct[];
  categoryNameByProductId: Map<string, string>;
  columns: ComparisonColumn[];
  title: string;
  note: string;
}) {
  return (
    <section className={styles.comparisonSection} aria-label="Сравнение систем">
      <h2 className={styles.sectionTitle}>{title}</h2>
      <div className={styles.tableScroll}>
        <table className={styles.comparisonTable}>
          <thead>
            <tr>
              <th scope="col">Изделие</th>
              {columns.map((column) => (
                <th key={column.key} scope="col">
                  {column.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.slug}>
                <th scope="row">
                  <span className={styles.comparisonCategory}>
                    {categoryNameByProductId.get(product.id)}
                  </span>
                  {product.name}
                </th>
                {columns.map((column) => (
                  <td key={column.key}>{product[column.key] ?? '—'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.comparisonNote}>{note}</p>
    </section>
  );
}

/** Группа тканей, материалов или механизмов: аккордеон карточек и таблица сравнения по параметрам группы. */
function MaterialGroupBlock({
  group,
  showComparison,
  getImageUrl,
}: {
  group: BlindsMaterialGroup;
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

      <BlindsMaterialAccordion group={group} getImageUrl={getImageUrl} />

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

export function BlindsPageView({ model }: { model: BlindsPageModel }) {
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
  const heroNotes = resolveHeroNotes(settings.heroNotes, DEFAULT_BLINDS_HERO_NOTES);

  // Таблица сравнения систем: строки — все изделия раздела по порядку категорий
  const comparisonProducts = categories.flatMap((category) => category.products);
  const categoryNameByProductId = new Map<string, string>();
  for (const category of categories) {
    for (const product of category.products) {
      categoryNameByProductId.set(product.id, category.name);
    }
  }
  const comparisonColumns: ComparisonColumn[] = [
    ...(settings.comparisonShowMount !== false
      ? [{ key: 'mountType' as const, title: 'Установка' }]
      : []),
    ...(settings.comparisonShowMaterial !== false
      ? [{ key: 'material' as const, title: 'Материал' }]
      : []),
    ...(settings.comparisonShowControl !== false
      ? [{ key: 'controlType' as const, title: 'Управление' }]
      : []),
  ];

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
              {heroNotes.map((note) => (
                <li key={note.text}>
                  <HeroNoteIcon icon={note.icon} />
                  {note.text}
                </li>
              ))}
            </ul>
          </div>
          {settings.heroImageUrl && (
            <div className={styles.heroImage}>
              <img src={getImageUrl(settings.heroImageUrl)} alt={settings.title} loading="eager" />
            </div>
          )}
        </section>

        {settings.advantagesShow !== false && advantages.length > 0 && (
          <BlindsAdvantagesAccordion
            items={advantages}
            title={settings.advantagesTitle?.trim() || DEFAULT_ADVANTAGES_TITLE}
          />
        )}

        {categories.length > 0 && (
          <section className={styles.categoriesSection} aria-label="Типы изделий">
            <h2 className={styles.sectionTitle}>Выберите тип изделий</h2>
            <div className={styles.categoryTabs} role="tablist" aria-label="Типы изделий">
              {categories.map((category) => {
                const isActive = activeCategory?.slug === category.slug;
                return (
                  <button
                    key={category.slug}
                    type="button"
                    role="tab"
                    id={`blinds-tab-${category.slug}`}
                    aria-selected={isActive}
                    aria-controls="blinds-category-panel"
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
                id="blinds-category-panel"
                role="tabpanel"
                aria-labelledby={`blinds-tab-${activeCategory.slug}`}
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
                      aria-label={`Системы: ${activeCategory.name}`}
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
                            {product.mountType && (
                              <span className={styles.productTabType}>{product.mountType}</span>
                            )}
                            <span>{product.name}</span>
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

        {settings.comparisonShow !== false &&
          comparisonColumns.length > 0 &&
          comparisonProducts.length > 0 && (
            <ComparisonBlock
              products={comparisonProducts}
              categoryNameByProductId={categoryNameByProductId}
              columns={comparisonColumns}
              title={settings.comparisonTitle?.trim() || DEFAULT_COMPARISON_TITLE}
              note={settings.comparisonNote?.trim() || DEFAULT_COMPARISON_NOTE}
            />
          )}

        {settings.materialsShow !== false && materials.length > 0 && (
          <section className={styles.materialsSection} aria-label="Ткани, материалы и механизмы">
            <h2 className={styles.sectionTitle}>
              {settings.materialsTitle?.trim() || DEFAULT_MATERIALS_TITLE}
            </h2>
            {materials.map((group, groupIndex) => (
              <MaterialGroupBlock
                key={`${groupIndex}-${group.name}`}
                group={group}
                showComparison={settings.materialsComparisonShow !== false}
                getImageUrl={getImageUrl}
              />
            ))}
            {settings.materialsComparisonShow !== false && (
              <p className={styles.comparisonNote}>
                {settings.materialsComparisonNote?.trim() || DEFAULT_MATERIALS_COMPARISON_NOTE}
              </p>
            )}
          </section>
        )}

        {settings.stepsShow !== false && steps.length > 0 && <StepsTimeline steps={steps} />}

        {faq.length > 0 && <FaqBlock items={faq} />}

        <BlindsCtaBlock settings={settings} getImageUrl={getImageUrl} />
      </div>
    </div>
  );
}
