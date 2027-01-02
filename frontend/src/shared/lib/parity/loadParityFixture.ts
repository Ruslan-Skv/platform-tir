import fs from 'fs';
import path from 'path';

/**
 * Общие фикстуры паритета формул (frontend ↔ backend) — `parity-fixtures/` в корне репозитория.
 * Один и тот же JSON читают jest-тесты на обеих сторонах: расхождение формулы роняет тест
 * на той стороне, где её изменили (список формул — в README каталога).
 */
const PARITY_FIXTURES_DIR = path.resolve(__dirname, '../../../../..', 'parity-fixtures');

export function loadParityFixture<T>(name: string): T {
  const raw = fs.readFileSync(path.join(PARITY_FIXTURES_DIR, `${name}.json`), 'utf8');
  return JSON.parse(raw) as T;
}
