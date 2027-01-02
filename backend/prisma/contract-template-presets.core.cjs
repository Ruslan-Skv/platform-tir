/**
 * Библиотека шаблонов документов (contract_document_global_templates): общая логика сида.
 * Используется из CLI prisma/seed-contract-template-presets.cjs и из системного сида
 * prisma/seed-system-lib.ts — оба запускаются там, где есть только @prisma/client и seed-data/*.json.
 *
 * Режим: {KIND}_TEMPLATES_SEED_MODE или TEMPLATES_SEED_MODE (fill-missing | replace-library),
 * по умолчанию fill-missing — добавляет пресет только на пустую вкладку, существующие не трогает.
 *
 * Шаблоны в seed-data нейтральны: реквизиты компании подставляются плейсхолдерами {{company.*}}
 * из профиля («Настройки → Компания и бренд»).
 */
const fs = require('fs');
const path = require('path');

const CONTRACT_TEMPLATES_TAB = 'contract_templates';

/** Те же вкладки, что в seed-{kind}-contract-template-presets.ts */
const KIND_CONFIG = {
  REPAIR: {
    libraryTabs: ['contract', 'consent', 'actStart', 'actAcceptance', 'cashOrder', 'productionLog'],
  },
  WINDOWS: {
    libraryTabs: ['contract', 'consent', 'actAcceptance', 'memo', 'cashOrder'],
  },
  DOORS: {
    libraryTabs: ['contract', 'consent', 'actAcceptance', 'deliveryNote', 'memo', 'cashOrder'],
  },
  CEILINGS: {
    libraryTabs: ['contract', 'consent', 'actAcceptance', 'memo', 'cashOrder'],
  },
  BLINDS: {
    libraryTabs: ['contract', 'consent', 'actAcceptance', 'deliveryNote', 'memo', 'cashOrder'],
  },
};

const CONTRACT_TEMPLATE_KINDS = Object.keys(KIND_CONFIG);

function loadDefaultsFromSeedJson(kind) {
  const jsonPath = path.join(
    __dirname,
    'seed-data',
    `${kind.toLowerCase()}-library-templates.seed.json`,
  );
  if (!fs.existsSync(jsonPath)) {
    throw new Error(`${kind}: нет снимка ${jsonPath}`);
  }
  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const allowed = new Set(KIND_CONFIG[kind].libraryTabs);
  return (Array.isArray(parsed.items) ? parsed.items : [])
    .filter((it) => allowed.has(it.tabId) && !it.archived && !it.deletedAt)
    .map((it) => ({
      id: (it.id || '').trim() || `seed-${kind.toLowerCase()}-${it.tabId}`,
      title: (it.title || '').trim() || it.tabId,
      tabId: it.tabId,
      html: it.html || '',
      isDefault: Boolean(it.isDefault),
      archived: false,
    }))
    .filter((it) => Boolean(it.html.trim()));
}

function resolveMode(kind) {
  const fileMode = process.env[`${kind}_TEMPLATES_SEED_MODE`] || process.env.TEMPLATES_SEED_MODE;
  const value = (fileMode || 'fill-missing').trim();
  return value === 'replace-library' ? 'replace-library' : 'fill-missing';
}

/**
 * Сидит библиотеку одного направления; возвращает число активных пресетов.
 * additiveOnly — режим системного сида в production: только докладывает дефолт на пустую
 * вкладку; существующие пресеты не архивируются (даже на нестандартных вкладках)
 * и не меняются (в т.ч. флаг «по умолчанию»).
 */
async function seedContractTemplatePresets(prisma, kind, options = {}) {
  if (!KIND_CONFIG[kind]) {
    throw new Error(
      `Неизвестное направление: ${kind} (доступны ${CONTRACT_TEMPLATE_KINDS.join(', ')})`,
    );
  }
  const additiveOnly = options.additiveOnly === true;
  // additiveOnly несовместим с replace-library: существующее не трогаем в любом случае
  const mode = additiveOnly ? 'fill-missing' : resolveMode(kind);
  const libraryTabs = KIND_CONFIG[kind].libraryTabs;
  const allowedTabs = new Set(libraryTabs);
  const defaults = loadDefaultsFromSeedJson(kind);

  const row = await prisma.contractDocumentGlobalTemplate.findUnique({
    where: { kind_tab: { kind, tab: CONTRACT_TEMPLATES_TAB } },
    select: { html: true },
  });
  let items = [];
  if (row && row.html) {
    try {
      const parsed = JSON.parse(row.html);
      items = Array.isArray(parsed.items) ? parsed.items : [];
    } catch {
      items = [];
    }
  }

  /** Пресеты, добавленные в этом запуске (в additiveOnly меняем только их). */
  const added = [];

  // Устаревшие / чужие вкладки → в архив (только для инструмента разработчика)
  if (!additiveOnly) {
    items = items.map((it) => {
      if (!allowedTabs.has(it.tabId) && !it.archived) return { ...it, archived: true };
      return it;
    });
  }

  if (mode === 'replace-library') {
    items = items.map((it) =>
      allowedTabs.has(it.tabId) && !it.archived ? { ...it, archived: true } : it,
    );
    for (const def of defaults) {
      if (!def.html.trim()) continue;
      items.push({ ...def, archived: false });
    }
  } else {
    // fill-missing: по одному дефолту на вкладку, если активных нет
    const defaultsByTab = new Map();
    for (const def of defaults) {
      if (!defaultsByTab.has(def.tabId)) defaultsByTab.set(def.tabId, def);
    }
    for (const tabId of libraryTabs) {
      const def = defaultsByTab.get(tabId);
      if (!def || !def.html.trim()) continue;
      if (!items.some((it) => it.tabId === tabId && !it.archived && !it.deletedAt)) {
        items.push(def);
        added.push(def);
      }
    }
  }

  // «По умолчанию»: в additiveOnly назначаем только добавленным пресетам, существующие не трогаем
  for (const tabId of libraryTabs) {
    const active = items.filter((it) => it.tabId === tabId && !it.archived && !it.deletedAt);
    if (active.length === 0) continue;
    if (!active.some((it) => it.isDefault)) {
      const target = additiveOnly ? active.find((it) => added.includes(it)) : active[0];
      if (target) target.isDefault = true;
    }
  }

  const payload = JSON.stringify({ items });
  await prisma.contractDocumentGlobalTemplate.upsert({
    where: { kind_tab: { kind, tab: CONTRACT_TEMPLATES_TAB } },
    create: { kind, tab: CONTRACT_TEMPLATES_TAB, html: payload },
    update: { html: payload },
  });

  return items.filter((it) => !it.archived && !it.deletedAt && allowedTabs.has(it.tabId)).length;
}

module.exports = { CONTRACT_TEMPLATE_KINDS, KIND_CONFIG, seedContractTemplatePresets };
