import { PhotoIcon, TrashIcon } from '@heroicons/react/24/outline';

import { useId, useRef } from 'react';

import {
  SIGNING_PHOTO_ACCEPT,
  SIGNING_PHOTO_MAX_FILES,
} from '@/shared/api/contract-documents/admin-contract-document-signing';

import styles from './PackageCustomerDocumentsShareModal.module.css';
import type { RemoteSigningPhoto } from './remoteSigningPhotos';

type Props = {
  photos: RemoteSigningPhoto[];
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
  disabled?: boolean;
};

/** Фотоотчёт к акту (цифровая приёмка): подбор снимков выполненных работ для отправки заказчику. */
export function PackageRemoteSigningPhotos({ photos, onAdd, onRemove, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  return (
    <div data-modal-form-group role="group" aria-label="Фотоотчёт к акту">
      <div className={styles.docListHeader}>
        <label htmlFor={inputId}>Фотоотчёт к акту</label>
        <span className={styles.docItemHint}>
          {photos.length}/{SIGNING_PHOTO_MAX_FILES} · JPEG, PNG, WebP
        </span>
      </div>
      <p data-modal-form-hint style={{ marginTop: 0 }}>
        Снимки выполненных работ заказчик увидит на странице подписания рядом с актом.
      </p>
      <div className={styles.photoGrid}>
        {photos.map((photo, index) => (
          <div key={photo.id} className={styles.photoItem}>
            <img
              className={styles.photoThumb}
              src={photo.previewUrl}
              alt={`${index + 1}. ${photo.file.name}`}
              title={photo.file.name}
            />
            <button
              type="button"
              className={styles.photoRemove}
              aria-label={`Убрать фото «${photo.file.name}»`}
              title="Убрать фото"
              disabled={disabled}
              onClick={() => onRemove(photo.id)}
            >
              <TrashIcon aria-hidden />
            </button>
          </div>
        ))}
        {photos.length < SIGNING_PHOTO_MAX_FILES ? (
          <button
            type="button"
            className={styles.photoAdd}
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            <PhotoIcon aria-hidden />
            <span>Добавить фото</span>
          </button>
        ) : null}
      </div>
      <input
        ref={inputRef}
        id={inputId}
        className={styles.photoInput}
        type="file"
        accept={SIGNING_PHOTO_ACCEPT}
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          // Сброс, чтобы то же имя файла можно было выбрать повторно
          e.target.value = '';
          if (files.length) onAdd(files);
        }}
      />
    </div>
  );
}
