'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** Показаны ли боковые панели редактора; свёрнутые отдают место холсту */
export interface EditorPanels {
  left: boolean;
  right: boolean;
}

const STORAGE_KEY = 'photo-template-editor.panels';
/** Уже на такой ширине окна панели открываются поверх холста — по умолчанию они скрыты */
const DRAWER_VIEWPORT_MAX_WIDTH = 1180;
/** Панель слоёв по умолчанию открыта только на широких экранах */
const LEFT_PANEL_DEFAULT_MIN_WIDTH = 1360;

function readPanels(): EditorPanels {
  // на сервере окна нет: разметка панелей появляется только после загрузки шаблона
  if (typeof window === 'undefined') return { left: true, right: true };
  const defaults: EditorPanels = {
    left: window.innerWidth >= LEFT_PANEL_DEFAULT_MIN_WIDTH,
    right: window.innerWidth >= DRAWER_VIEWPORT_MAX_WIDTH,
  };
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? 'null'
    ) as Partial<EditorPanels> | null;
    if (typeof parsed?.left === 'boolean' && typeof parsed?.right === 'boolean') {
      return { left: parsed.left, right: parsed.right };
    }
  } catch {
    // хранилище недоступно или запись повреждена — берём значения по умолчанию
  }
  return defaults;
}

/**
 * Раскладка редактора: какие панели открыты и включён ли режим «во весь экран»
 * (редактор занимает весь экран, без меню админки). Выбор панелей запоминается между сеансами.
 */
export function useEditorWorkspace() {
  const [panels, setPanels] = useState<EditorPanels>(readPanels);
  const [focusMode, setFocusMode] = useState(false);

  // значения по умолчанию при открытии не записываем: на другом экране они свои
  const initialPanels = useRef(panels);
  useEffect(() => {
    if (panels === initialPanels.current) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(panels));
    } catch {
      // хранилище недоступно — свёрнутые панели останутся такими до перезагрузки
    }
  }, [panels]);

  const toggleLeftPanel = useCallback(() => {
    setPanels((prev) => ({ ...prev, left: !prev.left }));
  }, []);
  const toggleRightPanel = useCallback(() => {
    setPanels((prev) => ({ ...prev, right: !prev.right }));
  }, []);
  const toggleFocusMode = useCallback(() => setFocusMode((prev) => !prev), []);

  return {
    leftPanelOpen: panels.left,
    rightPanelOpen: panels.right,
    toggleLeftPanel,
    toggleRightPanel,
    focusMode,
    toggleFocusMode,
  };
}
