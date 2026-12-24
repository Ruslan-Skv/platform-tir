import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

/** Локальный счёт занимает несколько секунд — результат кэшируем, чтобы не запускать cloc на каждую загрузку дашборда. */
const WORKSPACE_CACHE_TTL_MS = 5 * 60_000;
const COUNT_TIMEOUT_MS = 2 * 60_000;

/** Сценарий подсчёта — тот же, что в `npm run loc` и в CI. */
const COUNTER_PATH = path.join('scripts', 'count-loc.mjs');

/** Число из PROJECT_LOC или из stdout счётчика; всё, что не положительное целое, — «не задано». */
export function parseLinesOfCode(value: string | null | undefined): number | null {
  if (!value?.trim()) return null;
  const lines = Number(value.trim());
  return Number.isSafeInteger(lines) && lines > 0 ? lines : null;
}

/** Локально бэкенд запускается из backend/, скрипт подсчёта — в корне репозитория; в образе исходников нет. */
export function findWorkspaceCounter(cwd: string = process.cwd()): string | null {
  const counter = path.resolve(cwd, '..', COUNTER_PATH);
  return fs.existsSync(counter) ? counter : null;
}

/**
 * Число строк кода проекта для индикатора в шапке дашборда админки (только суперадмин).
 *
 * В production исходников в образе нет: число считает CI при сборке и передаёт через PROJECT_LOC.
 * Локально (npm run start:dev) считаем рабочее дерево той же командой, что и `npm run loc`.
 */
@Injectable()
export class AdminProjectStatsService {
  private readonly logger = new Logger(AdminProjectStatsService.name);
  private workspaceCache: { value: number | null; expiresAt: number } | null = null;
  private workspaceCount: Promise<number | null> | null = null;

  async getLinesOfCode(): Promise<number | null> {
    const fromBuild = parseLinesOfCode(process.env.PROJECT_LOC);
    if (fromBuild) return fromBuild;

    if (this.workspaceCache && this.workspaceCache.expiresAt > Date.now()) {
      return this.workspaceCache.value;
    }
    // Параллельные запросы ждут один запуск cloc, а не стартуют свой
    this.workspaceCount ??= this.countWorkspace();
    return this.workspaceCount;
  }

  private async countWorkspace(): Promise<number | null> {
    try {
      const counter = findWorkspaceCounter();
      if (!counter) return null;

      const lines = parseLinesOfCode(await this.runCounter(counter));
      // Сбой не кэшируем: следующая загрузка дашборда попробует ещё раз
      if (lines) {
        this.workspaceCache = { value: lines, expiresAt: Date.now() + WORKSPACE_CACHE_TTL_MS };
      }
      return lines;
    } finally {
      this.workspaceCount = null;
    }
  }

  /** stdout счётчика; при сбое — null: индикатор служебный и не должен ломать дашборд. */
  private runCounter(counter: string): Promise<string | null> {
    return new Promise((resolve) => {
      execFile(
        process.execPath,
        [counter, '--total'],
        {
          cwd: path.dirname(path.dirname(counter)),
          encoding: 'utf8',
          timeout: COUNT_TIMEOUT_MS,
          windowsHide: true,
        },
        (error, stdout) => {
          if (error) {
            this.logger.warn(`Не удалось посчитать строки кода: ${error.message}`);
            resolve(null);
            return;
          }
          resolve(stdout);
        },
      );
    });
  }
}
