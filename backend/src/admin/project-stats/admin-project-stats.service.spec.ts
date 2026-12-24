import { Logger } from '@nestjs/common';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import {
  AdminProjectStatsService,
  findWorkspaceCounter,
  parseLinesOfCode,
} from './admin-project-stats.service';

jest.mock('child_process', () => ({ execFile: jest.fn() }));
jest.mock('fs', () => ({ existsSync: jest.fn() }));

// execFile перегружен — напрямую к jest.Mock не приводится
const execFileMock = execFile as unknown as jest.Mock;
const existsSyncMock = fs.existsSync as jest.Mock;

type CounterCallback = (error: Error | null, stdout: string, stderr: string) => void;

/** Двойник count-loc: отвечает так, как ответил бы `node scripts/count-loc.mjs --total`. */
function counterAnswers(result: string | Error) {
  execFileMock.mockImplementation((_file, _args, _options, callback: CounterCallback) =>
    result instanceof Error ? callback(result, '', 'perl не найден') : callback(null, result, ''),
  );
}

describe('parseLinesOfCode', () => {
  it('число из PROJECT_LOC', () => {
    expect(parseLinesOfCode('638340')).toBe(638340);
    expect(parseLinesOfCode(' 42\n')).toBe(42);
  });

  it('всё, что не положительное целое, — «не задано»', () => {
    for (const value of [undefined, '', '   ', 'abc', '0', '-5', '12.5']) {
      expect(parseLinesOfCode(value)).toBeNull();
    }
  });
});

describe('findWorkspaceCounter', () => {
  it('скрипт подсчёта ищется в корне репозитория — на уровень выше backend', () => {
    existsSyncMock.mockReturnValue(true);
    expect(findWorkspaceCounter(path.join('repo', 'backend'))).toBe(
      path.resolve('repo', 'scripts', 'count-loc.mjs'),
    );
  });

  it('когда исходников рядом нет (образ), счётчик не найден', () => {
    existsSyncMock.mockReturnValue(false);
    expect(findWorkspaceCounter('/app')).toBeNull();
  });
});

describe('AdminProjectStatsService', () => {
  const originalEnv = process.env.PROJECT_LOC;
  const warnMock = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

  beforeEach(() => {
    delete process.env.PROJECT_LOC;
    warnMock.mockClear();
    existsSyncMock.mockReturnValue(true);
    execFileMock.mockReset();
  });

  afterAll(() => {
    warnMock.mockRestore();
    if (originalEnv === undefined) {
      delete process.env.PROJECT_LOC;
    } else {
      process.env.PROJECT_LOC = originalEnv;
    }
  });

  it('число из сборки (PROJECT_LOC) — счётчик не запускается', async () => {
    process.env.PROJECT_LOC = '638340';
    await expect(new AdminProjectStatsService().getLinesOfCode()).resolves.toBe(638340);
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('некорректный PROJECT_LOC не подставляется — считается рабочее дерево', async () => {
    process.env.PROJECT_LOC = 'abc';
    counterAnswers('42\n');
    await expect(new AdminProjectStatsService().getLinesOfCode()).resolves.toBe(42);
  });

  it('локально запускает scripts/count-loc.mjs --total из корня репозитория', async () => {
    counterAnswers('638340\n');
    await expect(new AdminProjectStatsService().getLinesOfCode()).resolves.toBe(638340);

    const [file, args, options] = execFileMock.mock.calls[0] as [string, string[], { cwd: string }];
    const counter = path.resolve('..', 'scripts', 'count-loc.mjs');
    expect(file).toBe(process.execPath);
    expect(args).toEqual([counter, '--total']);
    expect(options.cwd).toBe(path.dirname(path.dirname(counter)));
  });

  it('в образе исходников нет — null без запуска счётчика', async () => {
    existsSyncMock.mockReturnValue(false);
    await expect(new AdminProjectStatsService().getLinesOfCode()).resolves.toBeNull();
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('параллельные запросы ждут один запуск cloc, результат кэшируется', async () => {
    const finish: Array<(stdout: string) => void> = [];
    execFileMock.mockImplementation((_file, _args, _options, callback: CounterCallback) => {
      finish.push((stdout) => callback(null, stdout, ''));
    });

    const service = new AdminProjectStatsService();
    const first = service.getLinesOfCode();
    const second = service.getLinesOfCode();
    expect(execFileMock).toHaveBeenCalledTimes(1);

    finish[0]?.('100\n');
    await expect(first).resolves.toBe(100);
    await expect(second).resolves.toBe(100);
    await expect(service.getLinesOfCode()).resolves.toBe(100);
    expect(execFileMock).toHaveBeenCalledTimes(1);
  });

  it('сбой счётчика не ломает дашборд и не кэшируется', async () => {
    counterAnswers(new Error('perl не найден'));
    const service = new AdminProjectStatsService();
    await expect(service.getLinesOfCode()).resolves.toBeNull();
    expect(warnMock).toHaveBeenCalledTimes(1);

    counterAnswers('7\n');
    await expect(service.getLinesOfCode()).resolves.toBe(7);
  });
});
