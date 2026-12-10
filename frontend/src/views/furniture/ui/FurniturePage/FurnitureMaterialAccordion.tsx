import { CheckIcon } from '@heroicons/react/24/outline';

import type { FurnitureMaterialGroup } from '@/shared/api/furniture';
import { HorizontalAccordion } from '@/shared/ui/HorizontalAccordion';

import styles from './FurniturePage.module.css';

type FurnitureMaterialAccordionProps = {
  group: FurnitureMaterialGroup;
  getImageUrl: (url: string | null | undefined) => string;
};

/** Аккордеон карточек группы материалов: карточка материала или бренда с описанием и сильными сторонами. */
export function FurnitureMaterialAccordion({
  group,
  getImageUrl,
}: FurnitureMaterialAccordionProps) {
  return (
    <HorizontalAccordion
      ariaLabel={group.name}
      items={(group.items ?? []).map((item, index) => {
        const imageUrl = item.imageUrl ? getImageUrl(item.imageUrl) : null;
        const contentClass = imageUrl
          ? `${styles.accContent} ${styles.accContentWithImage}`
          : styles.accContent;

        return {
          key: `${index}-${item.name}`,
          label: item.name,
          content: (
            <div className={contentClass}>
              {imageUrl && (
                <div className={styles.accMedia}>
                  <img src={imageUrl} alt={`${group.name}: ${item.name}`} loading="lazy" />
                </div>
              )}

              <div className={styles.accMain}>
                <h4 className={styles.materialName}>{item.name}</h4>
                {item.tagline && <p className={styles.materialTagline}>{item.tagline}</p>}
                <p className={styles.materialDescription}>{item.description}</p>
              </div>

              {item.advantages.length > 0 && (
                <div className={styles.accPros}>
                  <span className={styles.accProsTitle}>Сильные стороны</span>
                  <ul className={styles.materialAdvantages}>
                    {item.advantages.map((advantage) => (
                      <li key={advantage}>
                        <CheckIcon className={styles.advantageIcon} aria-hidden="true" />
                        {advantage}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ),
        };
      })}
    />
  );
}
