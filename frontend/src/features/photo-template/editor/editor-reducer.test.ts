import { createEmptyDocument, createLayer } from '../document/template-document';
import type { TemplateDocument, TemplateLayer } from '../document/types';
import {
  type DocumentMutator,
  type EditorState,
  createEditorState,
  currentDocument,
  editorReducer,
} from './editor-reducer';

function withLayers(...layers: TemplateLayer[]): TemplateDocument {
  return { ...createEmptyDocument({ width: 1000, height: 1000 }), layers };
}

const layerA = { ...createLayer('shape', { width: 1000, height: 1000 }), id: 'a', name: 'A' };
const layerB = { ...createLayer('shape', { width: 1000, height: 1000 }), id: 'b', name: 'B' };

const rename =
  (id: string, name: string): DocumentMutator =>
  (document) => ({
    ...document,
    layers: document.layers.map((layer) => (layer.id === id ? { ...layer, name } : layer)),
  });

function layerNames(state: EditorState): string[] {
  return state.history.entries.map(
    (entry) => entry.layers.find((layer) => layer.id === 'a')?.name ?? ''
  );
}

describe('editorReducer', () => {
  it('готовая правка попадает в историю отдельной записью', () => {
    const initial = createEditorState(withLayers(layerA, layerB));
    const next = editorReducer(initial, { type: 'edit', mutate: rename('a', 'A1') });
    const last = editorReducer(next, { type: 'edit', mutate: rename('a', 'A2') });

    expect(layerNames(last)).toEqual(['A', 'A1', 'A2']);
    expect(last.live).toBeNull();
    expect(last.history.index).toBe(2);
  });

  it('правки одного жеста накапливаются без записи в историю и попадают туда одним шагом', () => {
    const initial = createEditorState(withLayers(layerA));

    const drag1 = editorReducer(initial, { type: 'live', mutate: rename('a', 'шаг 1') });
    const drag2 = editorReducer(drag1, { type: 'live', mutate: rename('a', 'шаг 2') });
    expect(currentDocument(drag2).layers[0].name).toBe('шаг 2');
    expect(drag2.history.entries).toHaveLength(1);

    const committed = editorReducer(drag2, { type: 'commit' });
    expect(committed.live).toBeNull();
    expect(committed.history.entries).toHaveLength(2);
    expect(currentDocument(committed).layers[0].name).toBe('шаг 2');
  });

  it('пустой жест (документ не изменился) не создаёт лишнюю запись', () => {
    const initial = createEditorState(withLayers(layerA));
    const same = editorReducer(initial, { type: 'live', mutate: (document) => ({ ...document }) });
    const committed = editorReducer(same, { type: 'commit' });
    expect(committed.history.entries).toHaveLength(1);
  });

  it('склеиваемая правка заменяет последнюю запись истории, а не добавляет новую', () => {
    const initial = createEditorState(withLayers(layerA));
    const typed1 = editorReducer(initial, { type: 'edit', mutate: rename('a', 'т') });
    const typed2 = editorReducer(typed1, { type: 'replace', mutate: rename('a', 'те') });
    const typed3 = editorReducer(typed2, { type: 'replace', mutate: rename('a', 'тек') });

    expect(layerNames(typed3)).toEqual(['A', 'тек']);
    expect(typed3.history.index).toBe(1);
    expect(currentDocument(editorReducer(typed3, { type: 'undo' })).layers[0].name).toBe('A');
  });

  it('склеиваемая правка после отмены отбрасывает ветку повтора, как и новая правка', () => {
    const initial = createEditorState(withLayers(layerA));
    const edited = editorReducer(initial, { type: 'edit', mutate: rename('a', 'A1') });
    const undone = editorReducer(edited, { type: 'undo' });
    const replaced = editorReducer(undone, { type: 'replace', mutate: rename('a', 'A2') });

    expect(layerNames(replaced)).toEqual(['A2']);
    expect(replaced.history.index).toBe(0);
    expect(editorReducer(replaced, { type: 'redo' })).toBe(replaced);
  });

  it('склеиваемая правка, вернувшая прежнее значение, убирает ставший лишним шаг', () => {
    const initial = createEditorState(withLayers(layerA));
    const edited = editorReducer(initial, { type: 'edit', mutate: rename('a', 'A1') });
    const reverted = editorReducer(edited, { type: 'replace', mutate: rename('a', 'A') });

    expect(layerNames(reverted)).toEqual(['A']);
    expect(reverted.history.index).toBe(0);
  });

  it('склеиваемая правка поверх незавершённого жеста сначала закрывает жест', () => {
    const initial = createEditorState(withLayers(layerA));
    const dragging = editorReducer(initial, { type: 'live', mutate: rename('a', 'тянем') });
    const replaced = editorReducer(dragging, { type: 'replace', mutate: rename('a', 'отпустили') });

    expect(replaced.live).toBeNull();
    expect(layerNames(replaced)).toEqual(['A', 'отпустили']);
  });

  it('склеиваемая правка, ничего не меняющая, не трогает историю', () => {
    const initial = createEditorState(withLayers(layerA));
    const edited = editorReducer(initial, { type: 'edit', mutate: rename('a', 'A1') });
    expect(editorReducer(edited, { type: 'replace', mutate: rename('a', 'A1') })).toBe(edited);
  });

  it('отмена и повтор ходят по записям истории', () => {
    const initial = createEditorState(withLayers(layerA));
    const edited = editorReducer(initial, { type: 'edit', mutate: rename('a', 'A1') });

    const undone = editorReducer(edited, { type: 'undo' });
    expect(currentDocument(undone).layers[0].name).toBe('A');

    const redone = editorReducer(undone, { type: 'redo' });
    expect(currentDocument(redone).layers[0].name).toBe('A1');

    expect(editorReducer(initial, { type: 'undo' })).toBe(initial);
  });

  it('отмена в середине жеста закрывает жест и возвращает документ к началу жеста', () => {
    const initial = createEditorState(withLayers(layerA));
    const edited = editorReducer(initial, { type: 'edit', mutate: rename('a', 'A1') });
    const dragging = editorReducer(edited, { type: 'live', mutate: rename('a', 'тянем') });

    const undone = editorReducer(dragging, { type: 'undo' });
    expect(undone.live).toBeNull();
    expect(currentDocument(undone).layers[0].name).toBe('A1');
    expect(currentDocument(editorReducer(undone, { type: 'redo' })).layers[0].name).toBe('тянем');
  });

  it('правка поверх незавершённого жеста сначала закрывает жест', () => {
    const initial = createEditorState(withLayers(layerA, layerB));
    const dragging = editorReducer(initial, { type: 'live', mutate: rename('a', 'сдвинули') });
    const edited = editorReducer(dragging, { type: 'edit', mutate: rename('b', 'B1') });

    expect(edited.history.entries).toHaveLength(3);
    expect(layerNames(edited)).toEqual(['A', 'сдвинули', 'сдвинули']);
    expect(currentDocument(edited).layers[1].name).toBe('B1');
  });

  it('новая правка после отмены отбрасывает ветку повтора', () => {
    const initial = createEditorState(withLayers(layerA));
    const edited = editorReducer(initial, { type: 'edit', mutate: rename('a', 'A1') });
    const undone = editorReducer(edited, { type: 'undo' });
    const other = editorReducer(undone, { type: 'edit', mutate: rename('a', 'другое') });

    expect(layerNames(other)).toEqual(['A', 'другое']);
    expect(editorReducer(other, { type: 'redo' })).toBe(other);
  });

  it('выделение меняется, документ и история — нет', () => {
    const initial = createEditorState(withLayers(layerA));
    const selected = editorReducer(initial, { type: 'select', id: 'a' });
    expect(selected.selectedLayerId).toBe('a');
    expect(selected.history).toBe(initial.history);
    expect(editorReducer(selected, { type: 'select', id: 'a' })).toBe(selected);
  });

  it('reset начинает историю заново с новым документом', () => {
    const initial = createEditorState(withLayers(layerA));
    const edited = editorReducer(initial, { type: 'edit', mutate: rename('a', 'A1') });
    const reset = editorReducer(edited, {
      type: 'reset',
      document: withLayers(layerB),
    });

    expect(reset.history.entries).toHaveLength(1);
    expect(reset.history.index).toBe(0);
    expect(reset.live).toBeNull();
    expect(currentDocument(reset).layers[0].id).toBe('b');
  });
});
