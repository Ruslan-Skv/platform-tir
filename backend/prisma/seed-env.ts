import { config } from 'dotenv';
import * as path from 'path';

/**
 * DATABASE_URL для сидов: .env ищется в cwd → backend/ → корень репозитория
 * (в проде иногда есть только корневой .env).
 */
export function loadSeedDatabaseUrl(): string {
  config({ path: path.join(process.cwd(), '.env') });
  config({ path: path.join(__dirname, '..', '.env') });
  config({ path: path.join(__dirname, '..', '..', '.env') });

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL не задан. Добавьте его в .env в корне или в backend/, либо в окружение процесса.',
    );
  }
  // Prisma при первом запросе читает process.env.DATABASE_URL — убеждаемся, что он задан
  process.env.DATABASE_URL = databaseUrl;
  return databaseUrl;
}
