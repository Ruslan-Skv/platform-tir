'use client';

import { type ReactNode } from 'react';

import type { PhotoEditorTool } from '../model/photo-edit.types';
import styles from './ToolPanel.module.css';
import ui from './editor-ui.module.css';

const TITLES: Record<PhotoEditorTool, string> = {
  crop: 'Кадр и геометрия',
  tone: 'Свет, цвет и фильтры',
  overlays: 'Надписи и логотип',
  blur: 'Размытие участков',
};

export interface ToolPanelProps {
  tool: PhotoEditorTool;
  /** Снимок загружен — показываются настройки инструмента */
  hasPhoto: boolean;
  /** Снимка нет — что показать вместо настроек */
  empty: ReactNode;
  children: ReactNode;
}

/** Панель инструмента справа от рабочего поля: настройки выбранного инструмента. */
export function ToolPanel({ tool, hasPhoto, empty, children }: ToolPanelProps) {
  return (
    <aside className={`${ui.panel} ${styles.panel}`} aria-label="Инструменты">
      <header className={styles.header}>
        <h3 className={styles.title}>{TITLES[tool]}</h3>
      </header>
      <div className={styles.scroll}>{hasPhoto ? children : empty}</div>
    </aside>
  );
}
