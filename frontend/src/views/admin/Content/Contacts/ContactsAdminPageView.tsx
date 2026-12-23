'use client';

import { useCallback, useEffect, useState } from 'react';

import Link from 'next/link';

import { useAuth } from '@/features/auth';
import {
  createContactHoliday,
  deleteAdminContactSalon,
  deleteContactHoliday,
  getAdminContactsPage,
  getContactHolidays,
  listAdminContactSalons,
  updateAdminContactsPage,
} from '@/shared/api/contacts';
import {
  type ContactHoliday,
  type ContactSalonInfo,
  type ContactsPageInfo,
  formatSalonManagers,
  formatSalonMode,
} from '@/shared/lib/contacts';
import { formatClosedReason, formatDaysRange, formatTodayHours } from '@/shared/lib/working-hours';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';
import { useAdminSaveFeedback } from '@/shared/ui/admin/useAdminSaveFeedback';
import { SettingsSubPageView } from '@/views/admin/Settings/shared/SettingsSubPageView';

import styles from './ContactsAdminPage.module.css';

type HolidayForm = { title: string; dateFrom: string; dateTo: string };

const EMPTY_HOLIDAY_FORM: HolidayForm = { title: '', dateFrom: '', dateTo: '' };

export function ContactsAdminPageView() {
  const { user } = useAuth();
  // Праздники общие для всех салонов — добавлять и удалять их может только суперадмин
  const canManageHolidays = user?.role === 'SUPER_ADMIN';
  const [pageForm, setPageForm] = useState<ContactsPageInfo | null>(null);
  const [salons, setSalons] = useState<ContactSalonInfo[]>([]);
  const [holidays, setHolidays] = useState<ContactHoliday[]>([]);
  const [holidayForm, setHolidayForm] = useState<HolidayForm>(EMPTY_HOLIDAY_FORM);
  const [loading, setLoading] = useState(true);
  const [savingPage, setSavingPage] = useState(false);
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteHolidayTarget, setDeleteHolidayTarget] = useState<ContactHoliday | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { saveNoticeVisible, errorMessage, showSaveSuccess, showSaveError, resetSaveFeedback } =
    useAdminSaveFeedback();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [page, items, holidayItems] = await Promise.all([
        getAdminContactsPage(),
        listAdminContactSalons(),
        getContactHolidays(),
      ]);
      setPageForm(page);
      setSalons(items);
      setHolidays(holidayItems);
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : 'Не удалось загрузить данные');
    } finally {
      setLoading(false);
    }
  }, [showSaveError]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSavePage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pageForm) return;
    setSavingPage(true);
    resetSaveFeedback();
    try {
      await updateAdminContactsPage(pageForm);
      showSaveSuccess();
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSavingPage(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAdminContactSalon(deleteTarget.id);
      setDeleteTarget(null);
      await load();
      showSaveSuccess();
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : 'Ошибка удаления');
    } finally {
      setDeleting(false);
    }
  };

  const handleAddHoliday = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!holidayForm.dateFrom || !holidayForm.dateTo) return;
    if (holidayForm.dateFrom > holidayForm.dateTo) {
      showSaveError('Дата начала праздника позже даты окончания');
      return;
    }
    setSavingHoliday(true);
    resetSaveFeedback();
    try {
      await createContactHoliday({
        title: holidayForm.title.trim() || undefined,
        dateFrom: holidayForm.dateFrom,
        dateTo: holidayForm.dateTo,
      });
      setHolidayForm(EMPTY_HOLIDAY_FORM);
      await load();
      showSaveSuccess();
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : 'Ошибка добавления праздника');
    } finally {
      setSavingHoliday(false);
    }
  };

  const handleDeleteHoliday = async () => {
    if (!deleteHolidayTarget) return;
    setDeleting(true);
    try {
      await deleteContactHoliday(deleteHolidayTarget.id);
      setDeleteHolidayTarget(null);
      await load();
      showSaveSuccess();
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : 'Ошибка удаления праздника');
    } finally {
      setDeleting(false);
    }
  };

  if (loading || !pageForm) {
    return (
      <SettingsSubPageView title="Контакты">
        <p className={styles.loading}>Загрузка...</p>
      </SettingsSubPageView>
    );
  }

  return (
    <SettingsSubPageView
      title="Контакты"
      subtitle="Страница /contacts на сайте. Салоны, адреса, телефоны и менеджеры."
      saveNoticeVisible={saveNoticeVisible}
      headerActions={
        <Link
          data-admin-mutation
          href="/admin/content/contacts/salons/new"
          className={styles.createButton}
        >
          + Добавить салон
        </Link>
      }
    >
      {errorMessage ? <AdminFormMessage type="error">{errorMessage}</AdminFormMessage> : null}

      <p className={styles.previewHint}>
        Публичная страница:{' '}
        <Link href="/contacts" target="_blank" rel="noopener noreferrer">
          /contacts
        </Link>
      </p>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Настройки страницы</h2>
        <form onSubmit={handleSavePage} className={styles.form}>
          <label className={styles.field}>
            <span>Заголовок страницы</span>
            <input
              type="text"
              value={pageForm.pageTitle}
              onChange={(e) => setPageForm({ ...pageForm, pageTitle: e.target.value })}
              required
            />
          </label>
          <label className={styles.field}>
            <span>Вступительный текст</span>
            <textarea
              value={pageForm.introText ?? ''}
              onChange={(e) => setPageForm({ ...pageForm, introText: e.target.value })}
              rows={4}
            />
          </label>
          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              checked={pageForm.isPublished}
              onChange={(e) => setPageForm({ ...pageForm, isPublished: e.target.checked })}
            />
            <span>Показывать страницу на сайте</span>
          </label>
          <button
            data-admin-mutation
            type="submit"
            className={styles.submitButton}
            disabled={savingPage}
          >
            {savingPage ? 'Сохранение...' : 'Сохранить настройки'}
          </button>
        </form>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Салоны</h2>
        {salons.length === 0 ? (
          <p className={styles.empty}>Салонов пока нет.</p>
        ) : (
          <div className={styles.list}>
            {salons.map((salon) => {
              // Действует ли временный режим сегодня — считает бэкенд в часововом поясе компании
              const activeTemporary =
                salon.temporaryWorkingHours?.filter((hours) => hours.active) ?? [];
              const temporaryCount = salon.temporaryWorkingHours?.length ?? 0;
              const todayHours = formatTodayHours(salon.today);
              const closedReason =
                todayHours === 'закрыто' ? formatClosedReason(salon.today) : null;
              return (
                <div key={salon.id} className={styles.card}>
                  <div>
                    <h3 className={styles.cardTitle}>{salon.name}</h3>
                    <p className={styles.cardMeta}>{salon.address}</p>
                    {salon.phone ? <p className={styles.cardMeta}>{salon.phone}</p> : null}
                    <p className={styles.cardMeta}>Режим: {formatSalonMode(salon)}</p>
                    {todayHours ? (
                      <p className={styles.cardMeta}>
                        Сегодня: {todayHours}
                        {closedReason ? ` — ${closedReason}` : ''}
                      </p>
                    ) : null}
                    {temporaryCount > 0 ? (
                      <p className={styles.cardMeta}>Особых периодов: {temporaryCount}</p>
                    ) : null}
                    {salon.images.length > 0 ? (
                      <p className={styles.cardMeta}>Фото: {salon.images.length}</p>
                    ) : null}
                    {salon.managers.length > 0 ? (
                      <p className={styles.cardMeta}>Менеджеры: {formatSalonManagers(salon)}</p>
                    ) : null}
                    {activeTemporary.length > 0 ? (
                      <p className={styles.badgeActive}>
                        Особый период действует:{' '}
                        {activeTemporary
                          .map((hours) => hours.title?.trim() || 'без названия')
                          .join(', ')}
                      </p>
                    ) : null}
                    {!salon.isPublished ? (
                      <span className={styles.badgeMuted}>Скрыт</span>
                    ) : (
                      <span className={styles.badge}>Опубликован</span>
                    )}
                  </div>
                  <div className={styles.cardActions}>
                    <Link
                      href={`/admin/content/contacts/salons/${salon.id}`}
                      className={styles.editLink}
                    >
                      Редактировать
                    </Link>
                    <button
                      data-admin-mutation
                      type="button"
                      className={styles.deleteButton}
                      onClick={() => setDeleteTarget({ id: salon.id, name: salon.name })}
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={styles.section} id="holidays">
        <h2 className={styles.sectionTitle}>Праздничные дни</h2>
        <p className={styles.sectionHint}>
          В праздничные дни салоны закрыты — на сайте это видно заранее. Если салон в праздник
          работает, включите у него «Салон работает в праздничные дни».
        </p>
        {holidays.length === 0 ? (
          <p className={styles.empty}>Праздничные дни не заданы.</p>
        ) : (
          <ul className={styles.holidayList} aria-label="Праздничные дни">
            {holidays.map((holiday) => (
              <li key={holiday.id} className={styles.holidayItem}>
                <div>
                  <p className={styles.holidayTitle}>
                    {holiday.title?.trim() || 'Праздничный день'}
                  </p>
                  <p className={styles.cardMeta}>
                    {formatDaysRange(holiday.dateFrom, holiday.dateTo)} — салоны закрыты
                  </p>
                </div>
                {canManageHolidays ? (
                  <button
                    data-admin-mutation
                    type="button"
                    className={styles.deleteButton}
                    onClick={() => setDeleteHolidayTarget(holiday)}
                  >
                    Удалить
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {canManageHolidays ? (
          <form onSubmit={handleAddHoliday} className={styles.holidayForm}>
            <label className={`${styles.field} ${styles.holidayTitleField}`}>
              <span>Название</span>
              <input
                type="text"
                maxLength={100}
                value={holidayForm.title}
                onChange={(e) => setHolidayForm({ ...holidayForm, title: e.target.value })}
                placeholder="Новый год"
              />
            </label>
            <label className={styles.field}>
              <span>С</span>
              <input
                type="date"
                required
                value={holidayForm.dateFrom}
                max={holidayForm.dateTo || undefined}
                onChange={(e) => setHolidayForm({ ...holidayForm, dateFrom: e.target.value })}
              />
            </label>
            <label className={styles.field}>
              <span>По (включительно)</span>
              <input
                type="date"
                required
                value={holidayForm.dateTo}
                min={holidayForm.dateFrom || undefined}
                onChange={(e) => setHolidayForm({ ...holidayForm, dateTo: e.target.value })}
              />
            </label>
            <button
              data-admin-mutation
              type="submit"
              className={styles.submitButton}
              disabled={savingHoliday}
            >
              {savingHoliday ? 'Добавление...' : '+ Добавить праздник'}
            </button>
          </form>
        ) : (
          <p className={styles.hint}>
            Добавлять и удалять праздничные дни может только суперадминистратор.
          </p>
        )}
      </section>

      {deleteTarget ? (
        <ConfirmModal
          isOpen
          title="Удалить салон?"
          message={`«${deleteTarget.name}» будет удалён вместе с менеджерами.`}
          onConfirm={handleDelete}
          onClose={() => setDeleteTarget(null)}
          confirmText={deleting ? 'Удаление...' : 'Удалить'}
          variant="danger"
        />
      ) : null}

      {deleteHolidayTarget ? (
        <ConfirmModal
          isOpen
          title="Удалить праздничный день?"
          message={`«${deleteHolidayTarget.title?.trim() || 'Праздничный день'}» (${formatDaysRange(
            deleteHolidayTarget.dateFrom,
            deleteHolidayTarget.dateTo
          )}) перестанет быть выходным — салоны в этот день будут работать по обычному графику.`}
          onConfirm={handleDeleteHoliday}
          onClose={() => setDeleteHolidayTarget(null)}
          confirmText={deleting ? 'Удаление...' : 'Удалить'}
          variant="danger"
        />
      ) : null}
    </SettingsSubPageView>
  );
}
