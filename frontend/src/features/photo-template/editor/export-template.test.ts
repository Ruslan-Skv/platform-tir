import { createEmptyDocument, createLayer } from '../document/template-document';
import type { TemplateDocument } from '../document/types';
import type { TemplateFont } from '../lib/photo-template.types';
import {
  TEMPLATE_FILE_FORMAT,
  collectDocumentFonts,
  collectDocumentImages,
  parseTemplateExport,
  replaceDocumentImages,
} from './export-template';

const SIZE = { width: 1000, height: 1000 };

function documentWithImages(): TemplateDocument {
  return {
    ...createEmptyDocument(SIZE),
    canvas: {
      ...SIZE,
      background: { type: 'image', src: '/uploads/bg.png', fit: 'cover' },
    },
    layers: [
      createLayer('photo', SIZE),
      { ...createLayer('picture', SIZE), src: '/uploads/logo.png' },
      { ...createLayer('picture', SIZE), src: '/uploads/logo.png' },
    ],
  };
}

const font = (
  id: string,
  family: string,
  weight: number,
  style: 'normal' | 'italic'
): TemplateFont => ({
  id,
  family,
  weight,
  style,
  url: `/uploads/${id}.woff2`,
  fileName: `${id}.woff2`,
});

describe('collectDocumentImages', () => {
  it('собирает адреса картинок слоя и фона без повторов', () => {
    expect(collectDocumentImages(documentWithImages())).toEqual([
      '/uploads/bg.png',
      '/uploads/logo.png',
    ]);
  });

  it('у документа без картинок список пуст', () => {
    expect(collectDocumentImages(createEmptyDocument(SIZE))).toEqual([]);
  });
});

describe('replaceDocumentImages', () => {
  it('заменяет адреса по карте и оставляет нетронутые', () => {
    const next = replaceDocumentImages(
      documentWithImages(),
      new Map([['/uploads/logo.png', '/uploads/new-logo.png']])
    );

    expect(next.canvas.background).toEqual({ type: 'image', src: '/uploads/bg.png', fit: 'cover' });
    expect(next.layers.map((layer) => (layer.type === 'picture' ? layer.src : layer.type))).toEqual(
      ['photo', '/uploads/new-logo.png', '/uploads/new-logo.png']
    );
  });
});

describe('collectDocumentFonts', () => {
  const files = [
    font('preset:montserrat-400', 'Montserrat', 400, 'normal'),
    font('uploaded-roboto', 'Roboto', 700, 'normal'),
    font('uploaded-caveat', 'Caveat', 400, 'italic'),
  ];

  it('берёт только загруженные шрифты, на которые ссылаются текстовые слои', () => {
    const text = (fontFamily: string, fontWeight: number, italic: boolean) => ({
      ...createLayer('text', SIZE),
      fontFamily,
      fontWeight,
      italic,
    });
    const document: TemplateDocument = {
      ...createEmptyDocument(SIZE),
      layers: [
        createLayer('photo', SIZE),
        text('Play', 400, false),
        text('Montserrat', 400, false),
        text('Roboto', 700, false),
        text('Caveat', 400, true),
        text('Roboto', 400, false),
      ],
    };

    expect(collectDocumentFonts(document, files).map((item) => item.id)).toEqual([
      'uploaded-roboto',
      'uploaded-caveat',
    ]);
  });
});

describe('parseTemplateExport', () => {
  const buildFile = () => ({
    format: TEMPLATE_FILE_FORMAT,
    version: 1,
    name: 'Мой шаблон',
    exportedAt: '2026-12-07T00:00:00.000Z',
    document: documentWithImages(),
    assets: {
      '/uploads/bg.png': 'data:image/png;base64,bG9nbw==',
      '/uploads/logo.png': 'data:image/png;base64,bG9nbw==',
    },
    fonts: [
      {
        family: 'Roboto',
        weight: 700,
        style: 'normal',
        fileName: 'roboto.woff2',
        data: 'data:font/woff2;base64,bG9nbw==',
      },
    ],
  });

  it('читает корректный файл', () => {
    const parsed = parseTemplateExport(JSON.stringify(buildFile()));

    expect(parsed.name).toBe('Мой шаблон');
    expect(parsed.document.canvas.background).toEqual({
      type: 'image',
      src: '/uploads/bg.png',
      fit: 'cover',
    });
    expect(Object.keys(parsed.assets)).toEqual(['/uploads/bg.png', '/uploads/logo.png']);
    expect(parsed.fonts).toHaveLength(1);
  });

  it('не JSON — понятная ошибка', () => {
    expect(() => parseTemplateExport('{ не json')).toThrow('не файл шаблона');
  });

  it('чужой формат отвергается', () => {
    expect(() => parseTemplateExport(JSON.stringify({ format: 'other', assets: {} }))).toThrow(
      'Это не файл шаблона фото'
    );
  });

  it('файл без вложенных картинок для документа отвергается', () => {
    const file = buildFile();
    delete file.assets['/uploads/logo.png'];
    expect(() => parseTemplateExport(JSON.stringify(file))).toThrow('В файле нет картинки');
  });

  it('битые записи шрифтов пропускаются', () => {
    const file = buildFile();
    const broken = JSON.stringify({
      ...file,
      fonts: [{ family: 'Roboto', data: 'не data URL' }, 'мусор', null],
    });
    expect(parseTemplateExport(broken).fonts).toEqual([]);
  });

  it('документ файла нормализуется', () => {
    const file = buildFile();
    const raw = JSON.stringify({ ...file, name: '  ', version: 'x' });
    const parsed = parseTemplateExport(raw);

    expect(parsed.name).toBe('Шаблон');
    expect(parsed.version).toBe(1);
    expect(parsed.document.version).toBe(2);
  });
});
