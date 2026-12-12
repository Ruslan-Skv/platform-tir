import type { ContractEstimatePreset } from '@/shared/api/admin-contract-document-packages';

import {
  alignEstimateSectionsToSnapshot,
  buildEstimateDocPrintEmbedHtml,
  buildEstimateSectionsFromPresetIds,
} from './packageEstimateDocPrintEmbedHtml';

const ROOM_NAMES = ['Гостиная', 'Спальня', 'Кухня'];

const CATEGORY_DEFS = [
  { slug: 'poly', name: 'Работы по полам' },
  { slug: 'maljarnye', name: 'Малярные работы' },
  { slug: 'steny', name: 'Стены' },
];

/**
 * Комплексный расчёт: 3 категории × 3 помещения = 9 помещений в объединённом снимке
 * (как при сохранении из воркспейса: снимки категорий склеиваются по порядку slug'ов).
 */
function multiCategoryPreset(estimateWorkScopeKeys?: string[]): ContractEstimatePreset {
  const rooms = CATEGORY_DEFS.flatMap((cat) =>
    ROOM_NAMES.map((roomName) => ({
      name: roomName,
      total: 100,
      lines: [
        { name: `${cat.name}: ${roomName}`, unit: 'м²', quantity: 1, price: 100, amount: 100 },
      ],
    }))
  );
  const categories = CATEGORY_DEFS.map((cat) => ({
    slug: cat.slug,
    name: cat.name,
    roomCount: ROOM_NAMES.length,
    total: 300,
  }));
  const calculatorDraft = JSON.stringify({
    v: 1,
    activeCalcId: '',
    calcs: [],
    __adminMultiCategory: { slugs: CATEGORY_DEFS.map((c) => c.slug), categories },
  });
  return {
    id: 'est_split',
    title: 'Трёшка (ремонт)',
    categorySlug: 'poly',
    categoryName: 'Комплексный расчёт: Работы по полам, Малярные работы, Стены',
    calculatorDraft,
    snapshot: { total: 900, rooms },
    ...(estimateWorkScopeKeys ? { estimateWorkScopeKeys } : {}),
  } as ContractEstimatePreset;
}

describe('buildEstimateSectionsFromPresetIds: комплексный расчёт', () => {
  it('без границ работ режет снимок по категориям позиционно (3 категории × 3 помещения)', () => {
    const preset = multiCategoryPreset();
    const sections = buildEstimateSectionsFromPresetIds([preset.id], [preset], []);
    expect(sections.map((s) => s.categoryName)).toEqual(CATEGORY_DEFS.map((c) => c.name));
    expect(sections.map((s) => s.rooms.length)).toEqual([3, 3, 3]);
    expect(sections[0].rooms.map((r) => r.name)).toEqual(ROOM_NAMES);
  });

  it('после фильтра границ работ помещения попадают в свои категории по исходным индексам', () => {
    // В договор выбрана только «Гостиная» из каждой категории: ключи wsl:<индекс помещения>:<индекс строки>.
    const scopeKeys = ['wsl:0:0', 'wsl:3:0', 'wsl:6:0'];
    const preset = multiCategoryPreset(scopeKeys);
    const sections = buildEstimateSectionsFromPresetIds([preset.id], [preset], []);

    expect(sections.map((s) => s.categoryName)).toEqual(CATEGORY_DEFS.map((c) => c.name));
    expect(sections.map((s) => s.rooms.length)).toEqual([1, 1, 1]);
    for (const section of sections) {
      expect(section.rooms[0].name).toBe('Гостиная');
    }
    // Помещение каждой категории — именно её строка, а не строки первой категории.
    expect(sections.map((s) => s.rooms[0].lines[0].name)).toEqual(
      CATEGORY_DEFS.map((c) => `${c.name}: Гостиная`)
    );
  });

  it('после фильтра остаются только категории с выбранными помещениями', () => {
    // «Гостиная» только в «Малярных работах» (индекс помещения 3) и «Стенах» (индекс 6).
    const preset = multiCategoryPreset(['wsl:3:0', 'wsl:6:0']);
    const sections = buildEstimateSectionsFromPresetIds([preset.id], [preset], []);
    expect(sections.map((s) => s.categoryName)).toEqual(['Малярные работы', 'Стены']);
    expect(sections.every((s) => s.rooms.length === 1)).toBe(true);
  });
});

describe('buildEstimateDocPrintEmbedHtml: вариант отображения', () => {
  const embedOptions = (groupMode: 'byRooms' | 'byCategories') => {
    const preset = multiCategoryPreset();
    return {
      sections: buildEstimateSectionsFromPresetIds([preset.id], [preset], []),
      snapshot: preset.snapshot!,
      directorName: 'Иванов И.И.',
      customerFullName: 'Петров П.П.',
      includeFooter: false,
      groupMode,
    };
  };

  it('по умолчанию (по категориям): секции «Категория работ», итоги по категориям', () => {
    const html = buildEstimateDocPrintEmbedHtml(embedOptions('byCategories'));
    expect(html).toContain('Категория работ: <strong>Работы по полам</strong>');
    expect(html).toContain('Итоги по категориям');
    expect(html).not.toContain('Итоги по помещениям');
    // 3 категории × 3 помещения — нумерация помещений внутри категории.
    expect(html.match(/<span>1\. Гостиная<\/span>/g)?.length).toBe(3);
    // Вторичный уровень (помещения) — без жирного: класс-модификатор на заголовках.
    expect(html).toContain('estimateA4RoomHeader estimateA4SecondaryRoomHeader');
  });

  it('первично по помещениям: секции «Помещение», внутри — категории, итоги по помещениям', () => {
    const html = buildEstimateDocPrintEmbedHtml(embedOptions('byRooms'));
    expect(html).toContain('Помещение: <strong>Гостиная</strong>');
    expect(html).toContain('Категорий: 3');
    // Вторичный уровень (категории) — номер и название категории, как помещения в режиме по категориям.
    expect(html).toContain('<span>1. Работы по полам</span>');
    expect(html).not.toContain('Категория работ');
    expect(html).toContain('Итоги по помещениям');
    expect(html).not.toContain('Итоги по категориям');
    // Вторичный уровень (категории) — без жирного.
    expect(html).toContain('estimateA4RoomHeader estimateA4SecondaryRoomHeader');
    // Итог помещения — сумма трёх категорий по 100.
    expect(html).toContain('<span>Гостиная</span><strong>300 руб.</strong>');
  });
});

describe('buildEstimateDocPrintEmbedHtml: строки из сохранённого снимка пакета', () => {
  /** Расчёт изменили после прикрепления: те же помещения, но цена и сумма выросли. */
  function presetWithLinePrice(linePrice: number): ContractEstimatePreset {
    const preset = multiCategoryPreset();
    return {
      ...preset,
      snapshot: {
        total: 900,
        rooms: preset.snapshot!.rooms.map((room) => ({
          ...room,
          total: linePrice,
          lines: room.lines.map((line) => ({
            ...line,
            price: linePrice,
            amount: linePrice,
          })),
        })),
      },
    };
  }

  const embedOptions = (
    preset: ContractEstimatePreset,
    snapshot: NonNullable<ContractEstimatePreset['snapshot']>
  ) => ({
    sections: buildEstimateSectionsFromPresetIds([preset.id], [preset], []),
    snapshot,
    directorName: 'Иванов И.И.',
    customerFullName: 'Петров П.П.',
    includeFooter: false,
  });

  it('цены и суммы — из снимка пакета, а не из актуального состояния расчёта', () => {
    const html = buildEstimateDocPrintEmbedHtml(
      embedOptions(presetWithLinePrice(150), multiCategoryPreset().snapshot!)
    );
    expect(html).toContain('<td>100</td>');
    expect(html).not.toContain('150');
    // Разбивка по категориям при совпадающей структуре сохраняется.
    expect(html).toContain('Категория работ: <strong>Работы по полам</strong>');
  });

  it('при несовпадающей структуре расчёта печатается один раздел из снимка', () => {
    const edited = multiCategoryPreset();
    edited.snapshot = {
      total: 600,
      rooms: edited.snapshot!.rooms.slice(0, 6),
    };
    const html = buildEstimateDocPrintEmbedHtml(
      embedOptions(edited, multiCategoryPreset().snapshot!)
    );
    // Все 9 помещений снимка на месте.
    expect(html.match(/estimateA4Room"/g)?.length).toBe(9);
    // Один раздел из снимка — разбивка по категориям расчёта не используется.
    expect(html.match(/Категория работ: <strong>/g)?.length).toBe(1);
    expect(html).toContain('Категория работ: <strong>—</strong>');
    expect(html).not.toContain('Категория работ: <strong>Работы по полам</strong>');
  });

  describe('alignEstimateSectionsToSnapshot', () => {
    it('при совпадающей структуре возвращает категории с помещениями снимка', () => {
      const preset = multiCategoryPreset();
      const sections = buildEstimateSectionsFromPresetIds([preset.id], [preset], []);
      const snapshot = multiCategoryPreset().snapshot!;

      const aligned = alignEstimateSectionsToSnapshot(sections, snapshot);
      expect(aligned.map((s) => s.categoryName)).toEqual(CATEGORY_DEFS.map((c) => c.name));
      // Помещения — объекты снимка, а не расчёта.
      expect(aligned.flatMap((s) => s.rooms).every((room) => snapshot.rooms.includes(room))).toBe(
        true
      );
    });

    it('другое число помещений или позиций — пусто', () => {
      const preset = multiCategoryPreset();
      const sections = buildEstimateSectionsFromPresetIds([preset.id], [preset], []);
      const snapshot = multiCategoryPreset().snapshot!;

      expect(alignEstimateSectionsToSnapshot(sections, { rooms: snapshot.rooms.slice(1) })).toEqual(
        []
      );
      expect(alignEstimateSectionsToSnapshot([], snapshot)).toEqual([]);
      expect(
        alignEstimateSectionsToSnapshot(sections, {
          rooms: snapshot.rooms.map((room, index) =>
            index === 0 ? { ...room, lines: [...room.lines, ...room.lines] } : room
          ),
        })
      ).toEqual([]);
    });
  });
});
