'use client';

import {
  ArrowsPointingOutIcon,
  EyeDropperIcon,
  HandRaisedIcon,
  PhotoIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

import styles from './StageToolbar.module.css';

export interface StageToolbarProps {
  /** Панель слоёв (слои, холст и фон, шрифты) открыта */
  leftPanelOpen: boolean;
  onToggleLeftPanel: () => void;
  /** Панель свойств выделенного слоя открыта */
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
  /** Инструмент «Рука»: перетаскивание по холсту двигает сам холст, а не слой */
  handTool: boolean;
  onToggleHand: () => void;
  /** Режим «во весь экран»: редактор занимает весь экран, без меню админки */
  focusMode: boolean;
  onToggleFocus: () => void;
  snapping: boolean;
  onSnappingChange: (value: boolean) => void;
  /** Пипетка включена: следующий клик по холсту берёт цвет */
  picking: boolean;
  onTogglePicking: () => void;
  hasTestPhoto: boolean;
  onSelectTestPhoto: (file: File) => void;
  onClearTestPhoto: () => void;
}

const toggleButton = (active: boolean): string =>
  [styles.button, active ? styles.buttonActive : ''].filter(Boolean).join(' ');

/** Инструменты над холстом: панели, рука, привязка, пипетка, тестовое фото и весь экран. */
export function StageToolbar({
  leftPanelOpen,
  onToggleLeftPanel,
  rightPanelOpen,
  onToggleRightPanel,
  handTool,
  onToggleHand,
  focusMode,
  onToggleFocus,
  snapping,
  onSnappingChange,
  picking,
  onTogglePicking,
  hasTestPhoto,
  onSelectTestPhoto,
  onClearTestPhoto,
}: StageToolbarProps) {
  return (
    <div className={styles.toolbar}>
      <div className={styles.group}>
        <button
          type="button"
          className={toggleButton(leftPanelOpen)}
          aria-pressed={leftPanelOpen}
          title="Показать или скрыть панель слоёв слева: слои, размер и фон холста, загруженные шрифты. Свёрнутая панель отдаёт место холсту"
          onClick={onToggleLeftPanel}
        >
          Слои
        </button>
        <button
          type="button"
          className={toggleButton(rightPanelOpen)}
          aria-pressed={rightPanelOpen}
          title="Показать или скрыть панель свойств справа: параметры выделенного слоя — положение, размер, цвет, шрифт"
          onClick={onToggleRightPanel}
        >
          Свойства
        </button>
        <button
          type="button"
          className={toggleButton(handTool)}
          aria-pressed={handTool}
          title="Рука: перетаскивание по холсту двигает сам холст, а не слой. То же самое — зажатый пробел или средняя кнопка мыши"
          onClick={onToggleHand}
        >
          <HandRaisedIcon className={styles.icon} aria-hidden />
          <span className={styles.label}>Рука</span>
        </button>
      </div>

      <div className={styles.group}>
        <label
          className={styles.checkLabel}
          title="Привязка: при перетаскивании слой прилипает к краям и серединам холста и других слоёв"
        >
          <input
            type="checkbox"
            checked={snapping}
            onChange={(event) => onSnappingChange(event.target.checked)}
          />
          <span className={styles.snapLabel}>Привязка</span>
        </label>
        <button
          type="button"
          className={toggleButton(picking)}
          aria-pressed={picking}
          title="Пипетка: взять цвет с холста для выделенного текста или иконки. Включите и кликните по нужному месту"
          onClick={onTogglePicking}
        >
          <EyeDropperIcon className={styles.icon} aria-hidden />
          <span className={styles.label}>{picking ? 'Кликните по холсту…' : 'Пипетка'}</span>
        </button>
      </div>

      <div className={styles.group}>
        {hasTestPhoto ? (
          <>
            <span className={styles.hint}>Тестовое фото включено</span>
            <button
              type="button"
              className={styles.button}
              title="Убрать тестовое фото: на месте снимка снова видна заглушка"
              onClick={onClearTestPhoto}
            >
              Убрать фото
            </button>
          </>
        ) : (
          <label
            className={styles.button}
            title="Тестовое фото: загрузите любой снимок, чтобы проверить, как он смотрится в рамке. Файл используется только для превью и никуда не отправляется"
          >
            <PhotoIcon className={styles.icon} aria-hidden />
            <span className={styles.label}>Тестовое фото</span>
            <input
              type="file"
              accept="image/*"
              className={styles.hiddenInput}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) onSelectTestPhoto(file);
              }}
            />
          </label>
        )}
      </div>

      <button
        type="button"
        className={toggleButton(focusMode)}
        aria-pressed={focusMode}
        title={
          focusMode
            ? 'Выйти из полноэкранного режима: вернуть меню админки. То же самое — клавиша Esc'
            : 'Во весь экран: редактор занимает весь экран, без меню админки, — больше места под холст. То же самое — клавиша F'
        }
        onClick={onToggleFocus}
      >
        {focusMode ? (
          <>
            <XMarkIcon className={styles.icon} aria-hidden />
            <span className={styles.label}>Свернуть</span>
          </>
        ) : (
          <>
            <ArrowsPointingOutIcon className={styles.icon} aria-hidden />
            <span className={styles.label}>Во весь экран</span>
          </>
        )}
      </button>
    </div>
  );
}
