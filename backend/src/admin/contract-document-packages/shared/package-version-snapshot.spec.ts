import { ContractDocumentPackageStatus } from '@prisma/client';

import { buildVersionSnapshotSignature, resolveVersionAction } from './package-version-snapshot';

function snapshot(title: string | null, status: ContractDocumentPackageStatus, formData: unknown) {
  return { title, status, formData };
}

const IN_PROGRESS = ContractDocumentPackageStatus.IN_PROGRESS;
const CONCLUDED = ContractDocumentPackageStatus.CONTRACT_CONCLUDED;

describe('buildVersionSnapshotSignature', () => {
  it('одинаковые снимки дают одну сигнатуру, отсутствие формы — как пустая', () => {
    const a = buildVersionSnapshotSignature(snapshot('Договор', IN_PROGRESS, { a: 1 }));
    expect(buildVersionSnapshotSignature(snapshot('Договор', IN_PROGRESS, { a: 1 }))).toBe(a);
    expect(buildVersionSnapshotSignature(snapshot(null, IN_PROGRESS, undefined))).toBe(
      buildVersionSnapshotSignature(snapshot(null, IN_PROGRESS, {})),
    );
  });

  it('заголовок, статус и форма влияют на сигнатуру', () => {
    const base = buildVersionSnapshotSignature(snapshot('Договор', IN_PROGRESS, { a: 1 }));
    expect(buildVersionSnapshotSignature(snapshot('Другой', IN_PROGRESS, { a: 1 }))).not.toBe(base);
    expect(buildVersionSnapshotSignature(snapshot('Договор', CONCLUDED, { a: 1 }))).not.toBe(base);
    expect(buildVersionSnapshotSignature(snapshot('Договор', IN_PROGRESS, { a: 2 }))).not.toBe(
      base,
    );
  });
});

describe('resolveVersionAction — список версий от новой к старой', () => {
  const oldest = snapshot('Договор', IN_PROGRESS, { v: 1 });
  const middle = snapshot('Договор', CONCLUDED, { v: 2 });
  const newest = snapshot('Договор', IN_PROGRESS, { v: 3 });

  it('самая старая версия — создание', () => {
    expect(resolveVersionAction({ index: 2, versions: [newest, middle, oldest] })).toBe('CREATE');
  });

  it('состояние не совпадает с более старыми версиями — изменение', () => {
    expect(resolveVersionAction({ index: 0, versions: [newest, middle, oldest] })).toBe('UPDATE');
    expect(resolveVersionAction({ index: 1, versions: [newest, middle, oldest] })).toBe('UPDATE');
  });

  it('состояние вернулось к прежней версии — откат', () => {
    expect(
      resolveVersionAction({
        index: 0,
        versions: [oldest, middle, oldest],
      }),
    ).toBe('ROLLBACK');
  });
});
