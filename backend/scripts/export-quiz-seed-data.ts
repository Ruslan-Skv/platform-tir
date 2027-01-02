/**
 * Выгружает определения квизов из TypeScript в prisma/seed-data/*.seed.json — снимки читает
 * системный сид для прод-контейнера (prisma/seed-system.cjs): там нет ts-node.
 *
 * Запуск после правок шагов или темы квизов (локально, в backend/):
 *   npm run seed:export-quiz
 */
import * as fs from 'fs';
import * as path from 'path';

import { DEFAULT_QUIZ_CONSENT, DEFAULT_QUIZ_THEME } from '../src/quiz/quiz.types';
import { MEBEL_QUIZ_STEPS } from '../prisma/seed-quiz-mebel-steps';
import { REMONT_QUIZ_STEPS } from '../prisma/seed-quiz-remont-steps';

const outDir = path.join(__dirname, '..', 'prisma', 'seed-data');

const files: Array<[string, unknown]> = [
  ['quiz-mebel-steps.seed.json', MEBEL_QUIZ_STEPS],
  ['quiz-remont-steps.seed.json', REMONT_QUIZ_STEPS],
  ['quiz-defaults.seed.json', { theme: DEFAULT_QUIZ_THEME, consent: DEFAULT_QUIZ_CONSENT }],
];

for (const [name, data] of files) {
  fs.writeFileSync(path.join(outDir, name), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log(`✅ ${name}`);
}
