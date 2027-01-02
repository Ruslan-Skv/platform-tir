import Link from 'next/link';

import { ManagerWorkDayIndicator } from '@/features/contacts/ManagerWorkDayIndicator';
import {
  SalonOpenStatus,
  SalonSchedule,
  getSalonScheduleInfo,
} from '@/features/contacts/SalonSchedule';
import { contactPromptParts } from '@/shared/lib/company/contact-prompt';
import {
  type ContactSalonInfo,
  type PublicContactsData,
  formatContactPhoneHref,
  getContactImageUrl,
  getContactSalonImages,
} from '@/shared/lib/contacts';

import { ContactSalonGallery } from './ContactSalonGallery';
import styles from './ContactsPageView.module.css';

type ContactsPageViewProps = {
  data: PublicContactsData;
  /** Телефон и почта компании из профиля — для пустого состояния, пока салоны не заполнены. */
  companyPhone?: string;
  companyEmail?: string;
};

/** Блок «Режим работы» в карточке салона — график салона и примечание к нему, если есть что показывать. */
function SalonWorkingHours({ salon }: { salon: ContactSalonInfo }) {
  const { scheduleLines, notes } = getSalonScheduleInfo(salon);
  if (scheduleLines.length === 0 && notes.length === 0) return null;

  return (
    <div className={styles.workingHours}>
      <h3 className={styles.workingHoursTitle}>Режим работы</h3>
      <SalonSchedule salon={salon} />
    </div>
  );
}

/** Имя менеджера на сайте: имя сотрудника из аккаунта (без фамилии), иначе — введённое вручную. */
function managerName(manager: ContactSalonInfo['managers'][number]): string {
  return manager.displayName || manager.name;
}

export function ContactsPageView({
  data,
  companyPhone = '',
  companyEmail = '',
}: ContactsPageViewProps) {
  const prompt = contactPromptParts(companyPhone, companyEmail);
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
          Информация о салонах скоро появится.
          {prompt.hasPhone || prompt.hasEmail ? (
            <>
              {' '}
              {prompt.before}
              {prompt.hasPhone ? <a href={prompt.phoneHref}>{companyPhone}</a> : null}
              {prompt.between}
              {prompt.hasEmail ? <a href={`mailto:${companyEmail}`}>{companyEmail}</a> : null}.
            </>
          ) : null}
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
                  {/* Название — с живым статусом после тире: «Салон Гермес — сегодня закрыто, …» */}
                  <h2 className={styles.cardTitle}>
                    {salon.name}
                    <SalonOpenStatus today={salon.today} nextOpenAt={salon.nextOpenAt} />
                  </h2>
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
                                  {/* Кружок у имени — на работе ли менеджер (у кого включён учёт времени) */}
                                  <span className={styles.managerName}>
                                    {managerName(manager)}
                                    <ManagerWorkDayIndicator
                                      managerId={manager.id}
                                      workDay={manager.workDay}
                                    />
                                  </span>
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
