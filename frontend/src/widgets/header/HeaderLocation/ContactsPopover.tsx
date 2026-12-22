'use client';

import { ClockIcon, MapPinIcon } from '@heroicons/react/24/outline';

import React from 'react';

import Link from 'next/link';

import type { UseQueryResult } from '@tanstack/react-query';

import { companyInfo } from '@/shared/constants/footer';
import {
  type ContactSalonInfo,
  type PublicContactsData,
  formatContactPhoneHref,
} from '@/shared/lib/contacts';
import { formatWorkingHours, formatWorkingHoursPeriod } from '@/shared/lib/working-hours';

import styles from './ContactsPopover.module.css';

export interface ContactsPopoverProps {
  /** Публичный блок «Контакты»: салоны с адресами, телефонами и менеджерами. */
  contacts: UseQueryResult<PublicContactsData>;
  /** Закрыть окошко — по клику на ссылку «Все контакты». */
  onClose: () => void;
}

/**
 * Режим работы салона в окошке — строки через «·». Пока действует временный режим
 * (отпуск, праздники), он выше акцентом, а стандартный — под ним с пометкой «Обычно».
 */
function PopoverWorkingHours({ salon }: { salon: ContactSalonInfo }) {
  const usual = formatWorkingHours(salon.workingHours);
  const temporary = salon.temporaryWorkingHours ?? [];
  if (!usual && temporary.length === 0) return null;

  return (
    <div className={styles.workingHours}>
      {temporary.map((hours, index) => {
        const period = formatWorkingHoursPeriod(hours);
        const lines = formatWorkingHours(hours);
        const title = hours.title?.trim() || 'Временный режим';
        return (
          <p key={index} className={styles.temporaryLine}>
            {title}
            {period ? ` · ${period}` : ''}
            {lines ? `: ${lines}` : ''}
          </p>
        );
      })}
      {usual ? (
        <p className={styles.hoursLine}>
          <ClockIcon className={styles.hoursIcon} aria-hidden />
          <span>
            {temporary.length > 0 ? <span className={styles.usualLabel}>Обычно: </span> : null}
            {usual}
          </span>
        </p>
      ) : null}
    </div>
  );
}

/**
 * Содержимое окошка контактов локации в шапке — те же данные, что на странице «Контакты»:
 * каждый салон с адресом и телефоном, под ним менеджеры с телефонами и почтой. Пока контакты
 * загружаются или не получены — статус и ссылка на страницу.
 */
export function ContactsPopover({ contacts, onClose }: ContactsPopoverProps) {
  const { data, isLoading, isError } = contacts;
  const salons = data?.salons ?? [];

  return (
    <div className={styles.content}>
      {isLoading ? (
        <p className={styles.status} role="status">
          Загрузка контактов…
        </p>
      ) : isError ? (
        <p className={styles.status} role="alert">
          Не удалось загрузить контакты.
        </p>
      ) : salons.length === 0 ? (
        // Как на странице «Контакты», пока салоны не заполнены
        <p className={styles.status}>
          Информация о салонах скоро появится. По вопросам звоните{' '}
          <a href={formatContactPhoneHref(companyInfo.phone)} className={styles.statusLink}>
            {companyInfo.phone}
          </a>{' '}
          или пишите на{' '}
          <a href={`mailto:${companyInfo.email}`} className={styles.statusLink}>
            {companyInfo.email}
          </a>
          .
        </p>
      ) : (
        <ul className={styles.salons}>
          {salons.map((salon) => (
            <li key={salon.id} className={styles.salon}>
              <p className={styles.salonName}>{salon.name}</p>
              <p className={styles.salonAddress}>
                <MapPinIcon className={styles.salonAddressIcon} aria-hidden />
                <span>{salon.address}</span>
              </p>
              {salon.phone ? (
                <a href={formatContactPhoneHref(salon.phone)} className={styles.salonPhone}>
                  {salon.phone}
                </a>
              ) : null}
              <PopoverWorkingHours salon={salon} />
              {salon.managers.length > 0 && (
                <ul className={styles.managers} aria-label="Менеджеры">
                  {salon.managers.map((manager) => (
                    <li key={manager.id} className={styles.manager}>
                      <span className={styles.managerName}>{manager.name}</span>
                      {manager.responsibilities ? (
                        <span className={styles.managerResponsibilities}>
                          {manager.responsibilities}
                        </span>
                      ) : null}
                      {(manager.phone || manager.email) && (
                        <span className={styles.managerContacts}>
                          {manager.phone ? (
                            <a
                              href={formatContactPhoneHref(manager.phone)}
                              className={styles.managerLink}
                            >
                              {manager.phone}
                            </a>
                          ) : null}
                          {manager.email ? (
                            <a href={`mailto:${manager.email}`} className={styles.managerLink}>
                              {manager.email}
                            </a>
                          ) : null}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}

      <Link href="/contacts" className={styles.allContacts} onClick={onClose}>
        Все контакты
      </Link>
    </div>
  );
}
