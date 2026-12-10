import {
  ArchiveBoxIcon,
  BoltIcon,
  ClipboardDocumentListIcon,
  DocumentTextIcon,
  ScaleIcon,
  ShieldCheckIcon,
  Squares2X2Icon,
  SwatchIcon,
  TruckIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';

import type { FurnitureInfoCard } from '@/shared/api/furniture';
import {
  AccordionCard,
  HorizontalAccordion,
  pickIconByTitle,
} from '@/shared/ui/HorizontalAccordion';
import type { AccordionIcon, AccordionIconRule } from '@/shared/ui/HorizontalAccordion';

import styles from './FurniturePage.module.css';

type FurnitureAdvantagesAccordionProps = {
  items: FurnitureInfoCard[];
  title: string;
};

/** Иконка карточки подбирается по словам в её заголовке */
const ICON_RULES: AccordionIconRule[] = [
  { pattern: /размер|габарит|помещени/i, icon: ScaleIcon },
  { pattern: /производств|завод|цех/i, icon: WrenchScrewdriverIcon },
  { pattern: /замер|проект|дизайн/i, icon: ClipboardDocumentListIcon },
  { pattern: /конфигурац|планировк|форм[ае]/i, icon: Squares2X2Icon },
  { pattern: /материал|фурнитур/i, icon: SwatchIcon },
  { pattern: /наполнени|хранени|вещи|полк|ящик/i, icon: ArchiveBoxIcon },
  { pattern: /смета|договор|оплат|цен|стоимост/i, icon: DocumentTextIcon },
  { pattern: /доставк|сборк|гаранти|монтаж/i, icon: TruckIcon },
  { pattern: /срок|врем|быстр/i, icon: BoltIcon },
];

const FALLBACK_ICONS: AccordionIcon[] = [
  ScaleIcon,
  WrenchScrewdriverIcon,
  ClipboardDocumentListIcon,
  Squares2X2Icon,
  SwatchIcon,
  ArchiveBoxIcon,
  DocumentTextIcon,
  ShieldCheckIcon,
];

/**
 * Преимущества — тот же аккордеон, что и у материалов, но в цветном оформлении:
 * карточки чередуют голубой и салатовый (цвета вкладок видов мебели и изделий),
 * за курсором по карточкам идёт подсветка.
 */
export function FurnitureAdvantagesAccordion({ items, title }: FurnitureAdvantagesAccordionProps) {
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
              icon={pickIconByTitle(item.title, ICON_RULES, FALLBACK_ICONS, index)}
              title={item.title}
              text={item.text}
            />
          ),
        }))}
      />
    </section>
  );
}
