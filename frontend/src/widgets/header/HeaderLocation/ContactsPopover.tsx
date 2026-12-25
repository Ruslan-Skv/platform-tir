'use client';

import { MapPinIcon } from '@heroicons/react/24/outline';

import React from 'react';

import Link from 'next/link';

import type { UseQueryResult } from '@tanstack/react-query';

import { ManagerWorkDayIndicator } from '@/features/contacts/ManagerWorkDayIndicator';
import { SalonOpenStatus, SalonSchedule } from '@/features/contacts/SalonSchedule';
import { companyInfo } from '@/shared/constants/footer';
import {
  type ContactSalonInfo,
  type PublicContactsData,
  formatContactPhoneHref,
} from '@/shared/lib/contacts';

import styles from './ContactsPopover.module.css';

export interface ContactsPopoverProps {
  /** Публичный блок «Контакты»: салоны с адресами, телефонами и менеджерами. */
  contacts: UseQueryResult<PublicContactsData>;
  /** Закрыть окошко — по клику на ссылку «Все контакты». */
  onClose: () => void;
}

/** Имя менеджера на сайте: имя сотрудника из аккаунта (без фамилии), иначе — введённое вручную. */
function managerName(manager: ContactSalonInfo['managers'][number]): string {
  return manager.displayName || manager.name;
}

/**
 * Содержимое окошка контактов локации в шапке — о каждом салоне только самое нужное:
 * название с живым статусом («Салон Гермес — сегодня закрыто, откроется завтра в 10:15»),
 * адрес, телефон, менеджеры одной строкой («Менеджер: Юлия — чем поможет»; у кого включён
 * учёт времени — кружок «на работе» у имени), график, по которому салон реально работает,
 * и примечание о предстоящих изменениях в нём.
 * Пока контакты загружаются или не получены — статус и ссылка на страницу.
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
              <p className={styles.salonName}>
                {salon.name}
                <SalonOpenStatus today={salon.today} nextOpenAt={salon.nextOpenAt} compact />
              </p>
              <p className={styles.salonAddress}>
                <MapPinIcon className={styles.salonAddressIcon} aria-hidden />
                <span>{salon.address}</span>
              </p>
              {salon.phone ? (
                <a href={formatContactPhoneHref(salon.phone)} className={styles.salonPhone}>
                  {salon.phone}
                </a>
              ) : null}
              {salon.managers.length > 0 && (
                <ul className={styles.managers} aria-label="Менеджеры">
                  {salon.managers.map((manager) => (
                    <li key={manager.id} className={styles.manager}>
                      <span className={styles.managerLabel}>Менеджер:</span>{' '}
                      <span className={styles.managerName}>
                        {managerName(manager)}
                        <ManagerWorkDayIndicator managerId={manager.id} workDay={manager.workDay} />
                      </span>
                      {manager.responsibilities ? (
                        <span className={styles.managerResponsibilities}>
                          {'\u00A0— '}
                          {manager.responsibilities}
                        </span>
                      ) : null}
                      {manager.phone || manager.email ? (
                        <span className={styles.managerContacts}>
                          {' · '}
                          {manager.phone ? (
                            <a
                              href={formatContactPhoneHref(manager.phone)}
                              className={styles.managerLink}
                            >
                              {manager.phone}
                            </a>
                          ) : null}
                          {manager.phone && manager.email ? ' · ' : null}
                          {manager.email ? (
                            <a href={`mailto:${manager.email}`} className={styles.managerLink}>
                              {manager.email}
                            </a>
                          ) : null}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              <SalonSchedule salon={salon} compact />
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
