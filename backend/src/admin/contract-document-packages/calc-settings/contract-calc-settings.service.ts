import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ContractDocumentPackageKind, Prisma } from '@prisma/client';

import { PrismaService } from '../../../database/prisma.service';
import {
  type ContractCalcSettings,
  type ContractCalcSettingsHistoryItem,
  type ContractCalcSettingsPackageLike,
  type ContractCalcSettingsRawValues,
  ContractCalcSettingsResolver,
  contractCalcSettingsHistory,
  contractCalcSettingsPeriodAt,
  contractCalcSettingsValuesOf,
  mergeContractCalcSettingsValues,
  normalizeContractCalcSettings,
  resolveContractCalcSettingsApplyMoment,
  resolveContractCalcSettingsAt,
  sortContractCalcSettingsPeriods,
} from './contract-calc-settings.resolver';

/**
 * Чтение и запись настроек расчётов с моментом начала действия. Функции вместо сервиса
 * с внедрением зависимостей — чтобы любой сервис с PrismaService мог брать значения
 * «на момент» без зависимости от модуля настроек.
 */

/** Поля периода, по которым выбираются значения «на момент». */
const PERIOD_SELECT = {
  kind: true,
  dateFrom: true,
  windowsWorkOrderMarkupPercent: true,
  ceilingsWorkOrderCornerPrice: true,
  repairWorkOrderMarkupPercent: true,
  repairWorkOrderTaxPercent: true,
  repairWorkStartMinPayPercent: true,
} satisfies Prisma.ContractDocumentCalcSettingsPeriodSelect;

/** Все периоды всех направлений: один запрос на выборку значений для любого числа договоров. */
export async function loadContractCalcSettingsResolver(
  prisma: PrismaService,
): Promise<ContractCalcSettingsResolver> {
  const periods = await prisma.contractDocumentCalcSettingsPeriod.findMany({
    select: PERIOD_SELECT,
  });
  return new ContractCalcSettingsResolver(periods);
}

/**
 * Настройки расчётов для договора: подписанный — на момент подписания, черновик —
 * действующие сейчас.
 */
export async function resolveContractCalcSettingsForPackage(
  prisma: PrismaService,
  pkg: ContractCalcSettingsPackageLike,
  now: Date = new Date(),
): Promise<ContractCalcSettings> {
  const resolver = await loadContractCalcSettingsResolver(prisma);
  return resolver.forPackage(pkg, now);
}

/** История направления с автором каждого периода — как хранится. */
async function loadContractCalcSettingsHistoryRows(
  prisma: PrismaService,
  kind: ContractDocumentPackageKind,
) {
  return prisma.contractDocumentCalcSettingsPeriod.findMany({
    where: { kind },
    select: {
      ...PERIOD_SELECT,
      id: true,
      createdAt: true,
      changedBy: { select: { firstName: true, lastName: true } },
    },
  });
}

/** История направления — от новых к старым. */
export async function listContractCalcSettingsHistory(
  prisma: PrismaService,
  kind: ContractDocumentPackageKind,
  now: Date = new Date(),
) {
  const periods = await loadContractCalcSettingsHistoryRows(prisma, kind);
  return contractCalcSettingsHistory(periods, now);
}

/**
 * Действующие значения направления, момент их последнего изменения и вся история —
 * для экрана настроек: форма показывает действующие значения, история — прошлые и будущие.
 */
export async function getContractCalcSettingsView(
  prisma: PrismaService,
  kind: ContractDocumentPackageKind,
  now: Date = new Date(),
): Promise<{
  values: ContractCalcSettings;
  /** Когда начал действовать текущий период; null — значений ещё не сохраняли. */
  updatedAt: string | null;
  history: ContractCalcSettingsHistoryItem[];
}> {
  const periods = await loadContractCalcSettingsHistoryRows(prisma, kind);
  const history = contractCalcSettingsHistory(periods, now);
  return {
    values: resolveContractCalcSettingsAt(sortContractCalcSettingsPeriods(periods), now),
    updatedAt: history.find((item) => item.status === 'ACTIVE')?.createdAt ?? null,
    history,
  };
}

/**
 * Сохраняет значения «с момента»: сейчас (дата не задана) или с начала будущей даты по Москве.
 * Периоды этого направления с того же момента и позже (уже запланированные) заменяются;
 * поля, не переданные в patch, остаются как действуют на момент применения.
 */
export async function applyContractCalcSettingsFrom(
  prisma: PrismaService,
  params: {
    kind: ContractDocumentPackageKind;
    patch: Partial<ContractCalcSettingsRawValues>;
    /** «ГГГГ-ММ-ДД» — начало будущего дня по Москве; нет — с момента сохранения. */
    applyFromDate?: string | null;
    changedById?: string | null;
    now?: Date;
  },
): Promise<{ moment: Date; values: ContractCalcSettings }> {
  const now = params.now ?? new Date();
  let moment: Date;
  try {
    moment = resolveContractCalcSettingsApplyMoment(params.applyFromDate, now);
  } catch (error) {
    throw new BadRequestException(error instanceof Error ? error.message : String(error));
  }

  const created = await prisma.$transaction(async (tx) => {
    await tx.contractDocumentCalcSettingsPeriod.deleteMany({
      where: { kind: params.kind, dateFrom: { gte: moment } },
    });
    const remaining = sortContractCalcSettingsPeriods(
      await tx.contractDocumentCalcSettingsPeriod.findMany({
        where: { kind: params.kind },
        select: PERIOD_SELECT,
      }),
    );
    const base = contractCalcSettingsValuesOf(contractCalcSettingsPeriodAt(remaining, moment));
    const values = mergeContractCalcSettingsValues(base, params.patch);
    return tx.contractDocumentCalcSettingsPeriod.create({
      data: {
        kind: params.kind,
        dateFrom: moment,
        ...values,
        changedById: params.changedById ?? null,
      },
      select: PERIOD_SELECT,
    });
  });

  return { moment: created.dateFrom, values: normalizeContractCalcSettings(created) };
}

/** Отменяет ещё не начавшийся период; действующий и прошлые не меняются. */
export async function deleteScheduledContractCalcSettingsPeriod(
  prisma: PrismaService,
  id: string,
  now: Date = new Date(),
): Promise<{ id: string }> {
  const deleted = await prisma.contractDocumentCalcSettingsPeriod.deleteMany({
    where: { id, dateFrom: { gt: now } },
  });
  if (deleted.count === 0) {
    const exists = await prisma.contractDocumentCalcSettingsPeriod.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Период настроек не найден');
    throw new BadRequestException(
      'Отменить можно только ещё не начавшийся период: настройки прошлых договоров не меняются',
    );
  }
  return { id };
}
