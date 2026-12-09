import {
  createEmptyDocument,
  createLayer,
  normalizeTemplateDocument,
} from '../document/template-document';
import type { TemplateLayer } from '../document/types';
import {
  LAYER_CLIPBOARD_KEY,
  layerClipboardName,
  pasteLayerIndex,
  pastedLayer,
  readLayerClipboard,
  writeLayerClipboard,
} from './layer-clipboard';

const SIZE = { width: 3024, height: 4032 };

function layer<K extends TemplateLayer['type']>(type: K, patch: Record<string, unknown> = {}) {
  return { ...createLayer(type, SIZE), ...patch } as Extract<TemplateLayer, { type: K }>;
}

beforeEach(() => window.localStorage.clear());

describe('буфер обмена слоем', () => {
  it('записанный слой читается обратно тем же — через хранилище, как из другой вкладки', () => {
    const picture = layer('picture', { src: '/uploads/photo-template/logo.png', name: 'Логотип' });

    const record = writeLayerClipboard(picture);

    expect(readLayerClipboard()).toEqual(record);
    expect(layerClipboardName(record)).toBe('Логотип');
  });

  it('пустой буфер, чужая и битая запись читаются как пустой буфер', () => {
    expect(readLayerClipboard()).toBeNull();

    window.localStorage.setItem(LAYER_CLIPBOARD_KEY, '{ не json');
    expect(readLayerClipboard()).toBeNull();

    window.localStorage.setItem(
      LAYER_CLIPBOARD_KEY,
      JSON.stringify({ format: 'someone-else/thing', layer: { type: 'text' } })
    );
    expect(readLayerClipboard()).toBeNull();
    expect(layerClipboardName(null)).toBe('');
  });

  it('вставляется копия с новым id, видимой и разблокированной, на прежнем месте', () => {
    const icon = layer('icon', {
      id: 'source-icon',
      iconId: 'phone',
      x: 331,
      y: 3892,
      width: 84,
      height: 89,
      visible: false,
      locked: true,
    });

    const pasted = pastedLayer(writeLayerClipboard(icon), SIZE);

    expect(pasted).toMatchObject({
      type: 'icon',
      name: 'Иконка',
      iconId: 'phone',
      x: 331,
      y: 3892,
      width: 84,
      height: 89,
      visible: true,
      locked: false,
    });
    expect(pasted?.id).not.toBe('source-icon');
  });

  it('место под фото не переносится: в шаблоне оно одно', () => {
    expect(pastedLayer(writeLayerClipboard(layer('photo')), SIZE)).toBeNull();
  });

  it('слой целиком за пределами холста встаёт в центр', () => {
    const text = layer('text', { x: 5000, y: -900, width: 400, height: 100 });

    expect(pastedLayer(writeLayerClipboard(text), SIZE)).toMatchObject({
      x: Math.round((SIZE.width - 400) / 2),
      y: Math.round((SIZE.height - 100) / 2),
    });
  });

  it('вставленный слой проходит нормализацию документа: с ним шаблон остаётся рабочим', () => {
    const pasted = pastedLayer(writeLayerClipboard(layer('shape')), SIZE);
    const document = {
      ...createEmptyDocument(SIZE),
      layers: [...createEmptyDocument(SIZE).layers, pasted],
    };

    expect(normalizeTemplateDocument(document)?.layers).toHaveLength(2);
  });
});

describe('pasteLayerIndex', () => {
  const empty = createEmptyDocument(SIZE);
  const layers = [...empty.layers, layer('shape', { id: 'plate' }), layer('text', { id: 'title' })];

  it('над выделенным слоем', () => {
    expect(pasteLayerIndex(layers, 'plate')).toBe(2);
    expect(pasteLayerIndex(layers, 'title')).toBe(3);
  });

  it('без выделения — наверх', () => {
    expect(pasteLayerIndex(layers, null)).toBe(3);
    expect(pasteLayerIndex(layers, 'gone')).toBe(3);
  });
});
