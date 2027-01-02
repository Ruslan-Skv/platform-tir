import { PrismaClient } from '@prisma/client';

/**
 * Системный контент нового экземпляра — то, что нужно продукту для работы, без пользователей
 * и без чужого бизнеса. Идемпотентен и разрешён в production.
 *
 * Реализация одна — prisma/seed-system.cjs (она же запускается в прод-контейнере, где нет ts-node);
 * здесь только типизированная обёртка для демо-сида prisma/seed.ts.
 */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { seedSystemContent: seedSystemContentCjs } = require('./seed-system.cjs');

export interface SystemSeedOptions {
  /** Значения квизов при создании; по умолчанию пустые — их заполняет компания. */
  quiz?: {
    mebelDomain?: string;
    remontDomain?: string;
    city?: string;
    displayPhone?: string;
  };
}

export interface SystemSeedReport {
  /** Создано кнопок мобильного меню (0 — раскладка уже была задана) */
  mobileNavItems: number;
  /** Активных пресетов библиотеки шаблонов по направлениям */
  contractTemplates: Record<string, number>;
}

export function seedSystemContent(
  prisma: PrismaClient,
  options: SystemSeedOptions = {},
): Promise<SystemSeedReport> {
  return seedSystemContentCjs(prisma, options) as Promise<SystemSeedReport>;
}
