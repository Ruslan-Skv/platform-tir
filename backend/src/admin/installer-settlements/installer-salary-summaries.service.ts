import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import type { ContractCalcSettingsPackageLike } from '../contract-document-packages/calc-settings/contract-calc-settings.resolver';
import { loadContractCalcSettingsResolver } from '../contract-document-packages/calc-settings/contract-calc-settings.service';
import {
  type InstallerSalaryAdvanceRow,
  type InstallerSalarySummary,
  computeInstallerAccrual,
  isProductLikeKind,
  summarizeInstallerSalary,
} from './installer-accrual';
import { loadInstallerGradeResolver } from './installer-grade-resolver';

/**
 * Сводки з/п по договорам для колонок «З/п» план-графиков (ремонт, ОДПЖ):
 * полная начисленная з/п (итоги заказ-нарядов мастеров), выданные авансы
 * и их журнал (подсказка колонки). Один сервис на оба раздела — чтобы расчёт
 * и округления не разъезжались.
 */
@Injectable()
export class InstallerSalarySummariesService {
  constructor(private readonly prisma: PrismaService) {}

  async byPackages(
    packages: Array<{ id: string } & ContractCalcSettingsPackageLike>,
  ): Promise<Map<string, InstallerSalarySummary>> {
    const result = new Map<string, InstallerSalarySummary>();
    if (packages.length === 0) return result;

    const [advanceRows, installers, gradeResolver, calcSettings] = await Promise.all([
      this.prisma.contractDocumentPackageInstallerAdvance.findMany({
        where: { packageId: { in: packages.map((p) => p.id) } },
        select: {
          id: true,
          packageId: true,
          installerId: true,
          installerName: true,
          paidAt: true,
          amount: true,
          paymentMethod: true,
          note: true,
          createdBy: { select: { firstName: true, lastName: true, email: true } },
        },
        orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.installerMaster.findMany({ select: { id: true, fullName: true } }),
      loadInstallerGradeResolver(this.prisma, { packageIds: packages.map((p) => p.id) }),
      loadContractCalcSettingsResolver(this.prisma),
    ]);

    // Суммы выплат и журналы по договорам; живое имя мастера приоритетнее снимка записи.
    const liveNameById = new Map(installers.map((installer) => [installer.id, installer.fullName]));
    const paidByPackage = new Map<string, number>();
    const journalByPackage = new Map<string, InstallerSalaryAdvanceRow[]>();
    for (const row of advanceRows) {
      const amount = row.amount.toNumber();
      paidByPackage.set(row.packageId, (paidByPackage.get(row.packageId) ?? 0) + amount);
      const journal = journalByPackage.get(row.packageId) ?? [];
      journal.push({
        id: row.id,
        installerId: row.installerId,
        paidAt: row.paidAt.toISOString().slice(0, 10),
        amount,
        installerName:
          (row.installerId ? liveNameById.get(row.installerId) : null) ?? row.installerName ?? null,
        paymentMethod: row.paymentMethod,
        note: row.note,
        createdByName: row.createdBy
          ? [row.createdBy.firstName, row.createdBy.lastName].filter(Boolean).join(' ').trim() ||
            row.createdBy.email
          : null,
      });
      journalByPackage.set(row.packageId, journal);
    }

    for (const pkg of packages) {
      // Наценка заказ-наряда и цена угла товарного направления — на момент подписания договора:
      // смена настройки не пересчитывает з/п по заключённым договорам.
      const settings = isProductLikeKind(pkg.kind) ? calcSettings.forPackage(pkg) : null;
      const accrued = computeInstallerAccrual({
        kind: pkg.kind,
        formData: pkg.formData,
        ...(settings
          ? {
              productMarkupPercent: settings.windowsWorkOrderMarkupPercent,
              ceilingsCornerPrice: settings.ceilingsWorkOrderCornerPrice,
            }
          : {}),
        // Разряд мастера — на дату прикрепления к заказ-наряду договора (переопределение для
        // договора применится в расчёте): смена разряда в справочнике не пересчитывает прежних назначений.
        installerGradeById: gradeResolver.gradesForContract(pkg.formData, pkg.id),
      });
      result.set(
        pkg.id,
        summarizeInstallerSalary(
          accrued,
          paidByPackage.get(pkg.id) ?? 0,
          journalByPackage.get(pkg.id) ?? [],
        ),
      );
    }
    return result;
  }
}
