import { ConflictException } from '@nestjs/common';

import { BackupOperationLock } from './backup-operation.lock';

describe('BackupOperationLock', () => {
  it('пока идёт одна операция с базой, вторая не начинается', () => {
    const lock = new BackupOperationLock();

    expect(lock.tryAcquire('restore')).toBe(true);
    expect(lock.tryAcquire('dump')).toBe(false);
    expect(lock.tryAcquire('restore')).toBe(false);
  });

  it('после окончания операцию можно запустить снова', () => {
    const lock = new BackupOperationLock();
    lock.acquireOrThrow('dump');
    lock.release('dump');

    expect(() => lock.assertFree()).not.toThrow();
    expect(lock.tryAcquire('restore')).toBe(true);
  });

  it('отпускание чужой операции не снимает занятую', () => {
    const lock = new BackupOperationLock();
    lock.acquireOrThrow('restore');
    lock.release('dump');

    expect(lock.tryAcquire('dump')).toBe(false);
  });

  it('занятая база — ошибка 409 с текстом о том, что именно идёт', () => {
    const lock = new BackupOperationLock();
    lock.acquireOrThrow('restore');

    expect(() => lock.assertFree()).toThrow(ConflictException);
    expect(() => lock.assertFree()).toThrow('Идёт восстановление базы');
    expect(() => lock.acquireOrThrow('dump')).toThrow('Идёт восстановление базы');

    lock.release('restore');
    lock.acquireOrThrow('dump');
    expect(() => lock.acquireOrThrow('restore')).toThrow('Копия базы уже создаётся');
  });
});
