'use client';

import React, { useRef, useState } from 'react';

import { COMPANY_IMAGE_MAX_BYTES, uploadCompanyImage } from '@/shared/api/company';

import styles from './CompanySettingsPage.module.css';
import { COMPANY_LABELS } from './labels';

const ACCEPTED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
];
const ACCEPTED_EXTENSIONS = /\.(jpe?g|png|webp|svg|ico)$/i;

export type CompanyImageFieldKey = keyof typeof COMPANY_LABELS.images;

export const COMPANY_IMAGE_FIELD_KEYS = Object.keys(
  COMPANY_LABELS.images
) as CompanyImageFieldKey[];

type CompanyImageFieldProps = {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (url: string) => void;
  onError: (message: string) => void;
};

/** Превью, кнопки «Загрузить» / «Удалить»; файл уходит на сервер сразу и подставляется в поле. */
export function CompanyImageField({
  id,
  label,
  hint,
  value,
  onChange,
  onError,
}: CompanyImageFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > COMPANY_IMAGE_MAX_BYTES) {
      onError(COMPANY_LABELS.tooLarge);
      return;
    }
    if (!ACCEPTED_TYPES.includes(file.type) && !ACCEPTED_EXTENSIONS.test(file.name)) {
      onError(COMPANY_LABELS.wrongType);
      return;
    }
    setUploading(true);
    try {
      onChange(await uploadCompanyImage(file));
    } catch (err) {
      onError(err instanceof Error ? err.message : COMPANY_LABELS.uploadError);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className={styles.imageField}>
      <div className={styles.imagePreview}>
        {value ? (
          <img src={value} alt={label} />
        ) : (
          <span className={styles.imagePlaceholder}>{COMPANY_LABELS.emptyImage}</span>
        )}
      </div>
      <div className={styles.imageControls}>
        <span className={styles.imageLabel} id={`${id}-label`}>
          {label}
        </span>
        <span className={styles.imageHint}>{hint}</span>
        <input
          ref={inputRef}
          type="file"
          accept={`${ACCEPTED_TYPES.join(',')},.ico`}
          className={styles.fileInput}
          data-testid={`${id}-input`}
          aria-labelledby={`${id}-label`}
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <div className={styles.imageButtons}>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading
              ? COMPANY_LABELS.uploading
              : value
                ? COMPANY_LABELS.replace
                : COMPANY_LABELS.upload}
          </button>
          {value ? (
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={uploading}
              onClick={() => onChange('')}
            >
              {COMPANY_LABELS.remove}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
