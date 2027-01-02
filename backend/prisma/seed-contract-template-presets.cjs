/**
 * Сид библиотеки шаблонов (contract_document_global_templates) для запуска
 * ВНУТРИ прод-контейнера backend: нет ts-node и frontend .ts — только seed-data/*.json.
 *
 * Локально:  node prisma/seed-contract-template-presets.cjs            (все направления)
 *            node prisma/seed-contract-template-presets.cjs DOORS BLINDS
 * Контейнер: docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml \
 *              exec backend node prisma/seed-contract-template-presets.cjs DOORS CEILINGS BLINDS
 *
 * Режим: {KIND}_TEMPLATES_SEED_MODE или TEMPLATES_SEED_MODE (fill-missing | replace-library),
 * по умолчанию fill-missing — добавляет пресет только на пустую вкладку, существующие не трогает.
 * Логика — в contract-template-presets.core.cjs (общая с системным сидом).
 */
const { PrismaClient } = require('@prisma/client');
const {
  CONTRACT_TEMPLATE_KINDS,
  KIND_CONFIG,
  seedContractTemplatePresets,
} = require('./contract-template-presets.core.cjs');

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL не задан (в контейнере backend он есть в environment).');
  process.exit(1);
}

async function main() {
  const argKinds = process.argv
    .slice(2)
    .map((a) => a.trim().toUpperCase())
    .filter(Boolean);
  const kinds = argKinds.length ? argKinds : CONTRACT_TEMPLATE_KINDS;
  for (const kind of kinds) {
    if (!KIND_CONFIG[kind]) {
      console.error(
        `Неизвестное направление: ${kind} (доступны ${CONTRACT_TEMPLATE_KINDS.join(', ')})`,
      );
      process.exit(1);
    }
  }
  const prisma = new PrismaClient();
  try {
    for (const kind of kinds) {
      const activeCount = await seedContractTemplatePresets(prisma, kind);
      const mode = (
        process.env[`${kind}_TEMPLATES_SEED_MODE`] ||
        process.env.TEMPLATES_SEED_MODE ||
        'fill-missing'
      ).trim();
      console.log(
        `✅ Библиотека шаблонов ${kind}: ${activeCount} активных пресетов (режим ${mode})`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
