'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { SalonSchedule, type SalonScheduleSalon } from '@/features/contacts/SalonSchedule';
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
  getContactEmployeeOptions,
  getContactOfficeOptions,
  updateAdminContactSalon,
  uploadContactPhoto,
} from '@/shared/api/contacts';
import { type FooterWorkingHours, getFooterWorkingHours } from '@/shared/api/home';
import { EMPTY_WORKING_HOURS } from '@/shared/constants/footer';
import type {
  ContactEmployeeOption,
  ContactOfficeOption,
  ContactSalonInfo,
  ContactSalonInput,
  ContactSalonManagerInput,
} from '@/shared/lib/contacts';
import { getContactImageUrl, getContactImageUrls } from '@/shared/lib/contacts';
import { getMoscowTodayIso, getPeriodStatus } from '@/shared/lib/effective-periods';
import {
  type SalonWorkingHoursMode,
  type TemporaryWorkingHours,
  type WorkingHours,
  getWorkingHoursLines,
  shownTemporaryWorkingHours,
} from '@/shared/lib/working-hours';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';
import { useAdminSaveFeedback } from '@/shared/ui/admin/useAdminSaveFeedback';
import { SettingsSubPageView } from '@/views/admin/Settings/shared/SettingsSubPageView';

import styles from './ContactsAdminPage.module.css';

/** Сколько фото салона можно добавить: ряд миниатюр в форме и галерея на странице рассчитаны на него. */
const MAX_SALON_PHOTOS = 12;
const ACCEPTED_PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/gif';

type ManagerFormRow = Omit<ContactSalonManagerInput, 'name' | 'userId'> & {
  key: string;
  /** Имя на сайте — запасное, если менеджер не привязан к сотруднику или у того не заполнено имя */
  name: string;
  /** Аккаунт сотрудника; '' — не привязан */
  userId: string;
};

type FormState = {
  name: string;
  address: string;
  phone: string;
  images: string[];
  sortOrder: number;
  isPublished: boolean;
  managers: ManagerFormRow[];
  /** Откуда берётся режим: по графику офиса и менеджеров («Рабочие дни») или вручную */
  workingHoursMode: SalonWorkingHoursMode;
  /** Офис «Рабочих дней», по графику которого работает салон; '' — не выбран */
  officeId: string;
  workOnHolidays: boolean;
  /** Ручной режим: пустая строка — на сайте берётся общий режим из подвала */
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
  // Новый салон — по графику офиса и менеджеров: это основной способ
  workingHoursMode: 'OFFICE',
  officeId: '',
  workOnHolidays: false,
  workingHours: { weekdays: '', saturday: '', sunday: '' },
  temporaryWorkingHours: [],
};

/** В особом периоде по графику пустая строка закрывает салон в этот день — в отличие от ручного режима. */
const CLOSED_PLACEHOLDERS = { weekdays: 'закрыто', saturday: 'закрыто', sunday: 'закрыто' };

function createManagerRow(partial?: Partial<ContactSalonManagerInput>): ManagerFormRow {
  return {
    key: `mgr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: partial?.name ?? '',
    userId: partial?.userId ?? '',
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

/** Сотрудник в списке привязки: имя и фамилия, как в админке, и офис «Рабочих дней». */
function employeeLabel(employee: ContactEmployeeOption): string {
  return employee.officeName ? `${employee.name} — ${employee.officeName}` : employee.name;
}

/** Проверка менеджеров перед сохранением: у каждого должно быть имя на сайте. */
function validateManagers(
  rows: ManagerFormRow[],
  employees: ContactEmployeeOption[]
): string | null {
  for (const [index, row] of rows.entries()) {
    const employee = employees.find((item) => item.id === row.userId);
    if (!row.userId && !row.name.trim()) {
      return `У менеджера ${index + 1} не заполнено имя. Привяжите сотрудника или укажите имя вручную.`;
    }
    if (employee && !employee.firstName && !row.name.trim()) {
      return `У сотрудника «${employee.name || 'без имени'}» (менеджер ${
        index + 1
      }) не заполнено имя — укажите имя менеджера вручную.`;
    }
  }
  return null;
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
  const [offices, setOffices] = useState<ContactOfficeOption[]>([]);
  const [employees, setEmployees] = useState<ContactEmployeeOption[]>([]);
  /** Салон как сохранён — предпросмотр режима работы на сайте */
  const [saved, setSaved] = useState<ContactSalonInfo | null>(null);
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

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getContactOfficeOptions().catch(() => null),
      getContactEmployeeOptions().catch(() => null),
    ]).then(([officeItems, employeeItems]) => {
      if (cancelled) return;
      if (officeItems) setOffices(officeItems);
      if (employeeItems) setEmployees(employeeItems);
      if (!officeItems || !employeeItems) {
        showSaveError('Не удалось загрузить офисы и сотрудников — привязка недоступна');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [showSaveError]);

  const load = useCallback(async () => {
    if (!salonId) return;
    const data = await getAdminContactSalon(salonId);
    setSaved(data);
    setForm({
      name: data.name,
      address: data.address,
      phone: data.phone ?? '',
      images: getContactImageUrls(data.images),
      sortOrder: data.sortOrder,
      isPublished: data.isPublished,
      workingHoursMode: data.workingHoursMode ?? 'MANUAL',
      officeId: data.office?.id ?? '',
      workOnHolidays: data.workOnHolidays ?? false,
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
          userId: m.employee?.id ?? null,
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

  const updateManager = (key: string, patch: Partial<ManagerFormRow>) => {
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
      const managerError = validateManagers(form.managers, employeeOptions);
      if (managerError) {
        showSaveError(managerError);
        return;
      }

      const managers = form.managers
        // Строка без имени и без привязки — пустая, не сохраняем
        .filter((m) => m.userId || m.name.trim())
        .map((m, index) => ({
          name: m.name.trim() || null,
          userId: m.userId || null,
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
        workingHoursMode: form.workingHoursMode,
        officeId: form.officeId || null,
        workOnHolidays: form.workOnHolidays,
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
  const general = generalWorkingHours ?? EMPTY_WORKING_HOURS;
  const generalLines = [general.weekdays, general.saturday, general.sunday].join(', ');
  const standardLines: WorkingHoursForm = {
    weekdays: form.workingHours.weekdays.trim() || general.weekdays,
    saturday: form.workingHours.saturday.trim() || general.saturday,
    sunday: form.workingHours.sunday.trim() || general.sunday,
  };
  const today = getMoscowTodayIso();
  const isOfficeMode = form.workingHoursMode === 'OFFICE';

  // Уже привязанные офис и сотрудники, которых нет в списках для выбора (офис отключён,
  // сотрудник неактивен или суперадмин), — дополняем списки, чтобы выбор не потерялся
  const savedOffice = saved?.office ?? null;
  const officeOptions: ContactOfficeOption[] =
    savedOffice && !offices.some((office) => office.id === savedOffice.id)
      ? [...offices, { id: savedOffice.id, name: savedOffice.name, address: null, weeklyLines: [] }]
      : offices;
  const missingEmployees: ContactEmployeeOption[] = [];
  for (const manager of saved?.managers ?? []) {
    const { employee } = manager;
    if (employee && !employees.some((item) => item.id === employee.id)) {
      missingEmployees.push({
        id: employee.id,
        firstName: employee.firstName,
        lastName: employee.lastName,
        name: [employee.firstName, employee.lastName].filter(Boolean).join(' ') || 'Без имени',
        officeName: employee.officeName,
        workDayTrackingEnabled: employee.workDayTrackingEnabled,
      });
    }
  }
  const employeeOptions = [...employees, ...missingEmployees];
  const selectedOffice = officeOptions.find((office) => office.id === form.officeId) ?? null;
  // Есть ли в салоне менеджер с включённым учётом времени: тогда салон на сайте считается
  // только по таким менеджерам, остальные на график не влияют
  const hasTrackedManager = form.managers.some((manager) =>
    employeeOptions.some((item) => item.id === manager.userId && item.workDayTrackingEnabled)
  );

  // Предпросмотр сайта — по сохранённым данным: особые периоды — как в публичной выдаче,
  // действующие сегодня и начинающиеся в ближайшие дни. Ручные строки — с подстановкой общего
  // режима из подвала вместо пустых, как на сайте
  const previewWorkingHours: WorkingHours = {
    weekdays: saved?.workingHours?.weekdays ?? general.weekdays,
    saturday: saved?.workingHours?.saturday ?? general.saturday,
    sunday: saved?.workingHours?.sunday ?? general.sunday,
  };
  const previewSalon: SalonScheduleSalon | null = saved
    ? {
        workingHours: previewWorkingHours,
        temporaryWorkingHours: shownTemporaryWorkingHours(
          saved.temporaryWorkingHours ?? [],
          today
        ).map((hours) =>
          saved.workingHoursMode === 'MANUAL'
            ? {
                ...hours,
                weekdays: hours.weekdays ?? previewWorkingHours.weekdays,
                saturday: hours.saturday ?? previewWorkingHours.saturday,
                sunday: hours.sunday ?? previewWorkingHours.sunday,
              }
            : hours
        ),
        today: saved.today,
        nextOpenAt: saved.nextOpenAt,
        holidays: saved.holidays,
        // Без привязанного офиса недельный график на сайте строится из ручных строк
        schedule: saved.schedule
          ? saved.office
            ? saved.schedule
            : { ...saved.schedule, weeklyLines: getWorkingHoursLines(previewWorkingHours) }
          : null,
      }
    : null;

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
            placeholder="город, улица, дом"
            required
          />
        </label>

        <label className={styles.field}>
          <span>Телефон салона</span>
          <input
            type="text"
            value={form.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            placeholder="+7 (900) 000-00-00"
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

          <div className={styles.radioGroup} role="radiogroup" aria-label="Способ задания режима">
            <label className={styles.radioField}>
              <input
                type="radio"
                name="working-hours-mode"
                checked={isOfficeMode}
                onChange={() => updateField('workingHoursMode', 'OFFICE')}
              />
              <span>По графику офиса и менеджеров</span>
            </label>
            <label className={styles.radioField}>
              <input
                type="radio"
                name="working-hours-mode"
                checked={!isOfficeMode}
                onChange={() => updateField('workingHoursMode', 'MANUAL')}
              />
              <span>Вручную</span>
            </label>
          </div>

          {isOfficeMode ? (
            <>
              <p className={styles.hint}>
                Режим берётся из «Рабочих дней»: индивидуальные графики привязанных менеджеров, их
                согласованные выходные, отпуска и поздние выходы; без своего графика — график офиса.
                Салон считается по менеджерам с включённым учётом времени и открыт, пока работает
                хотя бы один из них; менеджеры без учёта и без привязки на график не влияют. Если
                учёта нет ни у одного — по всем. На сайте показывается график, по которому салон
                реально работает, — по менеджерам, а не график офиса.
              </p>
              <label className={styles.field}>
                <span>Офис</span>
                <select
                  value={form.officeId}
                  onChange={(e) => updateField('officeId', e.target.value)}
                >
                  <option value="">Не выбран</option>
                  {officeOptions.map((office) => (
                    <option key={office.id} value={office.id}>
                      {office.address ? `${office.name} — ${office.address}` : office.name}
                    </option>
                  ))}
                </select>
              </label>
              {selectedOffice ? (
                <p className={styles.hint}>
                  График офиса: {selectedOffice.weeklyLines.join(' · ') || 'не заполнен'}.
                </p>
              ) : (
                <p className={styles.warning}>
                  Офис не выбран — на сайте показывается общий режим из подвала: {generalLines}. Без
                  привязанных менеджеров салон работает по нему.
                </p>
              )}
              <p className={styles.hint}>
                <Link href="/admin/settings/work-days">Графики офисов и сотрудников</Link> — в
                разделе «Рабочие дни».
              </p>
            </>
          ) : (
            <>
              <p className={styles.hint}>
                Общий режим в подвале сайта: {generalLines}. Оставьте строку пустой — на сайте
                покажется общая.
              </p>
              <WorkingHoursFields
                lines={form.workingHours}
                placeholders={general}
                onChange={(lines) => updateField('workingHours', lines)}
              />
            </>
          )}

          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              checked={form.workOnHolidays}
              onChange={(e) => updateField('workOnHolidays', e.target.checked)}
            />
            <span>Салон работает в праздничные дни</span>
          </label>
          <p className={styles.hint}>
            В праздничные дни салоны закрыты. Включите, если этот салон в праздники работает, —
            тогда он открыт по обычному графику. Праздники задаются в списке контактов; ближайшие
            сайт показывает в примечании к графику — за 10 дней.
          </p>
        </section>

        <section className={styles.workingHoursSection}>
          <div className={styles.workingHoursHeader}>
            <h3>Особые периоды</h3>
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
            На время отпуска или праздников. На сайте период показан в примечании к графику — за 10
            дней до начала, а пока действует — вместо обычного графика салона.{' '}
            {isOfficeMode
              ? 'Пустая строка периода — салон закрыт в этот день.'
              : 'Пустая строка периода — как в стандартном режиме.'}
          </p>
          {form.temporaryWorkingHours.length === 0 ? (
            <p className={styles.empty}>Особых периодов нет.</p>
          ) : (
            form.temporaryWorkingHours.map((row, index) => {
              // Статус — по датам в форме, а не сохранённым: видно, начнёт ли период
              // действовать до сохранения
              const status = getPeriodStatus(row, today);
              return (
                <div key={row.key} className={styles.periodCard}>
                  <div className={styles.periodCardHeader}>
                    <p className={styles.periodCardTitle}>
                      {`Особый период ${index + 1}`}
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
                    placeholders={isOfficeMode ? CLOSED_PLACEHOLDERS : standardLines}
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
          <p className={styles.hint}>
            Сотрудник в списке — с фамилией; на сайте у привязанного менеджера показывается только
            имя из его аккаунта.
          </p>
          {form.managers.length === 0 ? (
            <p className={styles.empty}>Менеджеры не добавлены.</p>
          ) : (
            form.managers.map((manager, index) => {
              const employee = employeeOptions.find((item) => item.id === manager.userId) ?? null;
              // Что даёт привязка: имя на сайте — из аккаунта, график — по сотруднику (без
              // офиса в «Рабочих днях» — по офису салона). На график салона влияет не каждый
              // менеджер — см. hasTrackedManager
              let note: string;
              if (!employee) {
                note = isOfficeMode
                  ? hasTrackedManager
                    ? 'Без привязки: на сайте — только имя и контакты. На график салона не влияет — он считается по менеджерам с включённым учётом времени.'
                    : 'Без привязки: на сайте — только имя и контакты, считается работающим по графику офиса.'
                  : 'Без привязки: на сайте — имя, как введено вручную.';
              } else {
                const parts = [
                  employee.firstName
                    ? `На сайте: ${employee.firstName}.`
                    : 'У сотрудника не заполнено имя — на сайте покажется имя, введённое вручную.',
                ];
                if (isOfficeMode) {
                  if (!employee.officeName) {
                    parts.push('Без офиса в «Рабочих днях» — работает по графику офиса салона.');
                  } else if (selectedOffice?.name !== employee.officeName) {
                    parts.push(
                      `Числится в офисе «${employee.officeName}» — график считается по нему.`
                    );
                  }
                  if (employee.workDayTrackingEnabled) {
                    parts.push(
                      'Учёт времени включён — график салона на сайте считается по расписанию этого сотрудника.'
                    );
                  } else if (hasTrackedManager) {
                    parts.push('Учёт времени выключен — на график салона на сайте не влияет.');
                  } else {
                    parts.push(
                      'Учёт времени выключен. Пока он выключен у всех менеджеров, график салона на сайте считается по всем менеджерам.'
                    );
                  }
                }
                note = parts.join(' ');
              }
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
                    <span>Аккаунт сотрудника</span>
                    <select
                      value={manager.userId}
                      onChange={(e) => updateManager(manager.key, { userId: e.target.value })}
                    >
                      <option value="">Не привязан</option>
                      {employeeOptions.map((item) => (
                        <option key={item.id} value={item.id}>
                          {employeeLabel(item)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className={styles.hint}>{note}</p>
                  <label className={styles.field}>
                    <span>Имя на сайте</span>
                    <input
                      type="text"
                      value={manager.name}
                      onChange={(e) => updateManager(manager.key, { name: e.target.value })}
                      placeholder={
                        employee?.firstName
                          ? `не нужно — на сайте «${employee.firstName}»`
                          : 'Имя менеджера'
                      }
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

      {previewSalon ? (
        <section className={styles.previewSection}>
          <h3 className={styles.previewTitle}>Как это выглядит на сайте</h3>
          <p className={styles.hint}>
            По сохранённым данным. Статус и отсчёт до открытия — на текущий момент; после сохранения
            предпросмотр обновляется.
          </p>
          <div className={styles.preview}>
            <h4 className={styles.previewSalonTitle}>Режим работы</h4>
            <SalonSchedule salon={previewSalon} />
          </div>
        </section>
      ) : null}
    </SettingsSubPageView>
  );
}
