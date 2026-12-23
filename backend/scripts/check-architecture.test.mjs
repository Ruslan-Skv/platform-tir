/**
 * Тесты проверщика архитектуры backend: он запускается на синтетическом дереве исходников
 * (ключ `--src`). Главный сценарий — импорт, записанный в несколько строк, должен замечаться
 * так же, как однострочный: раньше проверщик читал код по строкам и пропускал такие импорты.
 *
 * Запуск: npm run test:architecture (входит в npm run validate).
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'url';

const script = fileURLToPath(new URL('./check-architecture.mjs', import.meta.url));

/** Синтетическое дерево исходников во временном каталоге; удаляется после теста. */
function createSrc(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-architecture-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return dir;
}

/** Результат проверки дерева: код выхода и весь текст (сообщения об ошибках — на stdout). */
function check(dir) {
  try {
    const output = execFileSync(process.execPath, [script, '--src', dir], { encoding: 'utf8' });
    return { exitCode: 0, output };
  } catch (error) {
    return { exitCode: error.status, output: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  }
}

function expectInOutput(output, texts) {
  for (const text of texts) {
    assert.ok(output.includes(text), `ожидается в выводе:\n${text}\n--- вывод:\n${output}`);
  }
}

/** Сколько раз строка встречается в тексте. */
function count(text, fragment) {
  return text.split(fragment).length - 1;
}

const VIOLATION = 'импорт из зоны «admin» запрещён для «public»: ';

test('многострочный импорт из admin в публичном модуле — ошибка', (t) => {
  const dir = createSrc(t, {
    'products/products.service.ts': [
      "import { Injectable } from '@nestjs/common';",
      'import {',
      '  SomethingService,',
      '  type Something,',
      "} from '../admin/something/something.service';",
      'import type {',
      '  SomethingElse,',
      "} from '../admin/something/something.types';",
      '',
    ].join('\n'),
    'admin/something/something.service.ts': 'export class SomethingService {}\n',
    'admin/something/something.types.ts': 'export interface SomethingElse {}\n',
  });

  const { exitCode, output } = check(dir);

  assert.equal(exitCode, 1);
  assert.ok(output.includes('❌ Ошибки (2)'), output);
  // В сообщении оператор показан одной строкой, каким бы длинным он ни был
  expectInOutput(output, [
    `products/products.service.ts — ${VIOLATION}../admin/something/something.service
    import { SomethingService, type Something, } from '../admin/something/something.service';`,
    `products/products.service.ts — ${VIOLATION}../admin/something/something.types
    import type { SomethingElse, } from '../admin/something/something.types';`,
  ]);
});

test('импорт через алиас @/ — как относительный путь', (t) => {
  const dir = createSrc(t, {
    'products/alias.service.ts': [
      'import {',
      '  AdminService,',
      "} from '@/admin/orders/admin.service';",
      '',
    ].join('\n'),
  });

  const { exitCode, output } = check(dir);

  assert.equal(exitCode, 1);
  expectInOutput(output, [
    `products/alias.service.ts — ${VIOLATION}@/admin/orders/admin.service
    import { AdminService, } from '@/admin/orders/admin.service';`,
  ]);
});

test('ре-экспорт, динамический import, require и тип import(…) — тоже импорт', (t) => {
  const dir = createSrc(t, {
    'contacts/contacts.service.ts': [
      "export * from '../admin/work-days/work-day-holidays.service';",
      "export { listHolidays as list } from '../admin/work-days/work-day-holidays.service';",
      "export * as holidays from '../admin/work-days/work-day-holidays.service';",
      "export type { Holiday } from '../admin/work-days/work-day-holidays.service';",
      "const load = () => import('../admin/work-days/work-days.module');",
      "type Loader = typeof import('../admin/work-days/work-days.module');",
      "type Holiday = import('../admin/work-days/work-day-holidays.service').Holiday;",
      "const legacy = require('../admin/work-days/work-day.constants');",
      '',
    ].join('\n'),
    'contacts/import-equals.ts':
      "import constants = require('../admin/work-days/work-day.constants');\n",
    'contacts/export-equals.ts': "export = require('../admin/work-days/work-day.constants');\n",
  });

  const { exitCode, output } = check(dir);

  assert.equal(exitCode, 1);
  assert.ok(output.includes('❌ Ошибки (10)'), output);
  assert.equal(count(output, VIOLATION), 10);
  // Вызов import()/require() и тип import('…').T показаны строкой, где они стоят
  expectInOutput(output, [
    "    const load = () => import('../admin/work-days/work-days.module');",
    "    type Loader = typeof import('../admin/work-days/work-days.module');",
    "    type Holiday = import('../admin/work-days/work-day-holidays.service').Holiday;",
    "    const legacy = require('../admin/work-days/work-day.constants');",
    "    import constants = require('../admin/work-days/work-day.constants');",
    "    export = require('../admin/work-days/work-day.constants');",
  ]);
});

test('закомментированный импорт и текст вроде импорта — не импорт; разрешённые направления — без ошибок', (t) => {
  const dir = createSrc(t, {
    'orders/orders.service.ts': [
      "import { Injectable } from '@nestjs/common';",
      "import { helper } from '../common/utils/helper';",
      "import { UsersService } from '../users/users.service';",
      "import { CartService } from '@/cart/cart.service';",
      "/* import { AdminService } from '../admin/orders/admin.service'; */",
      '/*',
      'import {',
      '  AdminService,',
      "} from '../admin/orders/admin.service';",
      '*/',
      'const text = "import { AdminService } from \'../admin/orders/admin.service\'";',
      "const template = `import { AdminService } from '../admin/orders/admin.service'`;",
      'export class OrdersService {}',
      '',
    ].join('\n'),
    'admin/orders/admin-orders.service.ts': [
      "import { OrdersService } from '../../orders/orders.service';",
      "import { AdminService } from './admin.service';",
      '',
    ].join('\n'),
  });

  const { exitCode, output } = check(dir);

  assert.equal(exitCode, 0, output);
  assert.ok(output.includes('✅ Архитектура backend в порядке.'), output);
});
