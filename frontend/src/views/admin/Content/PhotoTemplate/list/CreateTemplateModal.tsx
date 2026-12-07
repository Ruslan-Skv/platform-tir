'use client';

import { useState } from 'react';

import {
  CANVAS_MAX_SIZE,
  CANVAS_MIN_SIZE,
  CANVAS_PRESETS,
} from '@/features/photo-template/document/template-document';
import { Modal } from '@/shared/ui/Modal';

import styles from './CreateTemplateModal.module.css';
import type { CreateBlankInput } from './hooks/usePhotoTemplateLibrary';

const CUSTOM_ID = 'custom';

export interface CreateTemplateModalProps {
  isOpen: boolean;
  busy: boolean;
  onClose: () => void;
  onCreate: (input: CreateBlankInput) => void;
}

function parseSize(value: string): number | null {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= CANVAS_MIN_SIZE && parsed <= CANVAS_MAX_SIZE
    ? Math.round(parsed)
    : null;
}

/** Новый шаблон с нуля: название и размер холста — готовый или свой. */
export function CreateTemplateModal({ isOpen, busy, onClose, onCreate }: CreateTemplateModalProps) {
  const first = CANVAS_PRESETS[0];
  const [name, setName] = useState('');
  const [presetId, setPresetId] = useState(first.id);
  const [width, setWidth] = useState(String(first.width));
  const [height, setHeight] = useState(String(first.height));

  const preset = CANVAS_PRESETS.find((item) => item.id === presetId);
  const isCustom = !preset;
  const customWidth = isCustom ? parseSize(width) : null;
  const customHeight = isCustom ? parseSize(height) : null;
  const sizeInvalid = isCustom && (customWidth === null || customHeight === null);
  const canCreate = name.trim() !== '' && !sizeInvalid && !busy;

  const choosePreset = (id: string) => {
    setPresetId(id);
    // свой размер начинает с размеров последнего выбранного формата
    const current = CANVAS_PRESETS.find((item) => item.id === id) ?? preset;
    if (current) {
      setWidth(String(current.width));
      setHeight(String(current.height));
    }
  };

  const submit = () => {
    if (!canCreate) return;
    onCreate({
      name: name.trim(),
      width: customWidth ?? preset?.width ?? first.width,
      height: customHeight ?? preset?.height ?? first.height,
    });
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Новый шаблон" size="md">
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label
          className={styles.field}
          title="Под каким именем шаблон будет в списке и в выборе при загрузке фото"
        >
          <span className={styles.fieldLabel}>Название</span>
          <input
            className={styles.input}
            value={name}
            placeholder="Например: Рамка для объектов"
            title="Под каким именем шаблон будет в списке и в выборе при загрузке фото"
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <fieldset className={styles.fieldset}>
          <legend className={styles.fieldLabel}>Размер холста</legend>
          <div className={styles.presets}>
            {CANVAS_PRESETS.map((item) => (
              <label
                key={item.id}
                className={styles.preset}
                title={`Холст ${item.label} — ${item.hint}. Создать холст этого формата`}
              >
                <input
                  type="radio"
                  name="photo-template-canvas"
                  value={item.id}
                  checked={presetId === item.id}
                  onChange={() => choosePreset(item.id)}
                />
                <span className={styles.presetLabel}>{item.label}</span>
                <span className={styles.presetHint}>{item.hint}</span>
              </label>
            ))}
            <label className={styles.preset} title="Задать ширину и высоту холста вручную">
              <input
                type="radio"
                name="photo-template-canvas"
                value={CUSTOM_ID}
                checked={isCustom}
                onChange={() => setPresetId(CUSTOM_ID)}
              />
              <span className={styles.presetLabel}>Свой размер</span>
            </label>
          </div>

          {isCustom && (
            <div className={styles.customSize}>
              <label
                className={styles.field}
                title={`Ширина холста в пикселях — от ${CANVAS_MIN_SIZE} до ${CANVAS_MAX_SIZE}`}
              >
                <span className={styles.fieldLabel}>Ширина, px</span>
                <input
                  className={styles.input}
                  type="number"
                  inputMode="numeric"
                  value={width}
                  min={CANVAS_MIN_SIZE}
                  max={CANVAS_MAX_SIZE}
                  title={`Ширина холста в пикселях — от ${CANVAS_MIN_SIZE} до ${CANVAS_MAX_SIZE}`}
                  onChange={(event) => setWidth(event.target.value)}
                />
              </label>
              <label
                className={styles.field}
                title={`Высота холста в пикселях — от ${CANVAS_MIN_SIZE} до ${CANVAS_MAX_SIZE}`}
              >
                <span className={styles.fieldLabel}>Высота, px</span>
                <input
                  className={styles.input}
                  type="number"
                  inputMode="numeric"
                  value={height}
                  min={CANVAS_MIN_SIZE}
                  max={CANVAS_MAX_SIZE}
                  title={`Высота холста в пикселях — от ${CANVAS_MIN_SIZE} до ${CANVAS_MAX_SIZE}`}
                  onChange={(event) => setHeight(event.target.value)}
                />
              </label>
            </div>
          )}
          {sizeInvalid && (
            <span className={styles.error}>
              Сторона холста — от {CANVAS_MIN_SIZE} до {CANVAS_MAX_SIZE} px
            </span>
          )}
        </fieldset>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.button}
            title="Закрыть окно, не создавая шаблон"
            onClick={onClose}
            disabled={busy}
          >
            Отмена
          </button>
          <button
            type="submit"
            className={styles.primaryButton}
            title="Создать шаблон и открыть его в редакторе"
            disabled={!canCreate}
          >
            {busy ? 'Создание…' : 'Создать'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
