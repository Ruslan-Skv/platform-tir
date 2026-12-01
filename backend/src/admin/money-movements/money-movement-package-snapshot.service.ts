import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

/** Пакет с полями, из которых строится снимок реквизитов договора в записи ДП. */
export type PackageSnapshotSource = {
  formData: unknown;
  documentObject?: { customerName: string | null } | null;
};

/** Реквизиты договора: номер и заказчик (нет значения — null). */
export type PackageContractSnapshot = {
  contractNumber: string | null;
  customerName: string | null;
};

/** Строка записи ДП, у которой сверяется снимок реквизитов договора. */
export type SnapshotRow = {
  packageId: string | null;
  sourceId: string | null;
  contractNumber: string | null;
  customerName: string | null;
};

const PACKAGE_SELECT = {
  formData: true,
  documentObject: { select: { customerName: true } },
} as const;

function nonEmpty(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function contractNumberFromFormData(formData: unknown): string | null {
  if (!formData || typeof formData !== 'object') return null;
  const contract = (formData as Record<string, unknown>).contract;
  if (!contract || typeof contract !== 'object') return null;
  return nonEmpty((contract as Record<string, unknown>).number);
}

function customerNameFromFormData(formData: unknown): string | null {
  if (!formData || typeof formData !== 'object') return null;
  const customer = (formData as Record<string, unknown>).customer;
  if (!customer || typeof customer !== 'object') return null;
  return nonEmpty((customer as Record<string, unknown>).fullName);
}

/** Реквизиты договора для записи ДП: номер и заказчик из formData пакета
 *  (заказчик — из связанного объекта, если в пакете не заполнен). */
export function contractSnapshotFromPackage(
  pkg: PackageSnapshotSource | null,
): PackageContractSnapshot {
  return {
    contractNumber: pkg ? contractNumberFromFormData(pkg.formData) : null,
    customerName: pkg
      ? (customerNameFromFormData(pkg.formData) ?? pkg.documentObject?.customerName ?? null)
      : null,
  };
}

/** Непустые реквизиты договора (пустые значения снимок не затирают) — для записи
 *  в ДП и для показа в журнале. */
export type SnapshotFields = {
  contractNumber?: string;
  customerName?: string;
};

export function snapshotFields(snapshot: PackageContractSnapshot): SnapshotFields {
  return {
    ...(snapshot.contractNumber ? { contractNumber: snapshot.contractNumber } : {}),
    ...(snapshot.customerName ? { customerName: snapshot.customerName } : {}),
  };
}

/** Снимок записи устарел: непустой реквизит пакета отличается от значения записи. */
function isSnapshotStale(row: SnapshotRow, snapshot: PackageContractSnapshot): boolean {
  return (
    (snapshot.contractNumber !== null && row.contractNumber !== snapshot.contractNumber) ||
    (snapshot.customerName !== null && row.customerName !== snapshot.customerName)
  );
}

/**
 * Снимок реквизитов договора (номер, заказчик) в записях журнала ДП по оплатам пакета.
 *
 * При проведении оплаты номер и заказчик записываются в движение снимком данных
 * договора — журнал показывает их и ищет по ним без чтения пакетов. Изменить договор
 * можно и после оплаты (например, сменить номер после отмены подписания), поэтому
 * снимок поддерживается актуальным: при сохранении договора (refreshFromPackage)
 * и при чтении журнала (liveSnapshotsFor — закрывает пути без события сохранения,
 * такие как ЭП). Ручные записи журнала номер и заказчика вводят вручную — их не трогаем.
 */
@Injectable()
export class MoneyMovementPackageSnapshotService {
  private readonly logger = new Logger(MoneyMovementPackageSnapshotService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Переписывает снимок во всех записях ДП по оплатам пакета из текущего formData
   * пакета. Пустые значения снимок не затирают: номер в пакете может быть временно
   * снят («Снять бронь»). Ошибка обновления не должна ломать сохранение договора —
   * пишем в лог. Возвращает число обновлённых записей.
   */
  async refreshFromPackage(packageId: string): Promise<number> {
    try {
      const pkg = await this.prisma.contractDocumentPackage.findFirst({
        where: { id: packageId },
        select: PACKAGE_SELECT,
      });
      return pkg ? await this.applySnapshot(packageId, pkg) : 0;
    } catch (error) {
      this.logFailure(`не удалось обновить реквизиты договора ${packageId} в журнале`, error);
      return 0;
    }
  }

  /**
   * Актуальные реквизиты договоров для строк журнала (packageId → реквизиты);
   * устаревшие снимки записей по оплатам заодно поправляет в БД. Ошибка сверки
   * не ломает журнал — возвращается пустая карта (показываем сохранённые снимки).
   */
  async liveSnapshotsFor(rows: SnapshotRow[]): Promise<Map<string, PackageContractSnapshot>> {
    const snapshots = new Map<string, PackageContractSnapshot>();
    const packageIds = [
      ...new Set(
        rows.filter((row) => row.packageId && row.sourceId).map((row) => row.packageId as string),
      ),
    ];
    if (packageIds.length === 0) return snapshots;

    try {
      // Только нужные поля formData: снимки пакетов велики, целиком для списка не нужны.
      const packages = await this.prisma.$queryRaw<
        Array<{ id: string; contractNumber: string | null; customerName: string | null }>
      >`
        SELECT p."id",
               NULLIF(TRIM(p."formData" #>> '{contract,number}'), '') AS "contractNumber",
               COALESCE(
                 NULLIF(TRIM(p."formData" #>> '{customer,fullName}'), ''),
                 o."customerName"
               ) AS "customerName"
        FROM "contract_document_packages" p
        LEFT JOIN "contract_document_objects" o ON o."id" = p."documentObjectId"
        WHERE p."id" IN (${Prisma.join(packageIds)})`;
      for (const pkg of packages) {
        snapshots.set(pkg.id, {
          contractNumber: nonEmpty(pkg.contractNumber),
          customerName: nonEmpty(pkg.customerName),
        });
      }

      const staleIds = [
        ...new Set(
          rows
            .filter((row) => {
              const live = snapshots.get(row.packageId ?? '');
              return Boolean(live) && isSnapshotStale(row, live as PackageContractSnapshot);
            })
            .map((row) => row.packageId as string),
        ),
      ];
      await Promise.all(staleIds.map((packageId) => this.refreshFromPackage(packageId)));
    } catch (error) {
      this.logFailure('не удалось сверить реквизиты договоров по строкам журнала', error);
      return new Map();
    }
    return snapshots;
  }

  /**
   * Id пакетов, у которых актуальный номер договора или заказчик содержат строку
   * поиска (без учёта регистра) — чтобы запись находилась в журнале по новому номеру
   * договора ещё до того, как её снимок обновлён.
   */
  async findPackageIdsMatching(query: string): Promise<string[]> {
    try {
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT p."id"
        FROM "contract_document_packages" p
        LEFT JOIN "contract_document_objects" o ON o."id" = p."documentObjectId"
        WHERE p."formData" #>> '{contract,number}' ILIKE ${`%${query}%`}
           OR p."formData" #>> '{customer,fullName}' ILIKE ${`%${query}%`}
           OR o."customerName" ILIKE ${`%${query}%`}`;
      return rows.map((row) => row.id);
    } catch (error) {
      this.logFailure('не удалось найти договоры по строке поиска журнала', error);
      return [];
    }
  }

  /** Пишет непустые реквизиты пакета в устаревшие записи ДП по его оплатам. */
  private async applySnapshot(packageId: string, pkg: PackageSnapshotSource): Promise<number> {
    const snapshot = contractSnapshotFromPackage(pkg);
    if (!snapshot.contractNumber && !snapshot.customerName) return 0;

    // Условия устаревших записей — по каждому непустому реквизиту: пустой или
    // отличный от пакета (Prisma `not` не захватывает NULL — добавляем явно).
    // Достаточно расхождения по одному реквизиту — поэтому OR, а не AND.
    const stale: Prisma.MoneyMovementWhereInput[] = [];
    if (snapshot.contractNumber) {
      stale.push({
        OR: [{ contractNumber: null }, { contractNumber: { not: snapshot.contractNumber } }],
      });
    }
    if (snapshot.customerName) {
      stale.push({
        OR: [{ customerName: null }, { customerName: { not: snapshot.customerName } }],
      });
    }

    const result = await this.prisma.moneyMovement.updateMany({
      where: { packageId, sourceId: { not: null }, OR: stale },
      data: snapshotFields(snapshot),
    });
    return result.count;
  }

  private logFailure(message: string, error: unknown): void {
    this.logger.error(`ДП: ${message}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
