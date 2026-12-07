import { createEmptyDocument, createLayer } from '../document/template-document';
import type { ShapeLayer, TemplateDocument, TemplateLayer, TextLayer } from '../document/types';
import { buildScene } from './scene';

const SIZE = { width: 1000, height: 800 };

function layer<K extends TemplateLayer['type']>(type: K, patch: Partial<TemplateLayer> = {}) {
  return { ...createLayer(type, SIZE), ...patch } as Extract<TemplateLayer, { type: K }>;
}

function documentWith(layers: TemplateLayer[]): TemplateDocument {
  return {
    ...createEmptyDocument(SIZE),
    canvas: {
      ...SIZE,
      background: { type: 'gradient', from: '#000000', to: '#ffffff', angle: 90 },
    },
    layers,
  };
}

describe('buildScene', () => {
  it('фон, затем слои снизу вверх; невидимые и прозрачные слои пропускаются', () => {
    const document = documentWith([
      layer('photo', { id: 'photo' }),
      layer('shape', { id: 'hidden', visible: false }),
      layer('text', { id: 'ghost', opacity: 0 }),
      layer('shape', { id: 'plate' }),
      layer('icon', { id: 'dot' }),
    ]);

    expect(buildScene(document).map((op) => (op.op === 'layer' ? op.layer.id : op.op))).toEqual([
      'background',
      'photo',
      'plate',
      'dot',
    ]);
    expect(buildScene(document)[0]).toEqual({
      op: 'background',
      background: { type: 'gradient', from: '#000000', to: '#ffffff', angle: 90 },
    });
  });

  it('картинке передаются подложки слоёв непосредственно над ней', () => {
    const text = layer('text', {
      id: 'caption',
      x: 10,
      y: 10,
      width: 100,
      height: 50,
      backdrop: { type: 'match' },
    }) as TextLayer;
    const plate = layer('shape', {
      id: 'plate',
      x: 200,
      y: 200,
      width: 100,
      height: 50,
      backdrop: { type: 'color', color: '#123456' },
    }) as ShapeLayer;
    const document = documentWith([
      layer('photo', { id: 'photo' }),
      layer('picture', { id: 'bg', src: '/bg.png' }),
      text,
      plate,
      layer('picture', { id: 'logo', src: '/logo.png' }),
      layer('text', {
        id: 'top',
        x: 300,
        y: 300,
        width: 200,
        height: 80,
        backdrop: { type: 'match' },
      }),
    ]);

    const ops = buildScene(document);
    const backdropsOf = (id: string) =>
      ops.flatMap((op) => (op.op === 'layer' && op.layer.id === id ? op.backdrops : []));

    expect(backdropsOf('bg')).toEqual([
      { rect: { x: 10, y: 10, width: 100, height: 50 }, fill: 'match' },
      { rect: { x: 200, y: 200, width: 100, height: 50 }, fill: 'color', color: '#123456' },
    ]);
    // после следующей картинки подложки достаются ей, а не нижней
    expect(backdropsOf('logo')).toEqual([
      { rect: { x: 300, y: 300, width: 200, height: 80 }, fill: 'match' },
    ]);
  });

  it('в режиме вырезания место под фото становится прозрачным вместо снимка', () => {
    const document = documentWith([layer('photo', { id: 'photo' }), layer('shape', { id: 's' })]);

    const ops = buildScene(document, { erasePhoto: true });

    expect(ops[1]).toMatchObject({ op: 'erasePhoto', layer: { id: 'photo' } });
    expect(buildScene(document)[1]).toMatchObject({ op: 'layer', layer: { id: 'photo' } });
  });
});
