import {
  AdjustmentsHorizontalIcon,
  BoltIcon,
  CheckIcon,
  ClipboardDocumentListIcon,
  CpuChipIcon,
  DocumentTextIcon,
  ShieldCheckIcon,
  SunIcon,
  SwatchIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';

import type { BlindsInfoCard, BlindsMaterialGroup } from '@/shared/api/blinds';
import {
  AccordionCard,
  HorizontalAccordion,
  pickIconByTitle,
} from '@/shared/ui/HorizontalAccordion';
import type { AccordionIcon, AccordionIconRule } from '@/shared/ui/HorizontalAccordion';

import styles from './BlindsPage.module.css';

/** Иконка преимущества подбирается по словам в его заголовке (порядок правил важен) */
const ADVANTAGE_ICON_RULES: AccordionIconRule[] = [
  { pattern: /визит|быстр|срок|дн/i, icon: BoltIcon },
  { pattern: /сверлен|установ|креплен|монтаж/i, icon: WrenchScrewdriverIcon },
  { pattern: /электропривод|умный|автомат|сценари/i, icon: CpuChipIcon },
  { pattern: /регулиров|управлен/i, icon: AdjustmentsHorizontalIcon },
  { pattern: /каталог|образц|ткан/i, icon: SwatchIcon },
  { pattern: /затемнен|свет|blackout|солнц/i, icon: SunIcon },
  { pattern: /размер|изготовл|индивидуальн/i, icon: ClipboardDocumentListIcon },
  { pattern: /договор|смета|оплат|цен/i, icon: DocumentTextIcon },
  { pattern: /гаранти/i, icon: ShieldCheckIcon },
];

const FALLBACK_ICONS: AccordionIcon[] = [
  SunIcon,
  WrenchScrewdriverIcon,
  AdjustmentsHorizontalIcon,
  SwatchIcon,
  ShieldCheckIcon,
  BoltIcon,
  DocumentTextIcon,
  ClipboardDocumentListIcon,
  CpuChipIcon,
];

type BlindsAdvantagesAccordionProps = {
  items: BlindsInfoCard[];
  title: string;
};

/** Преимущества жалюзи — цветной аккордеон (голубой/салатовый) с подсветкой за курсором. */
export function BlindsAdvantagesAccordion({ items, title }: BlindsAdvantagesAccordionProps) {
  return (
    <section className={styles.infoSection} aria-label={title}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      <HorizontalAccordion
        variant="blue-green"
        spotlight
        ariaLabel={title}
        items={items.map((item, index) => ({
          key: `${index}-${item.title}`,
          label: item.title,
          content: (
            <AccordionCard
              icon={pickIconByTitle(item.title, ADVANTAGE_ICON_RULES, FALLBACK_ICONS, index)}
              title={item.title}
              text={item.text}
            />
          ),
        }))}
      />
    </section>
  );
}

type BlindsMaterialAccordionProps = {
  group: BlindsMaterialGroup;
  getImageUrl: (url: string | null | undefined) => string;
};

/** Аккордеон карточек группы тканей, материалов или механизмов: карточка с описанием и сильными сторонами. */
export function BlindsMaterialAccordion({ group, getImageUrl }: BlindsMaterialAccordionProps) {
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
