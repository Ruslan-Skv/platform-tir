'use client';

import React from 'react';

import { useFormContext } from '@/features/forms';
import actionButtonStyles from '@/features/forms/ui/ActionButtons/ActionButton.module.css';
import { SiteFeedbackFooterButton } from '@/features/site-feedback';
import type { CompanyInfo, SocialLinks } from '@/shared/constants/footer';
import { getSafeHref } from '@/shared/lib/sanitize';
import { Button } from '@/shared/ui/Button';

import styles from './ContactSection.module.css';

interface ContactSectionProps {
  companyInfo: CompanyInfo;
  socialLinks: SocialLinks;
}

export const ContactSection: React.FC<ContactSectionProps> = ({ companyInfo, socialLinks }) => {
  const { directorMessageModal } = useFormContext();

  const handleDirectorMessage = () => {
    directorMessageModal.open();
  };

  // Пустые строки (новый экземпляр, профиль ещё не заполнен) не показываем
  const hours = [
    companyInfo.workingHours.weekdays,
    companyInfo.workingHours.saturday,
    companyInfo.workingHours.sunday,
  ]
    .map((line) => line.trim())
    .filter(Boolean);
  const vkHref = getSafeHref(socialLinks.vk.href);

  return (
    <div className={styles.section}>
      <h3 className={styles.title}>Контакты</h3>

      <div className={styles.contactInfo}>
        {companyInfo.phone ? <p className={styles.phone}>{companyInfo.phone}</p> : null}
        {companyInfo.email ? (
          <p className={styles.email}>
            <a href={`mailto:${companyInfo.email}`} className={styles.emailLink}>
              {companyInfo.email}
            </a>
          </p>
        ) : null}
        {hours.length > 0 ? (
          <>
            <h4 className={styles.subtitle}>Режим работы</h4>
            {hours.map((line) => (
              <p key={line} className={styles.text}>
                {line}
              </p>
            ))}
          </>
        ) : null}

        <Button
          variant="outline"
          onClick={handleDirectorMessage}
          className={`${actionButtonStyles.button} ${actionButtonStyles.callback} ${styles.directorButton}`}
          data-action-button="callback"
        >
          Письмо директору
        </Button>

        {/* Видна только на телефоне и планшете: там плавающая иконка обратной связи отключена */}
        <SiteFeedbackFooterButton />
      </div>

      {/* Без ссылки на соцсеть весь блок не показываем */}
      {vkHref ? (
        <div className={styles.social}>
          <p className={styles.socialText}>Мы в соцсетях:</p>
          <a
            href={vkHref}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.socialLink}
            aria-label={socialLinks.vk.ariaLabel}
          >
            <img src={socialLinks.vk.icon} alt="VK" className={styles.socialIcon} loading="lazy" />
          </a>
        </div>
      ) : null}
    </div>
  );
};
