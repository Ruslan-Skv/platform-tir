import {
  ArrowsUpDownIcon,
  Bars3Icon,
  BoltIcon,
  CheckBadgeIcon,
  ClockIcon,
  EyeSlashIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';

import type { StretchCeilingsInfoCard } from '@/shared/api/stretch-ceilings';
import {
  AccordionCard,
  HorizontalAccordion,
  pickIconByTitle,
} from '@/shared/ui/HorizontalAccordion';
import type { AccordionIcon, AccordionIconRule } from '@/shared/ui/HorizontalAccordion';

import styles from './StretchCeilingsPage.module.css';

/** Иконка преимущества подбирается по словам в его заголовке */
const ADVANTAGE_ICON_RULES: AccordionIconRule[] = [
  { pattern: /монтаж|срок|быстр|день|дня/i, icon: BoltIcon },
  { pattern: /ровн|поверхн|гладк/i, icon: Bars3Icon },
  { pattern: /защит|протечк|вод|влаг/i, icon: ShieldCheckIcon },
  { pattern: /высот|потер|размер/i, icon: ArrowsUpDownIcon },
  { pattern: /скрыт|коммуникац|провод/i, icon: EyeSlashIcon },
  { pattern: /долговеч|служб|надёж/i, icon: ClockIcon },
  { pattern: /уход|чист|мыть/i, icon: SparklesIcon },
  { pattern: /безопасн|сертификат|пожар/i, icon: CheckBadgeIcon },
];

const FALLBACK_ICONS: AccordionIcon[] = [
  BoltIcon,
  ShieldCheckIcon,
  SparklesIcon,
  ClockIcon,
  CheckBadgeIcon,
];

type StretchCeilingsAdvantagesAccordionProps = {
  items: StretchCeilingsInfoCard[];
  title: string;
};

/** Преимущества натяжных потолков — цветной аккордеон (голубой/салатовый) с подсветкой за курсором. */
export function StretchCeilingsAdvantagesAccordion({
  items,
  title,
}: StretchCeilingsAdvantagesAccordionProps) {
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

type StretchCeilingsInfoAccordionProps = {
  items: StretchCeilingsInfoCard[];
  title: string;
  label: string;
  /** Значок блока — общий для всех карточек (конструкции, световые решения) */
  icon: AccordionIcon;
};

/**
 * Блок карточек «заголовок + текст» (конструкции, световые решения) — цветной аккордеон
 * с подсветкой за курсором, как у преимуществ, но в другой паре тонов (фиолетовый/фуксия).
 */
export function StretchCeilingsInfoAccordion({
  items,
  title,
  label,
  icon,
}: StretchCeilingsInfoAccordionProps) {
  return (
    <section className={styles.infoSection} aria-label={label}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      <HorizontalAccordion
        variant="violet"
        spotlight
        ariaLabel={title}
        items={items.map((item, index) => ({
          key: `${index}-${item.title}`,
          label: item.title,
          content: <AccordionCard icon={icon} title={item.title} text={item.text} />,
        }))}
      />
    </section>
  );
}
