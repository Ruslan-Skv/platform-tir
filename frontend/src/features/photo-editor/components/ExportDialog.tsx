'use client';

import { useState } from 'react';

import { toErrorMessage } from '@/features/photo-template/hooks/useReadyTemplate';
import { downloadBlob } from '@/features/photo-template/lib/download';
import { Modal } from '@/shared/ui/Modal';

import {
  DEFAULT_EXPORT,
  EXPORT_FORMATS,
  EXPORT_SIZES,
  type ExportFormat,
  exportFileName,
  exportFormatInfo,
  uniqueFileNames,
} from '../engine/export-photo';
import { ensureOverlayFonts } from '../engine/overlays';
import { renderPhotoFile } from '../engine/process-photo';
import { type NamedBlob, zipBlobs } from '../engine/zip-photos';
import { loadOverlayImagesFor } from '../hooks/useOverlayImages';
import type { SeriesItem } from '../hooks/usePhotoEditor';
import styles from './ExportDialog.module.css';
import { HelpText, RangeField, Row, Section, SelectField } from './ToolFields';
import ui from './editor-ui.module.css';

export interface ExportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  items: readonly SeriesItem[];
}

interface Progress {
  done: number;
  total: number;
}

function dateStamp(): string {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Даёт браузеру кадр между тяжёлыми снимками — прогресс успевает отрисоваться. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/** Скачивание обработанных фото: одно — файлом, серия — одним архивом. */
export function ExportDialog({ isOpen, onClose, items }: ExportDialogProps) {
  const [format, setFormat] = useState<ExportFormat>(DEFAULT_EXPORT.format);
  const [quality, setQuality] = useState(Math.round(DEFAULT_EXPORT.quality * 100));
  const [maxSide, setMaxSide] = useState<string>(String(DEFAULT_EXPORT.maxSide ?? ''));
  const [suffix, setSuffix] = useState(DEFAULT_EXPORT.suffix);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const info = exportFormatInfo(format);
  const sizeOption =
    EXPORT_SIZES.find((option) => String(option.value) === maxSide) ?? EXPORT_SIZES[0];
  const example = items[0]
    ? exportFileName(items[0].photo.name, format, suffix)
    : exportFileName('фото', format, suffix);

  const download = async () => {
    if (items.length === 0) return;
    setProgress({ done: 0, total: items.length });
    setError(null);
    try {
      const files: NamedBlob[] = [];
      for (let index = 0; index < items.length; index += 1) {
        const { photo, edit } = items[index];
        await ensureOverlayFonts(edit.overlays);
        const images = await loadOverlayImagesFor(edit.overlays);
        const rendered = await renderPhotoFile(
          photo.source,
          edit,
          { format, quality: quality / 100, maxSide: sizeOption.value },
          images
        );
        files.push({
          name: exportFileName(photo.name, rendered.format, suffix),
          blob: rendered.blob,
        });
        setProgress({ done: index + 1, total: items.length });
        await nextFrame();
      }
      const names = uniqueFileNames(files.map((file) => file.name));
      if (files.length === 1) {
        downloadBlob(files[0].blob, names[0]);
      } else {
        const archive = await zipBlobs(
          files.map((file, index) => ({ ...file, name: names[index] }))
        );
        downloadBlob(archive, `photo-${dateStamp()}.zip`);
      }
      onClose();
    } catch (caught) {
      setError(toErrorMessage(caught, 'Не удалось собрать файлы для скачивания'));
    } finally {
      setProgress(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Скачать обработанные фото"
      size="md"
      alignTop
      className={styles.modal}
    >
      <div className={styles.body}>
        <p className={styles.notice}>
          {items.length === 1
            ? 'Будет скачан один файл.'
            : `Будет скачан один архив ZIP с ${items.length} файлами.`}
        </p>

        <Section title="Формат">
          <div className={ui.chipGridThree}>
            {EXPORT_FORMATS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`${ui.button} ${ui.chip} ${format === item.id ? ui.buttonOn : ''}`}
                aria-pressed={format === item.id}
                title={item.hint}
                onClick={() => setFormat(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {format === 'webp' && (
            <HelpText>Если браузер не умеет WebP, файл сохранится как PNG.</HelpText>
          )}
        </Section>

        {info.hasQuality && (
          <Section title="Качество">
            <RangeField
              label="Качество"
              value={quality}
              min={50}
              max={100}
              step={5}
              format={(value) => `${value}%`}
              title="Качество сжатия: 90% — для сайта и галереи, 100% — максимальное. Чем выше, тем больше файл"
              onChange={setQuality}
            />
            <HelpText>Для сайта достаточно 85–90%, для печати — 95–100%.</HelpText>
          </Section>
        )}

        <Section title="Размер">
          <SelectField
            label="Длинная сторона"
            value={maxSide}
            options={EXPORT_SIZES.map((option) => ({
              value: String(option.value ?? ''),
              label: option.label,
            }))}
            title="Уменьшить снимок по длинной стороне. Меньшие снимки не увеличиваются"
            onChange={setMaxSide}
          />
          <HelpText>{sizeOption.hint}.</HelpText>
        </Section>

        <Section title="Имя файла">
          <label
            className={ui.field}
            title="Добавка к имени каждого файла: например, «site» даст IMG_1234-site.jpg"
          >
            <span className={ui.fieldLabel}>Добавка к имени</span>
            <input
              type="text"
              className={ui.input}
              value={suffix}
              maxLength={40}
              placeholder="например: site"
              onChange={(event) => setSuffix(event.target.value)}
            />
          </label>
          <HelpText>Пример: {example}</HelpText>
        </Section>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <Row>
          <button
            type="button"
            className={ui.button}
            disabled={progress !== null}
            title="Закрыть без скачивания"
            onClick={onClose}
          >
            Отмена
          </button>
          <button
            type="button"
            className={ui.primaryButton}
            disabled={items.length === 0 || progress !== null}
            title="Собрать обработанные фото в полном разрешении и скачать"
            onClick={() => void download()}
          >
            {progress ? `Подготовка ${progress.done} из ${progress.total}…` : 'Скачать'}
          </button>
        </Row>
        {progress && (
          <progress
            className={styles.progress}
            value={progress.done}
            max={progress.total}
            aria-label="Подготовка файлов"
          />
        )}
      </div>
    </Modal>
  );
}
