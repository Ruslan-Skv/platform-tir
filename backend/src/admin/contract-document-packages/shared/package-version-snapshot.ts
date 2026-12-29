import { ContractDocumentPackageStatus } from '@prisma/client';

/** Снимок пакета в журнале версий: заголовок, статус и форма целиком. */
export type PackageVersionSnapshot = {
  title: string | null;
  status: ContractDocumentPackageStatus;
  formData: unknown;
};

/** Сигнатура снимка: по ней журнал не хранит подряд одинаковые состояния и распознаёт откат. */
export function buildVersionSnapshotSignature(snapshot: PackageVersionSnapshot): string {
  return JSON.stringify({
    title: snapshot.title ?? null,
    status: snapshot.status,
    formData: snapshot.formData ?? {},
  });
}

/**
 * Действие журнала по позиции версии среди более старых (список — от новой к старой):
 * самая старая — создание; состояние совпадает с более старой версией — откат; иначе изменение.
 */
export function resolveVersionAction(args: {
  index: number;
  versions: PackageVersionSnapshot[];
}): 'CREATE' | 'UPDATE' | 'ROLLBACK' {
  const { index, versions } = args;
  if (index === versions.length - 1) return 'CREATE';
  const currentSignature = buildVersionSnapshotSignature(versions[index]);
  for (let i = index + 2; i < versions.length; i += 1) {
    if (buildVersionSnapshotSignature(versions[i]) === currentSignature) {
      return 'ROLLBACK';
    }
  }
  return 'UPDATE';
}
