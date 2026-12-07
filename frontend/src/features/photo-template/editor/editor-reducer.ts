import type { TemplateDocument } from '../document/types';
import { type HistoryState, createHistory, pushHistory, redoHistory, undoHistory } from './history';

export interface EditorState {
  history: HistoryState<TemplateDocument>;
  /**
   * Правки незавершённого жеста (перетаскивание, растягивание, поворот).
   * В историю они попадают одним шагом — когда жест закончен.
   */
  live: TemplateDocument | null;
  selectedLayerId: string | null;
}

export type DocumentMutator = (document: TemplateDocument) => TemplateDocument;

export type EditorAction =
  /** Готовая правка — сразу записывается в историю */
  | { type: 'edit'; mutate: DocumentMutator }
  /** Правка внутри жеста: меняет документ, но в историю пока не попадает */
  | { type: 'live'; mutate: DocumentMutator }
  /** Жест закончен: накопленные правки становятся одной записью истории */
  | { type: 'commit' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'select'; id: string | null }
  /** Новая история — после сохранения или загрузки другого шаблона */
  | { type: 'reset'; document: TemplateDocument };

export function sameDocument(a: TemplateDocument, b: TemplateDocument): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function createEditorState(document: TemplateDocument): EditorState {
  return { history: createHistory(document), live: null, selectedLayerId: null };
}

export function currentDocument(state: EditorState): TemplateDocument {
  return state.live ?? state.history.entries[state.history.index];
}

function commitLive(state: EditorState): EditorState {
  if (!state.live) return state;
  return { ...state, history: pushHistory(state.history, state.live, sameDocument), live: null };
}

/** История не изменилась — возвращаем прежнее состояние, чтобы не перерисовывать редактор. */
function withHistory(state: EditorState, history: HistoryState<TemplateDocument>): EditorState {
  return history === state.history ? state : { ...state, history };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'edit': {
      // если жест не закрыли, закрываем: новая правка не должна прилипнуть к нему
      const base = commitLive(state);
      return {
        ...base,
        history: pushHistory(base.history, action.mutate(currentDocument(base)), sameDocument),
      };
    }
    case 'live':
      return { ...state, live: action.mutate(currentDocument(state)) };
    case 'commit':
      return commitLive(state);
    case 'undo': {
      // незавершённый жест сначала закрываем — тогда отмена возвращает к его началу
      const base = commitLive(state);
      return withHistory(base, undoHistory(base.history));
    }
    case 'redo': {
      const base = commitLive(state);
      return withHistory(base, redoHistory(base.history));
    }
    case 'select':
      return state.selectedLayerId === action.id ? state : { ...state, selectedLayerId: action.id };
    case 'reset':
      return {
        ...state,
        history: createHistory(action.document),
        live: null,
      };
    default:
      return state;
  }
}
