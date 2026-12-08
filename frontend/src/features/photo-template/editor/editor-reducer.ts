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
  /**
   * Правка поверх последней записи истории — печать в поле и движение ползунка идут
   * подряд мелкими шагами и должны отменяться одним шагом
   */
  | { type: 'replace'; mutate: DocumentMutator }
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
    case 'replace': {
      // склеивать можно только с готовым шагом — незакрытый жест сначала закрываем
      const base = commitLive(state);
      const { entries, index } = base.history;
      const current = entries[index];
      const next = action.mutate(current);
      if (sameDocument(current, next)) return base;
      // правка вернула то, что было до склеиваемого шага, — сам шаг больше не нужен
      if (index > 0 && sameDocument(entries[index - 1], next)) {
        return { ...base, history: { entries: entries.slice(0, index), index: index - 1 } };
      }
      // ветку повтора отбрасываем, как у любой новой правки
      return { ...base, history: { entries: [...entries.slice(0, index), next], index } };
    }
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
