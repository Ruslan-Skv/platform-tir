import { createEmptyDocument, createLayer } from '../document/template-document';
import { normalizeTemplateDocument } from '../document/template-document';
import { documentFingerprint } from './document-fingerprint';

describe('documentFingerprint', () => {
  it('не зависит от порядка ключей', () => {
    const fromEditor = createEmptyDocument({ width: 1000, height: 1000 });
    const fromServer = normalizeTemplateDocument(JSON.parse(JSON.stringify(fromEditor)));

    expect(JSON.stringify(fromEditor)).not.toBe(JSON.stringify(fromServer));
    expect(documentFingerprint(fromEditor)).toBe(documentFingerprint(fromServer));
  });

  it('различает разные значения', () => {
    const document = createEmptyDocument({ width: 1000, height: 1000 });
    const edited = {
      ...document,
      layers: [{ ...document.layers[0], name: 'Снимок' }],
    };

    expect(documentFingerprint(edited)).not.toBe(documentFingerprint(document));
  });

  it('порядок элементов массива важен: слои рисуются снизу вверх', () => {
    const size = { width: 1000, height: 1000 };
    const layers = [createLayer('photo', size), createLayer('text', size)];

    expect(documentFingerprint(layers)).not.toBe(documentFingerprint([...layers].reverse()));
  });

  it('читает примитивы и пустые значения', () => {
    expect(documentFingerprint(null)).toBe('null');
    expect(documentFingerprint('текст')).toBe('"текст"');
    expect(documentFingerprint(12)).toBe('12');
    expect(documentFingerprint(undefined)).toBe('null');
  });
});
