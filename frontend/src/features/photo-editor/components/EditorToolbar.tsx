'use client';

import {
  AdjustmentsHorizontalIcon,
  ArrowsPointingOutIcon,
  ChatBubbleBottomCenterTextIcon,
  EyeSlashIcon,
  HandRaisedIcon,
  PhotoIcon,
  QueueListIcon,
  RectangleGroupIcon,
  ScissorsIcon,
  SparklesIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

import type { ComponentType } from 'react';

import type { PhotoEditorTool, PhotoPreviewMode } from '../model/photo-edit.types';
import styles from './EditorToolbar.module.css';
import type { PhotoFrameSource } from './FramedPreview';

const TOOLS: readonly {
  id: PhotoEditorTool;
  label: string;
  title: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}[] = [
  {
    id: 'crop',
    label: 'Кадр',
    title: 'Кадр и геометрия: обрезка, поворот, отражение, выравнивание горизонта',
    icon: ScissorsIcon,
  },
  {
    id: 'tone',
    label: 'Тон',
    title: 'Свет, цвет и фильтры: экспозиция, контраст, насыщенность, резкость, пресеты',
    icon: SparklesIcon,
  },
  {
    id: 'overlays',
    label: 'Надписи',
    title: 'Надписи и логотип: текст или картинка поверх снимка',
    icon: ChatBubbleBottomCenterTextIcon,
  },
  {
    id: 'blur',
    label: 'Размытие',
    title: 'Размытие участков кистью: лица, номера, чужие вещи',
    icon: EyeSlashIcon,
  },
];

export interface EditorToolbarProps {
  /** Снимков нет — инструменты выключены */
  disabled: boolean;
  tool: PhotoEditorTool;
  onToolChange: (tool: PhotoEditorTool) => void;
  previewMode: PhotoPreviewMode;
  onPreviewModeChange: (mode: PhotoPreviewMode) => void;
  frames: readonly PhotoFrameSource[];
  frameId: string | null;
  onFrameChange: (id: string) => void;
  filmstripOpen: boolean;
  onToggleFilmstrip: () => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
  handTool: boolean;
  onToggleHand: () => void;
  /** true — режим «во весь экран» недоступен (редактор и так открыт в отдельном окне) */
  hideFocus?: boolean;
  focusMode?: boolean;
  onToggleFocus?: () => void;
}

function ToolButton({
  active,
  disabled,
  title,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  label: string;
}) {
  return (
    <button
      type="button"
      className={[styles.button, active ? styles.buttonActive : ''].filter(Boolean).join(' ')}
      aria-pressed={active}
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      <Icon className={styles.icon} aria-hidden />
      <span className={styles.label}>{label}</span>
    </button>
  );
}

/** Инструменты над рабочим полем: инструмент, показ превью, рамка, панели, рука и весь экран. */
export function EditorToolbar({
  disabled,
  tool,
  onToolChange,
  previewMode,
  onPreviewModeChange,
  frames,
  frameId,
  onFrameChange,
  filmstripOpen,
  onToggleFilmstrip,
  panelOpen,
  onTogglePanel,
  handTool,
  onToggleHand,
  hideFocus = false,
  focusMode = false,
  onToggleFocus,
}: EditorToolbarProps) {
  const toggle = (active: boolean): string =>
    [styles.button, active ? styles.buttonActive : ''].filter(Boolean).join(' ');
  const hasFrames = !disabled && frames.length > 0;

  return (
    <div className={styles.toolbar}>
      <div className={styles.group} role="group" aria-label="Инструмент">
        {TOOLS.map((item) => (
          <ToolButton
            key={item.id}
            active={tool === item.id}
            disabled={disabled}
            title={item.title}
            icon={item.icon}
            label={item.label}
            onClick={() => onToolChange(item.id)}
          />
        ))}
      </div>

      <div className={styles.group} role="group" aria-label="Показ рабочего поля">
        <button
          type="button"
          className={toggle(previewMode === 'photo')}
          aria-pressed={previewMode === 'photo'}
          disabled={disabled}
          title="Показать обработанный снимок целиком — как он скачивается"
          onClick={() => onPreviewModeChange('photo')}
        >
          <PhotoIcon className={styles.icon} aria-hidden />
          <span className={styles.label}>Фото</span>
        </button>
        <button
          type="button"
          className={toggle(previewMode === 'framed')}
          aria-pressed={previewMode === 'framed'}
          disabled={!hasFrames}
          title={
            frames.length === 0
              ? 'В рамке: показать снимок в шаблоне рамки. Нет ни одного включённого шаблона'
              : 'В рамке: показать снимок внутри шаблона рамки — как он уйдёт в проект'
          }
          onClick={() => onPreviewModeChange('framed')}
        >
          <RectangleGroupIcon className={styles.icon} aria-hidden />
          <span className={styles.label}>В рамке</span>
        </button>
        {previewMode === 'framed' && hasFrames && (
          <select
            className={styles.select}
            value={frameId ?? ''}
            title="Рамка для показа и отправки в проект. Снимок встанет в место под фото этого шаблона"
            aria-label="Рамка"
            onChange={(event) => onFrameChange(event.target.value)}
          >
            {frames.map((frame) => (
              <option key={frame.id ?? frame.name} value={frame.id ?? ''}>
                {frame.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div
        className={`${styles.group} ${styles.groupRight}`}
        role="group"
        aria-label="Панели и навигация"
      >
        <button
          type="button"
          className={toggle(filmstripOpen)}
          aria-pressed={filmstripOpen}
          title="Показать или скрыть ленту фото слева: снимки серии. Свёрнутая лента отдаёт место рабочему полю"
          onClick={onToggleFilmstrip}
        >
          <QueueListIcon className={styles.icon} aria-hidden />
          <span className={styles.label}>Фото</span>
        </button>
        <button
          type="button"
          className={toggle(panelOpen)}
          aria-pressed={panelOpen}
          title="Показать или скрыть панель инструмента справа: настройки кадра, тона, надписей или размытия"
          onClick={onTogglePanel}
        >
          <AdjustmentsHorizontalIcon className={styles.icon} aria-hidden />
          <span className={styles.label}>Инструменты</span>
        </button>
        <button
          type="button"
          className={toggle(handTool)}
          aria-pressed={handTool}
          title="Рука: перетаскивание двигает само рабочее поле. То же самое — зажатый пробел или средняя кнопка мыши"
          onClick={onToggleHand}
        >
          <HandRaisedIcon className={styles.icon} aria-hidden />
          <span className={styles.label}>Рука</span>
        </button>
        {!hideFocus && (
          <button
            type="button"
            className={toggle(focusMode)}
            aria-pressed={focusMode}
            title={
              focusMode
                ? 'Выйти из полноэкранного режима: вернуть меню админки. То же самое — клавиша Esc'
                : 'Во весь экран: редактор занимает весь экран, без меню админки. То же самое — клавиша F'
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
        )}
      </div>
    </div>
  );
}
