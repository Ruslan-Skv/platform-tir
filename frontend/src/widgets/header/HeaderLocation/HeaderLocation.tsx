'use client';

import { MapPinIcon } from '@heroicons/react/24/outline';

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { usePathname } from 'next/navigation';

import { useAnySalonOpen } from '@/features/contacts/useAnySalonOpen';
import { usePublicContacts } from '@/features/contacts/usePublicContacts';
import { useCompanyContacts } from '@/shared/lib/contexts/SitePublicConfigContext';
import tooltipStyles from '@/shared/ui/BadgeTooltip/BadgeTooltip.module.css';

import { ContactsPopover } from './ContactsPopover';
import styles from './HeaderLocation.module.css';

/** Пауза перед показом окошка (мс): не открывать его при случайном проведении курсора. */
const OPEN_DELAY_MS = 120;
/** Пауза перед закрытием (мс): курсор успевает перейти с кнопки на окошко. */
const CLOSE_DELAY_MS = 180;
/** Зазор между кнопкой (или низом шапки) и окошком, px — как у подсказки знака «Победа». */
const POPOVER_GAP = 10;
/** Отступ от краёв экрана до окошка, px. */
const VIEWPORT_PAD = 12;
/**
 * Ширина окошка, px (вместе с полями). Шире подсказки знака «Победа», чью рамку окошко использует:
 * текст в нём плотный (график, примечания), и при 420 px почти каждая строка переносится —
 * окошко вырастает вдвое и не помещается на экран без прокрутки. Ширина задана явно, а позиция
 * считается от неё: иначе окошко, прижатое к левому краю кнопки, ограничено местом до края экрана.
 */
const POPOVER_WIDTH = 480;
/** Ширина окошка — на узком экране меньше: отступ от краёв, как у позиции. */
const POPOVER_WIDTH_CSS = `min(${POPOVER_WIDTH}px, calc(100vw - ${2 * VIEWPORT_PAD}px))`;
/** Окошку всегда хватает высоты на статус и ссылку «Все контакты», px. */
const POPOVER_MIN_HEIGHT = 160;
/** Отступ стрелки от левого края окошка (rem) — задан у BadgeTooltip (side=bottom). */
const ARROW_LEFT_REM = 0.55;

export interface HeaderLocationProps {
  /** false — только иконка (шапка-«пилюля»: текст в ряду пилюли не помещается). */
  showLabel?: boolean;
  /**
   * Где открывается окошко контактов: below — под кнопкой (верхняя панель шапки);
   * header — под всей шапкой (кнопка в ряду «пилюли», под ней — навигация).
   */
  placement?: 'below' | 'header';
  /** Класс кнопки — тот же, что у соседних иконок этого места шапки. */
  buttonClassName?: string;
  /** Класс иконки — тот же, что у соседних иконок. */
  iconClassName?: string;
  /** true — место шапки скрыто (панель свернулась): окошко закрыто и не открывается. */
  disabled?: boolean;
}

interface PopoverPosition {
  top: number;
  left: number;
  maxHeight: number;
  /** Смещение стрелки вправо (px): окошко сдвинули от края экрана, а стрелка остаётся под кнопкой. */
  arrowShift: number;
}

/**
 * Иконка локации — в фирменном цвете кнопок шапки; класс потребителя задаёт размер и отступы.
 * anySalonOpen — сейчас открыт хотя бы один салон: центральный кружок метки зелёный.
 */
function locationIconClass(iconClassName?: string, anySalonOpen = false) {
  const classes = [styles.locationIcon, anySalonOpen && styles.locationIconOpen].filter(Boolean);
  return iconClassName ? [iconClassName, ...classes].join(' ') : classes.join(' ');
}

/** Иконка локации с городом — в кнопке шапки и в ряду телефона мобильной шапки. */
export function LocationLabel({
  className,
  iconClassName,
  anySalonOpen = false,
}: {
  className?: string;
  iconClassName?: string;
  /** Сейчас открыт хотя бы один салон — кружок метки зелёный */
  anySalonOpen?: boolean;
}) {
  // Город компании — из профиля («Настройки → Компания и бренд»)
  const { cityLabel } = useCompanyContacts();

  return (
    <span className={className}>
      <MapPinIcon className={locationIconClass(iconClassName, anySalonOpen)} aria-hidden />
      {cityLabel}
    </span>
  );
}

/**
 * Локация компании в шапке публичного сайта. На десктопе по наведению (а с клавиатуры и
 * на планшете — по нажатию) открывает окошко с контактами из блока «Контакты»: салоны
 * с адресами и телефонами, менеджеры. Окошко выглядит как подсказка знака «Победа» рядом
 * с логотипом (та же рамка BadgeTooltip), но его содержимое интерактивное — ссылки,
 * — поэтому показ и позиция — на состоянии: окошко рисуется в портале и позиционируется
 * фиксированно относительно кнопки. Пока открыт хотя бы один салон, центральный кружок
 * иконки зелёный (useAnySalonOpen).
 */
export function HeaderLocation({
  showLabel = true,
  placement = 'below',
  buttonClassName,
  iconClassName,
  disabled = false,
}: HeaderLocationProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  /** Окошко открыто с клавиатуры — фокус нужно перенести в него: в портале оно в конце
   * документа, и Tab с кнопки ушёл бы в соседнюю иконку шапки. */
  const focusPopoverRef = useRef(false);
  const [open, setOpen] = useState(false);
  /** Открыто нажатием — не закрывается, когда курсор уходит. */
  const [pinned, setPinned] = useState(false);
  const [hoveredTrigger, setHoveredTrigger] = useState(false);
  const [hoveredPopover, setHoveredPopover] = useState(false);
  const [position, setPosition] = useState<PopoverPosition>({
    top: 0,
    left: 0,
    maxHeight: 0,
    arrowShift: 0,
  });
  const popoverId = useId();
  const pathname = usePathname();
  // Контакты — сразу при загрузке шапки: по ним иконка знает, открыт ли салон, а окошко
  // открывается уже с данными
  const contacts = usePublicContacts();
  const { cityLabel } = useCompanyContacts();
  const anySalonOpen = useAnySalonOpen();

  const hovered = hoveredTrigger || hoveredPopover;

  const close = useCallback(() => {
    setOpen(false);
    setPinned(false);
  }, []);

  // Наведение: окошко открывается после паузы — не на случайном проведении курсора…
  useEffect(() => {
    if (pinned || !hovered) return;
    const timer = setTimeout(() => setOpen(true), OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hovered, pinned]);

  // …и закрывается тоже с паузой — курсор успевает перейти с кнопки на окошко
  useEffect(() => {
    if (pinned || hovered) return;
    const timer = setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hovered, pinned]);

  // Окошко не переживает смену страницы и не остаётся открытым у скрытой панели шапки
  useEffect(() => {
    close();
  }, [pathname, disabled, close]);

  // Открыто с клавиатуры: фокус — на первой ссылке окошка
  useLayoutEffect(() => {
    if (!open || !focusPopoverRef.current) return;
    focusPopoverRef.current = false;
    popoverRef.current?.querySelector<HTMLElement>('a[href], button')?.focus();
  }, [open]);

  // Клик или касание вне кнопки и окошка, уход фокуса и Escape закрывают окошко
  useEffect(() => {
    if (!open) return;
    const inside = (target: EventTarget | null) =>
      target instanceof Node &&
      (triggerRef.current?.contains(target) || popoverRef.current?.contains(target));
    const onPointerDown = (e: PointerEvent) => {
      if (!inside(e.target)) close();
    };
    const onFocusIn = (e: FocusEvent) => {
      if (!inside(e.target)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Фокус возвращается кнопке, только если был в окошке
      if (popoverRef.current?.contains(document.activeElement)) triggerRef.current?.focus();
      close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    // В «пилюле» под кнопкой — ряд навигации: окошко открывается под всей шапкой
    const anchorBottom =
      placement === 'header'
        ? (trigger.closest('header')?.getBoundingClientRect().bottom ?? rect.bottom)
        : rect.bottom;
    const top = Math.max(VIEWPORT_PAD, anchorBottom) + POPOVER_GAP;
    // Левый край — у левого края кнопки, как у подсказки знака «Победа». Если окошко не
    // помещается до края экрана — сдвигаем его влево, а стрелку возвращаем под кнопку
    const left = Math.max(
      VIEWPORT_PAD,
      Math.min(rect.left, window.innerWidth - VIEWPORT_PAD - (popoverRef.current?.offsetWidth ?? 0))
    );
    const arrowShift = Math.max(0, rect.left - left);
    setPosition({
      top,
      left,
      maxHeight: Math.max(POPOVER_MIN_HEIGHT, window.innerHeight - top - VIEWPORT_PAD),
      arrowShift,
    });
  }, [placement]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    // Классическая шапка прокручивается вместе со страницей — окошко следует за кнопкой,
    // а когда кнопка ушла с экрана, закрывается
    const onViewportChange = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect || rect.bottom <= 0 || rect.top >= window.innerHeight) {
        close();
        return;
      }
      updatePosition();
    };
    window.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('resize', onViewportChange);
    return () => {
      window.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('resize', onViewportChange);
    };
  }, [open, updatePosition, close]);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (open) {
      // Закрыли кликом: наведение откроет окошко снова только после нового входа курсора
      setHoveredTrigger(false);
      setHoveredPopover(false);
      close();
      return;
    }
    // detail === 0 — нажатие с клавиатуры (Enter, пробел)
    focusPopoverRef.current = e.detail === 0;
    setPinned(true);
    setOpen(true);
  };

  const triggerClassName = buttonClassName
    ? `${buttonClassName} ${styles.trigger}`
    : styles.trigger;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={showLabel ? undefined : cityLabel || 'Контакты компании'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onMouseEnter={() => {
          if (!disabled) setHoveredTrigger(true);
        }}
        onMouseLeave={() => setHoveredTrigger(false)}
        onClick={handleClick}
      >
        {showLabel ? (
          <LocationLabel
            className={styles.label}
            iconClassName={iconClassName}
            anySalonOpen={anySalonOpen}
          />
        ) : (
          <MapPinIcon className={locationIconClass(iconClassName, anySalonOpen)} aria-hidden />
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label="Контакты компании"
            className={`${tooltipStyles.tooltip} ${tooltipStyles.tooltip_side_bottom} ${tooltipStyles.tooltipWide} ${styles.popover}`}
            style={
              {
                top: position.top,
                left: position.left,
                maxHeight: position.maxHeight,
                // Явная ширина (вместе с полями) — и она же предел: рамка подсказки ограничивает
                // окошко своими 440 px, отчего строки переносились на лишние строки
                width: POPOVER_WIDTH_CSS,
                maxWidth: POPOVER_WIDTH_CSS,
                boxSizing: 'border-box',
                // У подсказки-тултипа pointer-events: none — здесь содержимое интерактивное
                pointerEvents: 'auto',
                // Стрелка — под кнопкой, даже когда окошко сдвинуто от края экрана
                '--popover-arrow-left': `calc(${ARROW_LEFT_REM}rem + ${position.arrowShift}px)`,
              } as React.CSSProperties
            }
            onMouseEnter={() => setHoveredPopover(true)}
            onMouseLeave={() => setHoveredPopover(false)}
          >
            <div className={styles.popoverBody}>
              <ContactsPopover contacts={contacts} onClose={close} />
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
