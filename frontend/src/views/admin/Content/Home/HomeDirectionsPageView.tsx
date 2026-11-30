'use client';

import { formatProductsCount } from '@/shared/lib/pluralize-products';
import { categories } from '@/widgets/home/lib/constants';

import { SectionVisibilityCheckbox } from '../shared/SectionVisibilityCheckbox';
import styles from './HomeDirectionsPage.module.css';
import type {
  AdminDirectionSectionOption,
  HomeDirectionsPageModel,
} from './hooks/useHomeDirectionsPage';

type HomeDirectionsPageViewProps = {
  model: HomeDirectionsPageModel;
};

/** Группировка разделов по верхнему пункту навигации для <optgroup>. */
function buildGroups(sections: AdminDirectionSectionOption[]) {
  const groups: { label: string; options: AdminDirectionSectionOption[] }[] = [];
  for (const section of sections) {
    const topName =
      section.level === 'item' ? section.name : (section.parentName ?? '').split(' → ')[0];
    let group = groups.find((g) => g.label === topName);
    if (!group) {
      group = { label: topName, options: [] };
      groups.push(group);
    }
    group.options.push(section);
  }
  return groups;
}

function optionValue(section: AdminDirectionSectionOption): string {
  return `${section.level}:${section.id}`;
}

function optionLabel(section: AdminDirectionSectionOption): string {
  const prefix = section.level === 'item' ? '' : '— ';
  const count =
    section.productCount != null
      ? ` — ${formatProductsCount(section.productCount)}`
      : ' — нет товаров';
  return `${prefix}${section.name} (${section.href})${count}`;
}

export function HomeDirectionsPageView({ model }: HomeDirectionsPageViewProps) {
  const {
    data,
    images,
    drafts,
    loading,
    uploading,
    saving,
    errors,
    successes,
    previewUrl,
    handleFileChange,
    setDraft,
    saveDirection,
    setFileInputRef,
    triggerFileInput,
  } = model;

  const sections = data?.availableSections ?? [];
  const groups = buildGroups(sections);
  const directionsBySlug = new Map((data?.directions ?? []).map((d) => [d.slug, d]));

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Наши направления</h1>
        <p className={styles.subtitle}>
          Картинки, привязка карточек к разделам сайта и счётчик товаров для блока «Наши
          направления» на главной странице. Разделы для привязки берутся из «Меню навигации»
          (скрытые разделы не показываются).
        </p>
      </header>

      <SectionVisibilityCheckbox sectionKey="directionsVisible" sectionLabel="Наши направления" />

      {loading ? (
        <p>Загрузка...</p>
      ) : (
        <div className={styles.grid}>
          {categories.map((cat) => {
            const url = previewUrl(images[cat.slug] ?? '');
            const direction = directionsBySlug.get(cat.slug);
            const draft = drafts[cat.slug] ?? { navValue: '', showProductCount: false };
            const selectedSection = sections.find((s) => optionValue(s) === draft.navValue) ?? null;
            const countAvailable = selectedSection != null && selectedSection.productCount != null;
            const binding = direction?.binding ?? null;

            return (
              <div key={cat.slug} className={styles.card}>
                <h3 className={styles.cardTitle}>{cat.name}</h3>
                {url ? (
                  <img src={url} alt={cat.name} className={styles.preview} />
                ) : (
                  <div className={styles.placeholder}>Картинка по умолчанию</div>
                )}
                <div className={styles.actions}>
                  <input
                    ref={(el) => setFileInputRef(cat.slug, el)}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className={styles.fileInput}
                    onChange={(e) => handleFileChange(cat.slug, e)}
                  />
                  <button
                    type="button"
                    className={styles.uploadBtn}
                    disabled={uploading !== null}
                    onClick={() => triggerFileInput(cat.slug)}
                  >
                    {uploading === cat.slug ? 'Загрузка...' : 'Загрузить изображение'}
                  </button>
                </div>

                <div className={styles.bindingSection}>
                  <label className={styles.fieldLabel} htmlFor={`direction-section-${cat.slug}`}>
                    Раздел сайта
                  </label>
                  <select
                    id={`direction-section-${cat.slug}`}
                    className={styles.select}
                    value={draft.navValue}
                    onChange={(e) => {
                      const value = e.target.value;
                      const next = sections.find((s) => optionValue(s) === value) ?? null;
                      // У раздела без товаров счётчик включать нельзя — сбрасываем сразу
                      setDraft(cat.slug, {
                        navValue: value,
                        showProductCount:
                          next != null && next.productCount != null
                            ? draft.showProductCount
                            : false,
                      });
                    }}
                  >
                    <option value="">— Без привязки —</option>
                    {groups.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.options.map((section) => (
                          <option key={optionValue(section)} value={optionValue(section)}>
                            {optionLabel(section)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>

                  {binding && !binding.isActive && (
                    <p className={styles.warning}>
                      Раздел «{binding.name}» скрыт в меню навигации — ссылка и счётчик на карточке
                      не показываются.
                    </p>
                  )}

                  <label
                    className={`${styles.checkboxLabel} ${!countAvailable ? styles.checkboxDisabled : ''}`}
                    title={
                      selectedSection
                        ? countAvailable
                          ? undefined
                          : 'В этом разделе нет товаров'
                        : 'Сначала выберите раздел'
                    }
                  >
                    <input
                      type="checkbox"
                      checked={draft.showProductCount}
                      disabled={!countAvailable}
                      onChange={(e) => setDraft(cat.slug, { showProductCount: e.target.checked })}
                    />
                    Показывать количество товаров
                  </label>

                  <button
                    type="button"
                    className={styles.saveBtn}
                    disabled={saving !== null || uploading !== null}
                    onClick={() => saveDirection(cat.slug)}
                  >
                    {saving === cat.slug ? 'Сохранение...' : 'Сохранить'}
                  </button>
                </div>

                {errors[cat.slug] && <p className={styles.error}>{errors[cat.slug]}</p>}
                {successes[cat.slug] && <p className={styles.success}>{successes[cat.slug]}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
