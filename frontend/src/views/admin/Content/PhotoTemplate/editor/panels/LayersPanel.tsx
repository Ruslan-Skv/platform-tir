'use client';

import { EyeIcon, EyeSlashIcon, LockClosedIcon, LockOpenIcon } from '@heroicons/react/24/outline';

import { type DragEvent, useId, useState } from 'react';

import type {
  ShapeKind,
  TemplateDocument,
  TemplateLayer,
} from '@/features/photo-template/document/types';

import fieldStyles from '../fields/EditorFields.module.css';
import type { AddableLayerType } from '../hooks/usePhotoTemplateEditor';
import styles from './LayersPanel.module.css';

const TYPE_BADGES: Record<TemplateLayer['type'], string> = {
  photo: 'Фото',
  text: 'Текст',
  picture: 'Карт',
  icon: 'Икон',
  shape: 'Фиг',
};

const SHAPE_OPTIONS: ReadonlyArray<{ value: ShapeKind; label: string }> = [
  { value: 'rect', label: 'Прямоугольник' },
  { value: 'ellipse', label: 'Круг' },
  { value: 'line', label: 'Линия' },
];

export interface LayersPanelProps {
  document: TemplateDocument;
  selectedLayerId: string | null;
  /** Загружается картинка нового слоя */
  uploadingPicture: boolean;
  onSelect: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  /** Выше по списку — рисуется поверх */
  onMove: (id: string, direction: 1 | -1) => void;
  /** targetIndex — место в списке слоёв (снизу вверх), перед которым встанет слой */
  onReorder: (id: string, targetIndex: number) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  /** Положить слой в буфер обмена — им переносят слои между шаблонами */
  onCopy: (id: string) => void;
  /** Название слоя в буфере обмена; пустая строка — буфер пуст */
  clipboardName: string;
  onPaste: () => void;
  onAdd: (type: AddableLayerType, patch?: { shape: ShapeKind }) => void;
  onAddPicture: (file: File) => void;
  onAddIcon: () => void;
}

/** Панель слоёв: добавить, выбрать, показать/спрятать, заблокировать, изменить порядок. */
export function LayersPanel({
  document,
  selectedLayerId,
  uploadingPicture,
  onSelect,
  onToggleVisible,
  onToggleLock,
  onMove,
  onReorder,
  onDuplicate,
  onRemove,
  onCopy,
  clipboardName,
  onPaste,
  onAdd,
  onAddPicture,
  onAddIcon,
}: LayersPanelProps) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect');
  const shapeKindId = useId();
  const hasClipboard = clipboardName !== '';
  const pasteTitle = hasClipboard
    ? `Вставить «${clipboardName}» над выделенным слоем (без выделения — наверх). Слой мог быть скопирован и в другом шаблоне: буфер общий (Ctrl+V)`
    : 'Сначала скопируйте слой кнопкой «Копировать» или Ctrl+C — здесь или в другом шаблоне';

  // сверху показываем верхние слои: в документе они стоят в конце
  const ordered = document.layers.slice().reverse();
  const photoId = document.layers.find((layer) => layer.type === 'photo')?.id;

  const dropOn = (event: DragEvent<HTMLLIElement>, displayIndex: number) => {
    event.preventDefault();
    const sourceId = dragId;
    setDragId(null);
    const target = ordered[displayIndex];
    if (!sourceId || !target || target.id === sourceId) return;
    // выше или ниже середины ряда-цели — туда и встанет слой
    const rect = event.currentTarget.getBoundingClientRect();
    const before = event.clientY - rect.top < rect.height / 2;
    const targetIndex = document.layers.findIndex((layer) => layer.id === target.id);
    onReorder(sourceId, before ? targetIndex : targetIndex + 1);
  };

  return (
    <section className={fieldStyles.panel}>
      <header className={fieldStyles.panelHeader}>
        <h2 className={fieldStyles.panelTitle}>Слои</h2>
      </header>
      <div className={fieldStyles.panelBody}>
        <div className={styles.addBlock}>
          <div className={styles.addGrid}>
            <button
              type="button"
              className={fieldStyles.button}
              title="Добавить текстовый слой в центр холста — текст, шрифт и цвет задаются в свойствах справа"
              onClick={() => onAdd('text')}
            >
              + Текст
            </button>
            <button
              type="button"
              className={fieldStyles.button}
              title="Добавить фигуру выбранного ниже вида в центр холста — цвет или градиент задаются в свойствах"
              onClick={() => onAdd('shape', { shape: shapeKind })}
            >
              + Фигура
            </button>
            <button
              type="button"
              className={fieldStyles.button}
              title="Добавить иконку из встроенного набора в центр холста — откроется выбор иконки"
              onClick={onAddIcon}
            >
              + Иконка
            </button>
            <label
              className={fieldStyles.button}
              title="Добавить слой с картинкой: PNG, JPG, WebP, GIF или SVG. Файл SVG (своя иконка, логотип) превращается в PNG прямо в браузере"
            >
              <input
                type="file"
                accept="image/*,.svg"
                className={fieldStyles.hiddenInput}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) onAddPicture(file);
                }}
              />
              {uploadingPicture ? 'Загрузка…' : '+ Картинка'}
            </label>
          </div>

          <button
            type="button"
            className={`${fieldStyles.button} ${styles.pasteButton}`}
            disabled={!hasClipboard}
            title={pasteTitle}
            onClick={onPaste}
          >
            Вставить слой
          </button>

          <div className={styles.shapeKind}>
            <label className={fieldStyles.fieldLabel} htmlFor={shapeKindId}>
              Вид фигуры
            </label>
            <select
              id={shapeKindId}
              className={fieldStyles.select}
              title="Какую фигуру добавляет «+ Фигура»: прямоугольник, круг или линию"
              value={shapeKind}
              onChange={(event) => setShapeKind(event.target.value as ShapeKind)}
            >
              {SHAPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <ol className={styles.list}>
          {ordered.map((layer, displayIndex) => {
            const selected = layer.id === selectedLayerId;
            const isPhoto = layer.id === photoId;
            return (
              <li
                key={layer.id}
                className={[
                  styles.item,
                  selected ? styles.itemSelected : '',
                  layer.visible ? '' : styles.itemHidden,
                ]
                  .filter(Boolean)
                  .join(' ')}
                title="Слой в списке: щёлкните по названию, чтобы выделить. Перетащите на другое место, чтобы изменить порядок"
                draggable
                onDragStart={(event) => {
                  setDragId(layer.id);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', layer.id);
                }}
                onDragOver={(event) => {
                  if (dragId && dragId !== layer.id) event.preventDefault();
                }}
                onDragEnd={() => setDragId(null)}
                onDrop={(event) => dropOn(event, displayIndex)}
              >
                <div className={styles.row}>
                  <span className={`${styles.badge} ${styles[`type${layer.type}`]}`}>
                    {TYPE_BADGES[layer.type]}
                  </span>
                  <button
                    type="button"
                    className={styles.selectButton}
                    onClick={() => onSelect(layer.id)}
                    title="Выделить слой: его свойства появятся справа, на холсте — рамка для перемещения и растягивания"
                  >
                    {layer.name}
                  </button>
                  {!isPhoto && (
                    <button
                      type="button"
                      className={[
                        fieldStyles.iconButton,
                        layer.visible ? '' : fieldStyles.iconButtonOff,
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-label={layer.visible ? 'Спрятать слой' : 'Показать слой'}
                      title={
                        layer.visible
                          ? 'Спрятать слой: он останется в шаблоне, но не будет виден на холсте и в готовом кадре'
                          : 'Слой скрыт — показать его на холсте и в готовом кадре'
                      }
                      aria-pressed={!layer.visible}
                      onClick={() => onToggleVisible(layer.id)}
                    >
                      {layer.visible ? (
                        <EyeIcon className={styles.icon} aria-hidden />
                      ) : (
                        <EyeSlashIcon className={styles.icon} aria-hidden />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    className={[
                      fieldStyles.iconButton,
                      layer.locked ? fieldStyles.iconButtonOn : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-label={layer.locked ? 'Разблокировать слой' : 'Заблокировать слой'}
                    title={
                      layer.locked
                        ? 'Разблокировать слой: его снова можно выделить и двигать на холсте'
                        : 'Заблокировать слой: защита от случайного сдвига — на холсте его не выделить и не сдвинуть'
                    }
                    aria-pressed={layer.locked}
                    onClick={() => onToggleLock(layer.id)}
                  >
                    {layer.locked ? (
                      <LockClosedIcon className={styles.icon} aria-hidden />
                    ) : (
                      <LockOpenIcon className={styles.icon} aria-hidden />
                    )}
                  </button>
                </div>

                {selected && (
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={fieldStyles.button}
                      disabled={displayIndex === 0}
                      title="Поднять слой на одну позицию: он будет рисоваться поверх соседнего"
                      onClick={() => onMove(layer.id, 1)}
                    >
                      ↑ Выше
                    </button>
                    <button
                      type="button"
                      className={fieldStyles.button}
                      disabled={displayIndex === ordered.length - 1}
                      title="Опустить слой на одну позицию: он уйдёт за соседний"
                      onClick={() => onMove(layer.id, -1)}
                    >
                      ↓ Ниже
                    </button>
                    {!isPhoto && (
                      <>
                        <button
                          type="button"
                          className={fieldStyles.button}
                          title="Копировать слой в буфер обмена: вставить можно здесь же или в любом другом шаблоне (Ctrl+C)"
                          onClick={() => onCopy(layer.id)}
                        >
                          Копировать
                        </button>
                        <button
                          type="button"
                          className={fieldStyles.button}
                          title="Дублировать слой: копия встанет чуть выше и правее оригинала (Ctrl+D)"
                          onClick={() => onDuplicate(layer.id)}
                        >
                          Дублировать
                        </button>
                        <button
                          type="button"
                          className={`${fieldStyles.button} ${styles.removeButton}`}
                          title="Удалить слой (Delete). Отменить можно кнопкой «Отменить»"
                          onClick={() => onRemove(layer.id)}
                        >
                          Удалить
                        </button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        <p className={fieldStyles.muted}>
          Верхний слой рисуется поверх нижних. Порядок меняют кнопки «Выше» и «Ниже» или
          перетаскивание слоя в списке.
        </p>
      </div>
    </section>
  );
}
