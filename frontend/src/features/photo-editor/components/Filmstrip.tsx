'use client';

import { PhotoIcon, PlusIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline';

import { isPhotoEdited } from '../engine/edit-operations';
import { PHOTO_ACCEPT } from '../engine/load-photo';
import { type EditorPhoto, photoEditOf } from '../hooks/usePhotoEditor';
import styles from './Filmstrip.module.css';
import ui from './editor-ui.module.css';

export interface FilmstripProps {
  photos: readonly EditorPhoto[];
  currentId: string | null;
  /** Сколько снимков ещё читается */
  loading: number;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onAddFiles: (files: FileList | readonly File[]) => void;
  /** Убрать все фото серии — редактор уже спросил подтверждение */
  onClear: () => void;
}

/** Лента снимков серии слева от рабочего поля: выбор, добавление и удаление. */
export function Filmstrip({
  photos,
  currentId,
  loading,
  onSelect,
  onRemove,
  onAddFiles,
  onClear,
}: FilmstripProps) {
  return (
    <aside className={`${ui.panel} ${styles.strip}`} aria-label="Фото серии">
      <header className={styles.header}>
        <h3 className={styles.title}>
          Фото<span className={styles.count}>{photos.length}</span>
        </h3>
        <label
          className={`${ui.button} ${ui.chip}`}
          title="Добавить фотографии в серию: выберите несколько файлов или перетащите их в любую область редактора"
        >
          <PlusIcon className={ui.icon} aria-hidden />
          Добавить
          <input
            type="file"
            multiple
            accept={PHOTO_ACCEPT}
            className={ui.hiddenInput}
            onChange={(event) => {
              if (event.target.files?.length) onAddFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </label>
        {photos.length > 0 && (
          <button
            type="button"
            className={ui.iconButton}
            title="Убрать из редактора все фото серии вместе с правками"
            aria-label="Убрать все фото"
            onClick={onClear}
          >
            <TrashIcon className={ui.icon} aria-hidden />
          </button>
        )}
      </header>

      {loading > 0 && (
        <p className={styles.loading} role="status">
          <PhotoIcon className={ui.icon} aria-hidden />
          Чтение фото: {loading}
        </p>
      )}

      {photos.length === 0 && loading === 0 ? (
        <p className={styles.hint}>Снимки серии появятся здесь. Перетащите файлы в редактор.</p>
      ) : (
        <ul className={styles.list}>
          {photos.map((photo, index) => {
            const edited = isPhotoEdited(photoEditOf(photo));
            const active = photo.id === currentId;
            return (
              <li key={photo.id} className={styles.item}>
                <button
                  type="button"
                  className={active ? `${styles.pick} ${styles.pickActive}` : styles.pick}
                  aria-pressed={active}
                  title={`Показать фото №${index + 1}: ${photo.name}${
                    edited ? ' (обработано)' : ''
                  }`}
                  onClick={() => onSelect(photo.id)}
                >
                  <span className={styles.thumb}>
                    <img src={photo.previewUrl} alt="" className={styles.image} />
                  </span>
                  <span className={styles.name}>{photo.name}</span>
                  {edited && (
                    <span className={styles.mark} title="Фото обработано">
                      <span className={styles.markText}>обработано</span>
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className={styles.remove}
                  title={`Убрать фото «${photo.name}» из серии вместе с его правками`}
                  aria-label={`Убрать фото ${photo.name}`}
                  onClick={() => onRemove(photo.id)}
                >
                  <XMarkIcon className={ui.icon} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
