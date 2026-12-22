import Link from 'next/link';

import {
  type ContactSalonInfo,
  type PublicContactsData,
  formatContactPhoneHref,
  getContactImageUrl,
  getContactSalonImages,
} from '@/shared/lib/contacts';
import { formatWorkingHoursPeriod, getWorkingHoursLines } from '@/shared/lib/working-hours';

import { ContactSalonGallery } from './ContactSalonGallery';
import styles from './ContactsPageView.module.css';

type ContactsPageViewProps = {
  data: PublicContactsData;
};

/**
 * Режим работы салона. Пока действует временный режим (отпуск, праздники), он показан
 * первым — с поводом и периодом, — а стандартный режим салона подписан под ним:
 * видны оба.
 */
function SalonWorkingHours({ salon }: { salon: ContactSalonInfo }) {
  const standard = getWorkingHoursLines(salon.workingHours);
  const temporary = salon.temporaryWorkingHours ?? [];
  if (standard.length === 0 && temporary.length === 0) return null;

  return (
    <div className={styles.workingHours}>
      <h3 className={styles.workingHoursTitle}>Режим работы</h3>
      {temporary.map((hours, index) => {
        const period = formatWorkingHoursPeriod(hours);
        const title = hours.title?.trim() || 'Временный режим';
        return (
          <div key={index} className={styles.temporaryHours}>
            <p className={styles.temporaryTitle}>
              {title}
              {period ? ` · ${period}` : ''}
            </p>
            <ul className={styles.hoursList}>
              {getWorkingHoursLines(hours).map((line, lineIndex) => (
                <li key={lineIndex}>{line}</li>
              ))}
            </ul>
          </div>
        );
      })}
      {temporary.length > 0 ? (
        <p className={styles.standardLabel}>Стандартный режим работы</p>
      ) : null}
      <ul className={styles.hoursList}>
        {standard.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export function ContactsPageView({ data }: ContactsPageViewProps) {
  const pageTitle = data.page?.pageTitle ?? 'Контакты';
  const intro = data.page?.introText;

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumbs} aria-label="Хлебные крошки">
        <ol className={styles.breadcrumbsList}>
          <li>
            <Link href="/">Главная</Link>
            <span className={styles.separator}>/</span>
          </li>
          <li>
            <span className={styles.current}>{pageTitle}</span>
          </li>
        </ol>
      </nav>

      <header className={styles.header}>
        <h1 className={styles.title}>{pageTitle}</h1>
        {intro ? <p className={styles.intro}>{intro}</p> : null}
      </header>

      {data.salons.length === 0 ? (
        <p className={styles.empty}>
          Информация о салонах скоро появится. По вопросам звоните{' '}
          <a href="tel:+78152601270">8 (8152) 60-12-70</a> или пишите на{' '}
          <a href="mailto:skvirya@mail.ru">skvirya@mail.ru</a>.
        </p>
      ) : (
        <div className={styles.list}>
          {data.salons.map((salon) => {
            const images = getContactSalonImages(salon);
            return (
              <article key={salon.id} className={styles.card}>
                {images.length > 0 ? (
                  <ContactSalonGallery images={images} alt={salon.name} />
                ) : null}
                <div className={styles.cardContent}>
                  <h2 className={styles.cardTitle}>{salon.name}</h2>
                  <p className={styles.address}>{salon.address}</p>
                  {salon.phone ? (
                    <p className={styles.phone}>
                      <a href={formatContactPhoneHref(salon.phone)}>{salon.phone}</a>
                    </p>
                  ) : null}
                  <SalonWorkingHours salon={salon} />
                  {salon.managers.length > 0 ? (
                    <div className={styles.managers}>
                      <h3 className={styles.managersTitle}>Менеджеры</h3>
                      <ul className={styles.managersList}>
                        {salon.managers.map((manager) => {
                          const photo = getContactImageUrl(manager.photoUrl);
                          return (
                            <li key={manager.id} className={styles.managerItem}>
                              <div className={styles.managerHeader}>
                                {photo ? (
                                  <img src={photo} alt="" className={styles.managerPhoto} />
                                ) : null}
                                <div>
                                  <span className={styles.managerName}>{manager.name}</span>
                                  {manager.responsibilities ? (
                                    <p className={styles.managerResponsibilities}>
                                      {manager.responsibilities}
                                    </p>
                                  ) : null}
                                </div>
                              </div>
                              {manager.phone || manager.email ? (
                                <div className={styles.managerContacts}>
                                  {manager.phone ? (
                                    <a href={formatContactPhoneHref(manager.phone)}>
                                      {manager.phone}
                                    </a>
                                  ) : null}
                                  {manager.email ? (
                                    <a href={`mailto:${manager.email}`}>{manager.email}</a>
                                  ) : null}
                                </div>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
