import { createEmptyDocument, createLayer } from '../document/template-document';
import type { TemplateDocument } from '../document/types';
import type { TemplateFont } from '../lib/photo-template.types';
import {
  TEMPLATE_FILE_FORMAT,
  collectDocumentFonts,
  collectDocumentImages,
  dataUrlToFile,
  importTemplateExport,
  parseDataUrl,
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

/** Готовый файл шаблона: две картинки (фон и логотип) и один загруженный шрифт. */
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

describe('parseTemplateExport', () => {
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

describe('импорт файла шаблона', () => {
  // на проде политика безопасности страницы запрещает fetch по адресам data: — там он падает
  const withoutFetchToData = async (run: () => Promise<void>) => {
    const original = globalThis.fetch;
    globalThis.fetch = ((input: RequestInfo | URL) =>
      String(input).startsWith('data:')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : original(input)) as typeof fetch;
    try {
      await run();
    } finally {
      globalThis.fetch = original;
    }
  };

  it('читает вложенный файл напрямую, без запроса по data:-адресу', async () => {
    await withoutFetchToData(async () => {
      const file = await dataUrlToFile('data:image/png;base64,bG9nbw==', 'logo.png');
      expect(file.name).toBe('logo.png');
      expect(file.type).toBe('image/png');
      expect(file.size).toBe(4);
    });
  });

  it('переносит картинки и шрифт на сервер, когда fetch по data:… запрещён', async () => {
    await withoutFetchToData(async () => {
      const uploaded: string[] = [];
      const addFont = jest.fn();
      const document = await importTemplateExport(
        parseTemplateExport(JSON.stringify(buildFile())),
        {
          uploadAsset: async (file) => {
            uploaded.push(`${file.name} ${file.type} ${file.size}`);
            return { url: `/uploads/new/${file.name}` };
          },
          hasFont: () => false,
          addFont,
        }
      );

      expect(uploaded).toEqual([
        'bg.png image/png 4',
        'logo.png image/png 4',
        'roboto.woff2 font/woff2 4',
      ]);
      expect(addFont).toHaveBeenCalledWith({
        family: 'Roboto',
        weight: 700,
        style: 'normal',
        url: '/uploads/new/roboto.woff2',
        fileName: 'roboto.woff2',
      });
      expect(document.canvas.background).toEqual({
        type: 'image',
        src: '/uploads/new/bg.png',
        fit: 'cover',
      });
      expect(document.layers[1]).toMatchObject({ type: 'picture', src: '/uploads/new/logo.png' });
    });
  });

  it('параметры типа не попадают в MIME, байты — как в записи', () => {
    const parsed = parseDataUrl('data:image/svg+xml;charset=utf-8;base64,PHN2Zz48L3N2Zz4=');
    expect(parsed?.type).toBe('image/svg+xml');
    expect(String.fromCharCode(...(parsed?.bytes ?? []))).toBe('<svg></svg>');
  });

  it('повреждённый вложенный файл — понятная ошибка, а не падение', async () => {
    await expect(dataUrlToFile('не data URL', 'logo.png')).rejects.toThrow(
      'Файл шаблона повреждён: не читается вложенный файл «logo.png»'
    );
    expect(parseDataUrl('data:image/png;base64,не base64')).toBeNull();
  });
});
