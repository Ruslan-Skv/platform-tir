'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import {
  type TemporaryWorkingHoursFormRow,
  type WorkingHoursForm,
  toTemporaryWorkingHoursInput,
  toWorkingHoursInput,
  validateTemporaryWorkingHours,
} from '@/features/contacts/salon-working-hours';
import {
  createAdminContactSalon,
  getAdminContactSalon,
  updateAdminContactSalon,
  uploadContactPhoto,
} from '@/shared/api/contacts';
import { type FooterWorkingHours, getFooterWorkingHours } from '@/shared/api/home';
import { companyInfo } from '@/shared/constants/footer';
import type { ContactSalonInput, ContactSalonManagerInput } from '@/shared/lib/contacts';
import { getContactImageUrl, getContactImageUrls } from '@/shared/lib/contacts';
import { getMoscowTodayIso, getPeriodStatus } from '@/shared/lib/effective-periods';
import { type TemporaryWorkingHours } from '@/shared/lib/working-hours';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';
import { useAdminSaveFeedback } from '@/shared/ui/admin/useAdminSaveFeedback';
import { SettingsSubPageView } from '@/views/admin/Settings/shared/SettingsSubPageView';

import styles from './ContactsAdminPage.module.css';

/** Сколько фото салона можно добавить: ряд миниатюр в форме и галерея на странице рассчитаны на него. */
const MAX_SALON_PHOTOS = 12;
const ACCEPTED_PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/gif';

type ManagerFormRow = ContactSalonManagerInput & { key: string };

type FormState = {
  name: string;
  address: string;
  phone: string;
  images: string[];
  sortOrder: number;
  isPublished: boolean;
  managers: ManagerFormRow[];
  /** Стандартный режим: пустая строка — на сайте берётся общий режим из подвала */
  workingHours: WorkingHoursForm;
  temporaryWorkingHours: TemporaryWorkingHoursFormRow[];
};

const EMPTY_FORM: FormState = {
  name: '',
  address: '',
  phone: '',
  images: [],
  sortOrder: 0,
  isPublished: true,
  managers: [],
  workingHours: { weekdays: '', saturday: '', sunday: '' },
  temporaryWorkingHours: [],
};

function createManagerRow(partial?: Partial<ContactSalonManagerInput>): ManagerFormRow {
  return {
    key: `mgr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: partial?.name ?? '',
    phone: partial?.phone ?? '',
    email: partial?.email ?? '',
    responsibilities: partial?.responsibilities ?? '',
    photoUrl: partial?.photoUrl ?? '',
    sortOrder: partial?.sortOrder ?? 0,
  };
}

function createTemporaryRow(partial?: TemporaryWorkingHours | null): TemporaryWorkingHoursFormRow {
  return {
    key: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: partial?.title ?? '',
    dateFrom: partial?.dateFrom ?? '',
    dateTo: partial?.dateTo ?? '',
    weekdays: partial?.weekdays ?? '',
    saturday: partial?.saturday ?? '',
    sunday: partial?.sunday ?? '',
  };
}

/** Три строки режима — пн-пт, суббота, воскресенье; в placeholder — что покажется вместо пустой. */
function WorkingHoursFields({
  lines,
  placeholders,
  onChange,
}: {
  lines: WorkingHoursForm;
  placeholders: { weekdays: string; saturday: string; sunday: string };
  onChange: (lines: WorkingHoursForm) => void;
}) {
  const fields: Array<{ key: keyof WorkingHoursForm; label: string }> = [
    { key: 'weekdays', label: 'Пн–Пт' },
    { key: 'saturday', label: 'Суббота' },
    { key: 'sunday', label: 'Воскресенье' },
  ];

  return (
    <div className={styles.workingHoursGrid}>
      {fields.map(({ key, label }) => (
        <label key={key} className={styles.field}>
          <span>{label}</span>
          <input
            type="text"
            maxLength={100}
            value={lines[key]}
            placeholder={placeholders[key]}
            onChange={(e) => onChange({ ...lines, [key]: e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}

type ContactSalonEditPageViewProps = {
  salonId?: string;
};

/** Фото менеджера в карточке: круглое превью и загрузка / замена / удаление. */
function ManagerPhotoField({
  photoUrl,
  uploading,
  onSelect,
  onRemove,
}: {
  photoUrl: string | null | undefined;
  uploading: boolean;
  onSelect: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const src = getContactImageUrl(photoUrl);

  return (
    <div className={styles.managerPhotoField}>
      {src ? (
        <img src={src} alt="" className={styles.managerPhoto} />
      ) : (
        <span className={styles.managerPhotoPlaceholder} aria-hidden>
          Нет фото
        </span>
      )}
      <div className={styles.managerPhotoActions}>
        <span className={styles.managerPhotoLabel}>Фото менеджера</span>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_PHOTO_TYPES}
          onChange={onSelect}
          hidden
        />
        <button
          data-admin-mutation
          type="button"
          className={styles.uploadButton}
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? 'Загрузка...' : src ? 'Заменить фото' : 'Загрузить фото'}
        </button>
        {src ? (
          <button
            data-admin-mutation
            type="button"
            className={styles.removeManagerButton}
            onClick={onRemove}
          >
            Удалить
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ContactSalonEditPageView({ salonId }: ContactSalonEditPageViewProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isNew = !salonId;
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  /** Общий режим из подвала — подсказка в полях: какая строка покажется на сайте вместо пустой */
  const [generalWorkingHours, setGeneralWorkingHours] = useState<FooterWorkingHours | null>(null);
  const { saveNoticeVisible, errorMessage, showSaveSuccess, showSaveError, resetSaveFeedback } =
    useAdminSaveFeedback();

  useEffect(() => {
    let cancelled = false;
    getFooterWorkingHours()
      .then((hours) => {
        if (!cancelled) setGeneralWorkingHours(hours);
      })
      // Подсказка не критична: не загрузился общий режим — поля с примерами из констант
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    if (!salonId) return;
    const data = await getAdminContactSalon(salonId);
    setForm({
      name: data.name,
      address: data.address,
      phone: data.phone ?? '',
      images: getContactImageUrls(data.images),
      sortOrder: data.sortOrder,
      isPublished: data.isPublished,
      workingHours: {
        weekdays: data.workingHours?.weekdays ?? '',
        saturday: data.workingHours?.saturday ?? '',
        sunday: data.workingHours?.sunday ?? '',
      },
      temporaryWorkingHours: (data.temporaryWorkingHours ?? []).map((hours) =>
        createTemporaryRow(hours)
      ),
      managers: data.managers.map((m) =>
        createManagerRow({
          name: m.name,
          phone: m.phone ?? '',
          email: m.email ?? '',
          responsibilities: m.responsibilities ?? '',
          photoUrl: m.photoUrl ?? '',
          sortOrder: m.sortOrder,
        })
      ),
    });
  }, [salonId]);

  useEffect(() => {
    if (isNew) return;
    setLoading(true);
    load()
      .catch(() => showSaveError('Не удалось загрузить салон'))
      .finally(() => setLoading(false));
  }, [isNew, load, showSaveError]);

  const updateField = <K extends keyof Omit<FormState, 'managers' | 'temporaryWorkingHours'>>(
    key: K,
    value: FormState[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateManager = (key: string, patch: Partial<ContactSalonManagerInput>) => {
    setForm((prev) => ({
      ...prev,
      managers: prev.managers.map((m) => (m.key === key ? { ...m, ...patch } : m)),
    }));
  };

  const addManager = () => {
    setForm((prev) => ({
      ...prev,
      managers: [...prev.managers, createManagerRow({ sortOrder: prev.managers.length })],
    }));
  };

  const removeManager = (key: string) => {
    setForm((prev) => ({
      ...prev,
      managers: prev.managers.filter((m) => m.key !== key),
    }));
  };

  const updateTemporary = (key: string, patch: Partial<TemporaryWorkingHoursFormRow>) => {
    setForm((prev) => ({
      ...prev,
      temporaryWorkingHours: prev.temporaryWorkingHours.map((row) =>
        row.key === key ? { ...row, ...patch } : row
      ),
    }));
  };

  const addTemporary = () => {
    setForm((prev) => ({
      ...prev,
      temporaryWorkingHours: [...prev.temporaryWorkingHours, createTemporaryRow()],
    }));
  };

  const removeTemporary = (key: string) => {
    setForm((prev) => ({
      ...prev,
      temporaryWorkingHours: prev.temporaryWorkingHours.filter((row) => row.key !== key),
    }));
  };

  /** Фото загружаются по одному и в выбранном порядке: каждое добавляется в конец списка. */
  const uploadPhotos = async (files: File[], onUploaded: (url: string) => void) => {
    setUploading(true);
    resetSaveFeedback();
    const failed: string[] = [];
    for (const file of files) {
      try {
        const { imageUrl } = await uploadContactPhoto(file);
        onUploaded(imageUrl);
      } catch {
        failed.push(file.name);
      }
    }
    setUploading(false);
    if (failed.length > 0) {
      showSaveError(`Не удалось загрузить: ${failed.join(', ')}`);
    } else {
      showSaveSuccess();
    }
  };

  const handleSalonPhotosSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    // Сброс, чтобы то же фото можно было выбрать снова после удаления
    event.target.value = '';
    if (files.length === 0) return;
    const room = MAX_SALON_PHOTOS - form.images.length;
    if (room <= 0) return;
    if (files.length > room) {
      showSaveError(`Можно добавить не больше ${MAX_SALON_PHOTOS} фото. Добавлены первые ${room}.`);
    }
    await uploadPhotos(files.slice(0, room), (url) =>
      setForm((prev) => ({ ...prev, images: [...prev.images, url] }))
    );
  };

  const moveSalonPhoto = (index: number, step: -1 | 1) => {
    setForm((prev) => {
      const target = index + step;
      if (target < 0 || target >= prev.images.length) return prev;
      const images = prev.images.slice();
      [images[index], images[target]] = [images[target], images[index]];
      return { ...prev, images };
    });
  };

  const removeSalonPhoto = (index: number) => {
    setForm((prev) => ({ ...prev, images: prev.images.filter((_, i) => i !== index) }));
  };

  const handleManagerPhotoSelect = async (
    key: string,
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await uploadPhotos([file], (url) => updateManager(key, { photoUrl: url }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    resetSaveFeedback();
    try {
      const periodError = validateTemporaryWorkingHours(form.temporaryWorkingHours);
      if (periodError) {
        showSaveError(periodError);
        return;
      }

      const managers = form.managers
        .filter((m) => m.name.trim())
        .map((m, index) => ({
          name: m.name.trim(),
          phone: m.phone?.trim() || null,
          email: m.email?.trim() || null,
          responsibilities: m.responsibilities?.trim() || null,
          photoUrl: m.photoUrl?.trim() || null,
          sortOrder: m.sortOrder ?? index,
        }));

      const payload: ContactSalonInput = {
        name: form.name.trim(),
        address: form.address.trim(),
        phone: form.phone.trim() || null,
        images: form.images,
        sortOrder: form.sortOrder,
        isPublished: form.isPublished,
        managers,
        workingHours: toWorkingHoursInput(form.workingHours),
        temporaryWorkingHours: toTemporaryWorkingHoursInput(form.temporaryWorkingHours),
      };

      if (isNew) {
        const created = await createAdminContactSalon(payload);
        showSaveSuccess();
        router.replace(`/admin/content/contacts/salons/${created.id}`);
        return;
      }

      await updateAdminContactSalon(salonId!, payload);
      showSaveSuccess();
      await load();
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  const photosFull = form.images.length >= MAX_SALON_PHOTOS;

  // Пустая строка на сайте заменяется: у стандартного режима — общим режимом из подвала
  // (пока тот не загрузился или не загрузился вовсе — как в подвале по умолчанию), у временного
  // периода — строкой стандартного режима салона
  const general = generalWorkingHours ?? companyInfo.workingHours;
  const generalLines = [general.weekdays, general.saturday, general.sunday].join(', ');
  const standardLines: WorkingHoursForm = {
    weekdays: form.workingHours.weekdays.trim() || general.weekdays,
    saturday: form.workingHours.saturday.trim() || general.saturday,
    sunday: form.workingHours.sunday.trim() || general.sunday,
  };
  const today = getMoscowTodayIso();

  if (loading) {
    return (
      <SettingsSubPageView title={isNew ? 'Новый салон' : 'Редактирование салона'}>
        <p className={styles.loading}>Загрузка...</p>
      </SettingsSubPageView>
    );
  }

  return (
    <SettingsSubPageView
      title={isNew ? 'Новый салон' : 'Редактирование салона'}
      saveNoticeVisible={saveNoticeVisible}
      headerActions={
        <button
          data-admin-mutation
          type="submit"
          form="contact-salon-form"
          disabled={saving}
          className={styles.submitButton}
        >
          {saving ? 'Сохранение...' : 'Сохранить'}
        </button>
      }
    >
      {errorMessage ? <AdminFormMessage type="error">{errorMessage}</AdminFormMessage> : null}

      <p className={styles.previewHint}>
        <Link href="/admin/content/contacts">← К списку салонов</Link>
      </p>

      <form id="contact-salon-form" onSubmit={handleSubmit} className={styles.form}>
        <label className={styles.field}>
          <span>Название салона *</span>
          <input
            type="text"
            value={form.name}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder="Салон на Ленина"
            required
          />
        </label>

        <label className={styles.field}>
          <span>Адрес *</span>
          <textarea
            value={form.address}
            onChange={(e) => updateField('address', e.target.value)}
            rows={3}
            placeholder="г. Мурманск, ул. …"
            required
          />
        </label>

        <label className={styles.field}>
          <span>Телефон салона</span>
          <input
            type="text"
            value={form.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            placeholder="8 (8152) 60-12-70"
          />
        </label>

        <div className={styles.imageField}>
          <span className={styles.field}>Фото салона</span>
          <p className={styles.hint}>
            Можно добавить до {MAX_SALON_PHOTOS} фото. Первое — основное на странице контактов,
            остальные переключаются миниатюрами.
          </p>
          {form.images.length > 0 ? (
            <ul className={styles.gallery} aria-label="Фото салона">
              {form.images.map((image, index) => (
                <li key={image} className={styles.galleryItem}>
                  <img
                    src={image}
                    alt={`Фото салона ${index + 1}`}
                    className={styles.galleryThumb}
                  />
                  <div className={styles.galleryActions}>
                    <button
                      data-admin-mutation
                      type="button"
                      className={styles.galleryButton}
                      aria-label={`Передвинуть фото ${index + 1} влево`}
                      disabled={index === 0}
                      onClick={() => moveSalonPhoto(index, -1)}
                    >
                      ←
                    </button>
                    <button
                      data-admin-mutation
                      type="button"
                      className={styles.galleryButton}
                      aria-label={`Передвинуть фото ${index + 1} вправо`}
                      disabled={index === form.images.length - 1}
                      onClick={() => moveSalonPhoto(index, 1)}
                    >
                      →
                    </button>
                    <button
                      data-admin-mutation
                      type="button"
                      className={styles.removeManagerButton}
                      onClick={() => removeSalonPhoto(index)}
                    >
                      Удалить
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_PHOTO_TYPES}
            multiple
            onChange={handleSalonPhotosSelect}
            hidden
          />
          <button
            data-admin-mutation
            type="button"
            className={styles.uploadButton}
            disabled={uploading || photosFull}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading
              ? 'Загрузка...'
              : form.images.length > 0
                ? 'Добавить фото'
                : 'Загрузить фото'}
          </button>
        </div>

        <section className={styles.workingHoursSection}>
          <h3>Режим работы салона</h3>
          <p className={styles.hint}>
            Общий режим в подвале сайта: {generalLines}. Оставьте строку пустой — на сайте покажется
            общая.
          </p>
          <WorkingHoursFields
            lines={form.workingHours}
            placeholders={general}
            onChange={(lines) => updateField('workingHours', lines)}
          />
        </section>

        <section className={styles.workingHoursSection}>
          <div className={styles.workingHoursHeader}>
            <h3>Временный режим работы</h3>
            <button
              data-admin-mutation
              type="button"
              className={styles.addPeriodButton}
              onClick={addTemporary}
            >
              + Добавить период
            </button>
          </div>
          <p className={styles.hint}>
            На время отпуска или праздников. Пока период действует, на сайте показываются и
            временный, и стандартный режим салона. Пустая строка периода — как в стандартном режиме.
          </p>
          {form.temporaryWorkingHours.length === 0 ? (
            <p className={styles.empty}>Временных режимов нет.</p>
          ) : (
            form.temporaryWorkingHours.map((row, index) => {
              // Статус — по датам в форме, а не сохранённым: видно, начнёт ли период
              // действовать до сохранения
              const status = getPeriodStatus(row, today);
              return (
                <div key={row.key} className={styles.periodCard}>
                  <div className={styles.periodCardHeader}>
                    <p className={styles.periodCardTitle}>
                      {`Временный режим ${index + 1}`}
                      {status === 'current' ? (
                        <span className={`${styles.badge} ${styles.periodStatus}`}>
                          Действует сейчас
                        </span>
                      ) : null}
                      {status === 'past' ? (
                        <span className={`${styles.badgeMuted} ${styles.periodStatus}`}>
                          Период закончился
                        </span>
                      ) : null}
                    </p>
                    <button
                      data-admin-mutation
                      type="button"
                      className={styles.removeManagerButton}
                      onClick={() => removeTemporary(row.key)}
                    >
                      Удалить
                    </button>
                  </div>
                  <div className={styles.workingHoursGrid}>
                    <label className={styles.field}>
                      <span>Повод</span>
                      <input
                        type="text"
                        maxLength={100}
                        value={row.title}
                        onChange={(e) => updateTemporary(row.key, { title: e.target.value })}
                        placeholder="Отпуск, праздники"
                      />
                    </label>
                    <label className={styles.field}>
                      <span>Действует с</span>
                      <input
                        type="date"
                        value={row.dateFrom}
                        max={row.dateTo || undefined}
                        onChange={(e) => updateTemporary(row.key, { dateFrom: e.target.value })}
                      />
                    </label>
                    <label className={styles.field}>
                      <span>По (включительно)</span>
                      <input
                        type="date"
                        value={row.dateTo}
                        min={row.dateFrom || undefined}
                        onChange={(e) => updateTemporary(row.key, { dateTo: e.target.value })}
                      />
                    </label>
                  </div>
                  <WorkingHoursFields
                    lines={row}
                    placeholders={standardLines}
                    onChange={(lines) =>
                      updateTemporary(row.key, {
                        weekdays: lines.weekdays,
                        saturday: lines.saturday,
                        sunday: lines.sunday,
                      })
                    }
                  />
                </div>
              );
            })
          )}
        </section>

        <section className={styles.managersSection}>
          <div className={styles.managersHeader}>
            <h3>Менеджеры</h3>
            <button
              data-admin-mutation
              type="button"
              className={styles.addManagerButton}
              onClick={addManager}
            >
              + Добавить менеджера
            </button>
          </div>
          {form.managers.length === 0 ? (
            <p className={styles.empty}>Менеджеры не добавлены.</p>
          ) : (
            form.managers.map((manager, index) => {
              return (
                <div key={manager.key} className={styles.managerCard}>
                  <div className={styles.managerCardHeader}>
                    <p className={styles.managerCardTitle}>Менеджер {index + 1}</p>
                    <button
                      data-admin-mutation
                      type="button"
                      className={styles.removeManagerButton}
                      onClick={() => removeManager(manager.key)}
                    >
                      Удалить
                    </button>
                  </div>
                  <ManagerPhotoField
                    photoUrl={manager.photoUrl}
                    uploading={uploading}
                    onSelect={(event) => handleManagerPhotoSelect(manager.key, event)}
                    onRemove={() => updateManager(manager.key, { photoUrl: '' })}
                  />
                  <label className={styles.field}>
                    <span>Имя *</span>
                    <input
                      type="text"
                      value={manager.name}
                      onChange={(e) => updateManager(manager.key, { name: e.target.value })}
                      placeholder="Иванова Мария"
                      required
                    />
                  </label>
                  <label className={styles.field}>
                    <span>Чем занимается</span>
                    <textarea
                      value={manager.responsibilities ?? ''}
                      onChange={(e) =>
                        updateManager(manager.key, { responsibilities: e.target.value })
                      }
                      rows={2}
                      maxLength={1000}
                      placeholder="Например: жалюзи и карнизы — консультация, замер, договор и монтаж"
                    />
                  </label>
                  <label className={styles.field}>
                    <span>Телефон</span>
                    <input
                      type="text"
                      value={manager.phone ?? ''}
                      onChange={(e) => updateManager(manager.key, { phone: e.target.value })}
                      placeholder="8 (9xx) xxx-xx-xx"
                    />
                  </label>
                  <label className={styles.field}>
                    <span>Email</span>
                    <input
                      type="email"
                      value={manager.email ?? ''}
                      onChange={(e) => updateManager(manager.key, { email: e.target.value })}
                      placeholder="manager@example.ru"
                    />
                  </label>
                </div>
              );
            })
          )}
        </section>

        <label className={styles.field}>
          <span>Порядок сортировки</span>
          <input
            type="number"
            min={0}
            value={form.sortOrder}
            onChange={(e) => updateField('sortOrder', Number(e.target.value) || 0)}
          />
        </label>

        <label className={styles.checkboxField}>
          <input
            type="checkbox"
            checked={form.isPublished}
            onChange={(e) => updateField('isPublished', e.target.checked)}
          />
          <span>Показывать на сайте</span>
        </label>
      </form>
    </SettingsSubPageView>
  );
}
