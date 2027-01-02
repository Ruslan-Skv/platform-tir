import { PrismaClient } from '@prisma/client';

import { loadSeedDatabaseUrl } from './seed-env';
import { seedSystemContent } from './seed-system-lib';

/**
 * Системный сид для нового экземпляра (чистый старт): npm run seed:system
 *
 * Создаёт только то, что нужно продукту: настройки уведомлений и отзывов, справочник бейджей,
 * мобильное меню, библиотеку шаблонов документов и два квиза. Без пользователей и демо-данных;
 * можно запускать в production и повторно (ничего существующего не перезаписывает).
 *
 * Порядок для нового экземпляра: prisma migrate deploy → seed:system → create-super-admin →
 * войти и пройти мастер первого входа (/admin/settings/company/setup).
 */
const prisma = new PrismaClient({ datasources: { db: { url: loadSeedDatabaseUrl() } } });

async function main() {
  console.log('🧩 Системный сид (чистый старт)...');

  const report = await seedSystemContent(prisma);

  console.log(`✅ Настройки уведомлений и отзывов`);
  console.log(`✅ Справочник бейджей карточки товара`);
  console.log(`✅ Мобильное меню: создано кнопок по умолчанию: ${report.mobileNavItems}`);
  const templates = Object.entries(report.contractTemplates)
    .map(([kind, count]) => `${kind}: ${count}`)
    .join(', ');
  console.log(`✅ Библиотека шаблонов документов (${templates})`);
  console.log('✅ Квизы «Мебель на заказ» и «Ремонт и отделка»');

  if ((await prisma.user.count()) === 0) {
    console.log(
      '\n⚠️  Пользователей нет. Создайте супер-администратора: npm run create-super-admin',
    );
  }
  console.log(
    '\n🎉 Готово. Войдите супер-администратором и пройдите мастер настройки: /admin/settings/company/setup\n',
  );
}

main()
  .catch((e) => {
    console.error('❌ System seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
