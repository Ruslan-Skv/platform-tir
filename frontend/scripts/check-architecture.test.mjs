/**
 * Тесты проверщика архитектуры frontend: он запускается на синтетическом дереве исходников
 * (ключ `--src`). Главный сценарий — импорт, записанный в несколько строк, должен замечаться
 * так же, как однострочный: раньше проверщик читал код по строкам и пропускал такие импорты.
 *
 * Запуск: npm run test:architecture (входит в npm run validate).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { test } from 'node:test';
import path from 'path';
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

/** Результат проверки дерева: код выхода и весь текст (сообщения — на stdout). */
function check(t, files) {
  try {
    const output = execFileSync(process.execPath, [script, '--src', createSrc(t, files)], {
      encoding: 'utf8',
    });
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

test('многострочный импорт из верхнего слоя и ре-экспорт — ошибка (в .ts и .tsx)', (t) => {
  const { exitCode, output } = check(t, {
    'entities/order/order.model.ts': [
      'import {',
      '  useThing,',
      '  type Thing,',
      "} from '@/widgets/sidebar/model';",
      '',
    ].join('\n'),
    'entities/ui/Thing.tsx': [
      "import React from 'react';",
      'import {',
      '  SidebarItem,',
      "} from '@/features/sidebar/SidebarItem';",
      'export {',
      '  SidebarItem as Thing,',
      "} from '@/features/sidebar/SidebarItem';",
      'export const Label = () => <span>Заказ</span>;',
      '',
    ].join('\n'),
  });

  assert.equal(exitCode, 1);
  assert.ok(output.includes('Итого: 3 ошибок, 0 предупреждений'), output);
  // В сообщении оператор показан одной строкой, каким бы длинным он ни был
  expectInOutput(output, [
    `entities/order/order.model.ts — импорт из слоя «widgets» запрещён для «entities»: @/widgets/sidebar/model
      import { useThing, type Thing, } from '@/widgets/sidebar/model';`,
    `entities/ui/Thing.tsx — импорт из слоя «features» запрещён для «entities»: @/features/sidebar/SidebarItem
      import { SidebarItem, } from '@/features/sidebar/SidebarItem';`,
    `entities/ui/Thing.tsx — импорт из слоя «features» запрещён для «entities»: @/features/sidebar/SidebarItem
      export { SidebarItem as Thing, } from '@/features/sidebar/SidebarItem';`,
  ]);
});

test('типы из *.module.css многострочным импортом — ошибка', (t) => {
  const { exitCode, output } = check(t, {
    'features/sidebar/SidebarItem.tsx': [
      "import React from 'react';",
      'import {',
      '  type Styles,',
      "} from './SidebarItem.module.css';",
      'export const SidebarItem = () => <div />;',
      '',
    ].join('\n'),
  });

  assert.equal(exitCode, 1);
  expectInOutput(output, [
    `features/sidebar/SidebarItem.tsx — типы/компоненты нельзя импортировать из .module.css: ./SidebarItem.module.css
      import { type Styles, } from './SidebarItem.module.css';`,
  ]);
});

test('закомментированный импорт и текст вроде импорта — не импорт; разрешённые направления — без ошибок', (t) => {
  const { exitCode, output } = check(t, {
    'shared/lib/text.ts': [
      "// import { useThing } from '@/entities/order/order.model';",
      "/* import { useThing } from '@/entities/order/order.model'; */",
      '/*',
      'import {',
      '  useThing,',
      "} from '@/entities/order/order.model';",
      '*/',
      'const text = "import { useThing } from \'@/entities/order/order.model\'";',
      "const template = `import { useThing } from '@/entities/order/order.model'`;",
      'export const trim = (value: string) => value.trim();',
      '',
    ].join('\n'),
    'entities/order/order.model.ts': "export const useThing = 'thing';\n",
    'features/sidebar/SidebarItem.tsx': [
      "import React from 'react';",
      'import {',
      '  useThing,',
      "} from '@/entities/order/order.model';",
      "import styles from './SidebarItem.module.css';",
      'export const SidebarItem = () => <div className={styles.root} />;',
      '',
    ].join('\n'),
    'widgets/sidebar/Sidebar.tsx': [
      "import { SidebarItem } from '@/features/sidebar/SidebarItem';",
      'export const Sidebar = () => <SidebarItem />;',
      '',
    ].join('\n'),
    'views/admin/Orders/OrdersPageView.tsx': [
      "import { Sidebar } from '@/widgets/sidebar/Sidebar';",
      'export const OrdersPageView = () => <Sidebar />;',
      '',
    ].join('\n'),
  });

  assert.equal(exitCode, 0, output);
  assert.ok(output.includes('✅ Архитектура frontend в порядке.'), output);
});
