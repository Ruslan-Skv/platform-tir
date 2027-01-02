/**
 * Контракт системного сида, который запускается при каждом обновлении экземпляра:
 * докладывает недостающее и никогда не меняет то, что уже настроила компания
 * (квизы, библиотеку шаблонов документов). Проверка на фейковом Prisma — без базы.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- сид общий для прод-контейнера (CJS) и демо-сида */
const { seedSystemContent } = require('../../../prisma/seed-system.cjs');
const {
  seedContractTemplatePresets,
} = require('../../../prisma/contract-template-presets.core.cjs');

type Json = Record<string, unknown>;

type FakeDb = {
  templates: Record<string, string>;
  quizCount: number;
};

function fakePrisma(db: FakeDb) {
  const templateKey = (where: { kind_tab: { kind: string; tab: string } }) =>
    `${where.kind_tab.kind}:${where.kind_tab.tab}`;
  const prisma = {
    adminNotificationsBlock: { findFirst: jest.fn().mockResolvedValue({ id: 'block' }) },
    reviewsBlock: { upsert: jest.fn().mockResolvedValue({}) },
    productCardBadgeDefinition: { upsert: jest.fn().mockResolvedValue({}) },
    mobileNavItem: { count: jest.fn().mockResolvedValue(3) },
    quizLanding: {
      count: jest.fn(async () => db.quizCount),
      create: jest.fn().mockResolvedValue({ id: 'q', title: 'Квиз' }),
      findUnique: jest.fn(),
    },
    quizStep: { deleteMany: jest.fn(), createMany: jest.fn() },
    contractDocumentGlobalTemplate: {
      findUnique: jest.fn(
        async ({ where }: { where: { kind_tab: { kind: string; tab: string } } }) => {
          const html = db.templates[templateKey(where)];
          return html ? { html } : null;
        },
      ),
      upsert: jest.fn(
        async ({
          where,
          update,
        }: {
          where: { kind_tab: { kind: string; tab: string } };
          update: { html: string };
        }) => {
          db.templates[templateKey(where)] = update.html;
          return {};
        },
      ),
    },
    $transaction: jest.fn(),
  };
  return prisma;
}

const stored = (db: FakeDb, key: string): Array<Json> =>
  (JSON.parse(db.templates[key] ?? '{}').items ?? []) as Array<Json>;

describe('системный сид: существующее не трогает', () => {
  let log: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    delete process.env.TEMPLATES_SEED_MODE;
    delete process.env.REPAIR_TEMPLATES_SEED_MODE;
  });

  afterEach(() => {
    log.mockRestore();
  });

  it('шаблоны (additiveOnly): чужая вкладка не архивируется, существующие пресеты не меняются, пустые вкладки получают дефолт', async () => {
    const db: FakeDb = {
      quizCount: 0,
      templates: {
        'REPAIR:contract_templates': JSON.stringify({
          items: [
            {
              id: 'own',
              tabId: 'contract',
              title: 'Наш договор',
              html: '<p>x</p>',
              isDefault: false,
              archived: false,
            },
            {
              id: 'spec',
              tabId: 'specification',
              title: 'Наша спецификация',
              html: '<p>y</p>',
              isDefault: true,
              archived: false,
            },
          ],
        }),
      },
    };
    const prisma = fakePrisma(db);
    await seedContractTemplatePresets(prisma as never, 'REPAIR', { additiveOnly: true });

    const items = stored(db, 'REPAIR:contract_templates');
    const own = items.find((it) => it.id === 'own')!;
    const spec = items.find((it) => it.id === 'spec')!;
    expect(own).toEqual({
      id: 'own',
      tabId: 'contract',
      title: 'Наш договор',
      html: '<p>x</p>',
      isDefault: false,
      archived: false,
    });
    expect(spec.archived).toBe(false);
    // Дефолты докладываются только на пустые вкладки
    expect(items.filter((it) => it.tabId === 'contract')).toHaveLength(1);
    for (const tabId of ['consent', 'actStart', 'actAcceptance', 'cashOrder', 'productionLog']) {
      expect(items.some((it) => it.tabId === tabId && !it.archived)).toBe(true);
    }
  });

  it('инструмент разработчика (без additiveOnly) по-прежнему архивирует чужие вкладки и назначает дефолт', async () => {
    const db: FakeDb = {
      quizCount: 0,
      templates: {
        'REPAIR:contract_templates': JSON.stringify({
          items: [
            { id: 'own', tabId: 'contract', html: '<p>x</p>', isDefault: false, archived: false },
            {
              id: 'spec',
              tabId: 'specification',
              html: '<p>y</p>',
              isDefault: false,
              archived: false,
            },
          ],
        }),
      },
    };
    await seedContractTemplatePresets(fakePrisma(db) as never, 'REPAIR');
    const items = stored(db, 'REPAIR:contract_templates');
    expect(items.find((it) => it.id === 'spec')!.archived).toBe(true);
    expect(items.find((it) => it.id === 'own')!.isDefault).toBe(true);
  });

  it('квизы у компании уже есть — сид их не создаёт и не трогает шаги', async () => {
    const prisma = fakePrisma({ quizCount: 2, templates: {} });
    await seedSystemContent(prisma as never);
    expect(prisma.quizLanding.count).toHaveBeenCalled();
    expect(prisma.quizLanding.create).not.toHaveBeenCalled();
    expect(prisma.quizStep.deleteMany).not.toHaveBeenCalled();
  });

  it('квизов нет (новый экземпляр) — создаются оба со шагами', async () => {
    const prisma = fakePrisma({ quizCount: 0, templates: {} });
    await seedSystemContent(prisma as never);
    expect(prisma.quizLanding.create).toHaveBeenCalledTimes(2);
    const first = prisma.quizLanding.create.mock.calls[0]![0] as {
      data: { steps: { create: unknown[] } };
    };
    expect(first.data.steps.create.length).toBeGreaterThan(0);
    expect(prisma.quizStep.deleteMany).not.toHaveBeenCalled();
  });
});
