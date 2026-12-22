import { ConflictException, Injectable } from '@nestjs/common';

export type BackupOperation = 'dump' | 'restore';

const BUSY_MESSAGE: Record<BackupOperation, string> = {
  dump: 'Копия базы уже создаётся — дождитесь окончания скачивания',
  restore: 'Идёт восстановление базы — дождитесь его окончания',
};

/**
 * Одновременно выполняется одна операция с базой: копирование или восстановление.
 * Два дампа читали бы базу одновременно, а восстановление во время дампа оборвёт его.
 */
@Injectable()
export class BackupOperationLock {
  private current: BackupOperation | null = null;

  /** Захватить; false — занято другой (или той же) операцией. */
  tryAcquire(operation: BackupOperation): boolean {
    if (this.current) return false;
    this.current = operation;
    return true;
  }

  /** Захватить или ответить ошибкой 409 с текстом о том, что занято. */
  acquireOrThrow(operation: BackupOperation): void {
    if (!this.tryAcquire(operation)) {
      throw new ConflictException(BUSY_MESSAGE[this.current ?? operation]);
    }
  }

  /** Проверить до начала долгого ответа, что база свободна (иначе — 409). */
  assertFree(): void {
    if (this.current) {
      throw new ConflictException(BUSY_MESSAGE[this.current]);
    }
  }

  release(operation: BackupOperation): void {
    if (this.current === operation) {
      this.current = null;
    }
  }
}
