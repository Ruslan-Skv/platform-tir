'use client';

import { Bars3Icon } from '@heroicons/react/24/outline';

import React from 'react';

import { ActionButton } from '@/features/forms';
import { useFormContext } from '@/features/forms';
import { useCompanyContacts } from '@/shared/lib/contexts/SitePublicConfigContext';

import styles from './ActionButtons.module.css';

export interface ActionButtonsProps {
  onMobileMenuOpen?: () => void;
  mobile?: boolean;
  /** Иконка слева от номера телефона в ряду шапки — локация компании в «пилюле» липкой шапки. */
  phoneIcon?: React.ReactNode;
}

export const ActionButtons: React.FC<ActionButtonsProps> = ({
  onMobileMenuOpen,
  mobile = false,
  phoneIcon,
}) => {
  const { measurementModal, callbackModal } = useFormContext();
  // Телефон компании — из профиля («Настройки → Компания и бренд»); не указан — блока нет
  const { phone, phoneHref } = useCompanyContacts();

  const phoneBlock = phone ? (
    <div className={styles.phoneBlock}>
      <span className={styles.phoneLabel}>Наш телефон</span>
      <span className={styles.phoneLine}>
        {phoneIcon}
        <a href={phoneHref} className={styles.phone}>
          {phone}
        </a>
      </span>
    </div>
  ) : null;

  if (mobile) {
    return (
      <div className={styles.mobileButtons}>
        {phoneBlock}
        <ActionButton variant="callback" onClick={callbackModal.open} mobile />
        <ActionButton variant="measurement" onClick={measurementModal.open} mobile />
      </div>
    );
  }

  return (
    <>
      <div className={styles.desktopButtons}>
        {phoneBlock}
        <ActionButton variant="callback" onClick={callbackModal.open} />
        <ActionButton variant="measurement" onClick={measurementModal.open} />
      </div>

      <div className={styles.mobileMenuButton}>
        <button
          type="button"
          className={styles.menuButton}
          onClick={onMobileMenuOpen}
          aria-label="Открыть меню"
        >
          <Bars3Icon className={styles.menuIcon} />
        </button>
      </div>
    </>
  );
};
