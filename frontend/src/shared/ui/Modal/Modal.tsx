import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { XMarkIcon } from '@heroicons/react/24/outline';

import React from 'react';

import styles from './Modal.module.css';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: React.ReactNode;
  /** Название окна для скринридателя, когда видимого заголовка нет */
  ariaLabel?: string;
  /** Содержимое справа от заголовка (например индикатор заполнения / «Создано»). */
  titleAside?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showCloseButton?: boolean;
  /** Уменьшает отступы панели и заголовка на экранах ≤767px */
  compactOnMobile?: boolean;
  /** Доп. класс для панели */
  className?: string;
  /** Доп. класс для области контента под заголовком */
  contentClassName?: string;
  /** Доп. класс для заголовка */
  titleClassName?: string;
  /** Не центрировать по вертикали — панель у верхнего края (стабильнее при смене высоты) */
  alignTop?: boolean;
  /**
   * «Матовое стекло» панели (публичный сайт) — как «пилюля» шапки и окошко бургера;
   * на десктопе — «облако» под курсором
   */
  glass?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  title,
  ariaLabel,
  titleAside,
  size = 'md',
  showCloseButton = true,
  compactOnMobile = false,
  className,
  contentClassName,
  titleClassName,
  alignTop = false,
  glass = false,
}) => {
  const sizeClasses = {
    sm: styles.sizeSm,
    md: styles.sizeMd,
    lg: styles.sizeLg,
    xl: styles.sizeXl,
  };

  /**
   * «Облако» под курсором на стеклянной панели — как подсветка карточек аккордеона
   * преимуществ (HorizontalAccordion, spotlight). Координаты курсора пишем в
   * CSS-переменные панели, без состояния; показывает и прячет облако сам CSS (по :hover).
   */
  const handlePanelPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const panel = event.currentTarget;
    const rect = panel.getBoundingClientRect();
    panel.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    panel.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      // роль dialog у корневого элемента окна — название для скринридателя принадлежит ему
      aria-label={title ? undefined : ariaLabel}
      className={styles.dialog}
    >
      <DialogBackdrop
        transition
        className={`${styles.backdrop} ${glass ? styles.backdropGlass : ''}`.trim()}
      />

      <div className={styles.container}>
        <div className={`${styles.center} ${alignTop ? styles.centerAlignTop : ''}`.trim()}>
          <DialogPanel
            transition
            onPointerMove={glass ? handlePanelPointerMove : undefined}
            className={`${styles.panel} ${sizeClasses[size]} ${compactOnMobile ? styles.panelCompactMobile : ''} ${glass ? styles.panelGlass : ''} ${className ?? ''}`.trim()}
          >
            {(title || showCloseButton) && (
              <div
                className={`${styles.header} ${title ? styles.headerWithTitle : styles.headerWithoutTitle} ${compactOnMobile ? styles.headerCompactMobile : ''}`.trim()}
              >
                {title && (
                  <>
                    {titleAside != null ? (
                      <div className={styles.titleRow}>
                        <DialogTitle
                          className={`${styles.title} ${compactOnMobile ? styles.titleCompactMobile : ''} ${titleClassName ?? ''}`.trim()}
                        >
                          {title}
                        </DialogTitle>
                        <div className={styles.titleAside}>{titleAside}</div>
                      </div>
                    ) : (
                      <DialogTitle
                        className={`${styles.title} ${compactOnMobile ? styles.titleCompactMobile : ''} ${titleClassName ?? ''}`.trim()}
                      >
                        {title}
                      </DialogTitle>
                    )}
                  </>
                )}

                {showCloseButton && (
                  <button
                    type="button"
                    className={styles.closeButton}
                    onClick={onClose}
                    aria-label="Закрыть модальное окно"
                  >
                    <XMarkIcon className={styles.closeIcon} />
                  </button>
                )}
              </div>
            )}

            <div className={`${styles.content} ${contentClassName ?? ''}`.trim()}>{children}</div>
          </DialogPanel>
        </div>
      </div>
    </Dialog>
  );
};
