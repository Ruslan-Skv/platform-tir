import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  addDaysUtc,
  type EffectivePeriod,
  continuousPeriodOn,
  moscowTodayIso,
  parseIsoDateOrNull,
  sortPeriods,
  validateContinuousChain,
} from '../../common/utils/effective-periods.helper';
import { PrismaService } from '../../database/prisma.service';
import { CreateInstallerDto } from './dto/create-installer.dto';
import { SaveInstallerGradesDto } from './dto/save-installer-grades.dto';
import { UpdateInstallerDto } from './dto/update-installer.dto';
import { INSTALLER_DIRECTIONS } from './installer-directions.constant';

/** Разряд используется только у мастеров направления «Ремонт». */
const REPAIR_DIRECTION = 'REPAIR';
/** Значение колонки grade, когда разряд не используется (направления без «Ремонта»). */
const GRADE_NOT_USED = '—';

const INSTALLER_INCLUDE = {
  user: {
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      role: true,
    },
  },
  gradePeriods: true,
} as const satisfies Prisma.InstallerMasterInclude;

type InstallerMasterRow = Prisma.InstallerMasterGetPayload<{ include: typeof INSTALLER_INCLUDE }>;
type GradePeriodRow = InstallerMasterRow['gradePeriods'][number];

type GradePeriodLike = EffectivePeriod & { grade: string };

/** Периоды разряда для ответов: границы «ГГГГ-ММ-ДД», в хронологическом порядке. */
function serializeGradePeriods(periods: GradePeriodRow[]) {
  return sortPeriods(periods).map((row) => ({
    id: row.id,
    grade: row.grade,
    dateFrom: row.dateFrom ? row.dateFrom.toISOString().slice(0, 10) : null,
    dateTo: row.dateTo ? row.dateTo.toISOString().slice(0, 10) : null,
  }));
}

function serializeInstaller(row: InstallerMasterRow) {
  const { gradePeriods, ...installer } = row;
  return { ...installer, gradePeriods: serializeGradePeriods(gradePeriods) };
}

/** Разряд, действующий на дату, по периодам мастера (непрерывная шкала); null — периодов нет. */
function gradeOn(periods: GradePeriodLike[], isoDate: string): string | null {
  return continuousPeriodOn(sortPeriods(periods), parseIsoDateOrNull(isoDate)!)?.grade ?? null;
}

/** Колонка grade: разряд на сегодня у мастеров «Ремонта», иначе заглушка. */
function gradeColumn(directions: string[], periods: GradePeriodLike[], todayIso: string): string {
  return directions.includes(REPAIR_DIRECTION)
    ? (gradeOn(periods, todayIso) ?? GRADE_NOT_USED)
    : GRADE_NOT_USED;
}

type ParsedGradePeriod = EffectivePeriod & { id?: string; grade: string };

/** Период из запроса: разряд и границы («конец не раньше начала»). */
function parseGradePeriod(
  input: { id?: string; grade: string; dateFrom?: string | null; dateTo?: string | null },
  label: string,
): ParsedGradePeriod {
  try {
    const dateFrom = parseIsoDateOrNull(input.dateFrom);
    const dateTo = parseIsoDateOrNull(input.dateTo);
    if (dateFrom && dateTo && dateTo < dateFrom) {
      throw new Error(`дата окончания (${input.dateTo}) раньше даты начала (${input.dateFrom})`);
    }
    const grade = input.grade.trim();
    if (!grade) throw new Error('укажите разряд');
    return { id: input.id, grade, dateFrom, dateTo };
  } catch (e) {
    throw new BadRequestException(
      `${label}: ${e instanceof Error ? e.message : 'некорректная дата'}`,
    );
  }
}

/**
 * Справочник мастеров. Разряд — периоды действия (непрерывная шкала): заказ-наряды договоров
 * считают разряд на дату договора, поэтому смена разряда не пересчитывает ранее заключённые
 * договоры. Колонка grade хранит разряд, действующий сегодня (списки, план-графы).
 */
@Injectable()
export class InstallersService {
  constructor(private readonly prisma: PrismaService) {}

  private emptyToNull(value?: string | null): string | null {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    return trimmed || null;
  }

  /** Уникальные направления в каноническом порядке справочника. */
  private normalizeDirections(raw: string[]): string[] {
    const set = new Set(raw.map((d) => d.trim()).filter(Boolean));
    const ordered = INSTALLER_DIRECTIONS.filter((d) => set.has(d));
    if (ordered.length === 0) {
      throw new BadRequestException('Укажите хотя бы одно направление');
    }
    return [...ordered];
  }

  /** Порядок как в `phones`, затем одиночный `phone` без дублей; `phone` в БД = первый номер. */
  private normalizePhones(params: { phone?: string | null; phones?: string[] | null }): {
    phone: string | null;
    phones: string[];
  } {
    if (params.phone === null && params.phones === undefined) {
      return { phone: null, phones: [] };
    }
    const out: string[] = [];
    const add = (s: string | null | undefined) => {
      const t = (s ?? '').trim();
      if (t && !out.includes(t)) out.push(t);
    };
    if (params.phones != null) {
      for (const p of params.phones) add(p);
    }
    if (params.phone !== undefined && params.phone !== null) {
      add(params.phone);
    }
    return { phone: out[0] ?? null, phones: out };
  }

  private async resolveUserId(
    userId: string | null | undefined,
  ): Promise<string | null | undefined> {
    if (userId === undefined) return undefined;
    const id = this.emptyToNull(userId);
    if (!id) return null;
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, isActive: true },
    });
    if (!user) {
      throw new BadRequestException('Пользователь для привязки не найден');
    }
    if (!user.isActive) {
      throw new BadRequestException('Нельзя привязать неактивный аккаунт');
    }
    return user.id;
  }

  private async findRow(id: string): Promise<InstallerMasterRow> {
    const installer = await this.prisma.installerMaster.findUnique({
      where: { id },
      include: INSTALLER_INCLUDE,
    });
    if (!installer) {
      throw new NotFoundException(`Installer with ID ${id} not found`);
    }
    return installer;
  }

  async create(dto: CreateInstallerDto) {
    const userId = await this.resolveUserId(dto.userId);
    const { phone, phones } = this.normalizePhones({ phone: dto.phone, phones: dto.phones });
    const directions = this.normalizeDirections(dto.directions);
    const grade = dto.grade.trim();
    const usesGrade = directions.includes(REPAIR_DIRECTION);
    const created = await this.prisma.installerMaster.create({
      data: {
        directions,
        fullName: dto.fullName.trim(),
        phone,
        phones,
        ...(userId !== undefined ? { userId } : {}),
        // Первый период разряда — «с начала учёта, бессрочно»; без «Ремонта» разряд не используется.
        grade: usesGrade ? grade : GRADE_NOT_USED,
        ...(usesGrade ? { gradePeriods: { create: { grade, dateFrom: null, dateTo: null } } } : {}),
      },
      include: INSTALLER_INCLUDE,
    });
    return serializeInstaller(created);
  }

  async findAll() {
    const rows = await this.prisma.installerMaster.findMany({
      include: INSTALLER_INCLUDE,
      orderBy: [{ fullName: 'asc' }],
    });
    return rows.map(serializeInstaller);
  }

  async findOne(id: string) {
    return serializeInstaller(await this.findRow(id));
  }

  async update(id: string, dto: UpdateInstallerDto) {
    const master = await this.findRow(id);
    const userId = dto.userId !== undefined ? await this.resolveUserId(dto.userId) : undefined;
    const phonesPatch =
      dto.phone !== undefined || dto.phones !== undefined
        ? this.normalizePhones({ phone: dto.phone, phones: dto.phones })
        : null;
    const directions =
      dto.directions !== undefined ? this.normalizeDirections(dto.directions) : master.directions;
    const todayIso = moscowTodayIso();

    return this.prisma.$transaction(async (tx) => {
      if (dto.grade !== undefined && directions.includes(REPAIR_DIRECTION)) {
        await this.applyGradePatch(tx, id, master.gradePeriods, dto.grade, todayIso);
      }
      const periods =
        dto.grade !== undefined
          ? await tx.installerMasterGrade.findMany({ where: { installerId: id } })
          : master.gradePeriods;
      const updated = await tx.installerMaster.update({
        where: { id },
        data: {
          ...(dto.directions !== undefined ? { directions } : {}),
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          grade: gradeColumn(directions, periods, todayIso),
          ...(phonesPatch ? { phone: phonesPatch.phone, phones: phonesPatch.phones } : {}),
          ...(userId !== undefined ? { userId } : {}),
        },
        include: INSTALLER_INCLUDE,
      });
      return serializeInstaller(updated);
    });
  }

  /**
   * Полный список периодов разряда мастера (непрерывная шкала): отсутствующие периоды
   * удаляются, свои обновляются по id, без id создаются. Колонка grade — разряд на сегодня.
   */
  async saveGradePeriods(id: string, dto: SaveInstallerGradesDto) {
    const master = await this.findRow(id);
    const parsed = dto.periods.map((p, i) => parseGradePeriod(p, `Период разряда №${i + 1}`));
    const chainError = validateContinuousChain(parsed);
    if (chainError) throw new BadRequestException(chainError);
    const ownIds = new Set(master.gradePeriods.map((row) => row.id));
    if (parsed.some((period) => period.id && !ownIds.has(period.id))) {
      throw new BadRequestException('Период разряда не найден');
    }

    const todayIso = moscowTodayIso();
    await this.prisma.$transaction(async (tx) => {
      const keepIds = parsed.map((period) => period.id).filter((id): id is string => Boolean(id));
      await tx.installerMasterGrade.deleteMany({
        where: { installerId: id, ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}) },
      });
      for (const period of parsed) {
        const data = { grade: period.grade, dateFrom: period.dateFrom, dateTo: period.dateTo };
        if (period.id) {
          await tx.installerMasterGrade.update({ where: { id: period.id }, data });
        } else {
          await tx.installerMasterGrade.create({ data: { installerId: id, ...data } });
        }
      }
      await tx.installerMaster.update({
        where: { id },
        data: { grade: gradeColumn(master.directions, parsed, todayIso) },
      });
    });
    return this.findOne(id);
  }

  /**
   * Разряд из PATCH — упрощённый вход (датированная смена — через saveGradePeriods):
   * периодов нет — первый период «с начала учёта, бессрочно»; иначе разряд меняется
   * с сегодняшнего дня: действующий период обрезается накануне, новый идёт до его прежнего
   * конца (если дальше уже был запланирован другой разряд). Заказ-наряды, к которым мастер
   * прикреплён раньше сегодняшнего дня, при этом не пересчитываются.
   */
  private async applyGradePatch(
    tx: Prisma.TransactionClient,
    installerId: string,
    periods: GradePeriodRow[],
    rawGrade: string,
    todayIso: string,
  ) {
    const grade = rawGrade.trim();
    if (!grade || grade === GRADE_NOT_USED) return;
    const today = parseIsoDateOrNull(todayIso)!;
    if (periods.length === 0) {
      await tx.installerMasterGrade.create({
        data: { installerId, grade, dateFrom: null, dateTo: null },
      });
      return;
    }
    const current = continuousPeriodOn(sortPeriods(periods), today);
    if (!current || current.grade === grade) return;
    if (current.dateFrom?.getTime() === today.getTime()) {
      // Действующий период начался сегодня — пустого периода не оставляем, меняем его разряд.
      await tx.installerMasterGrade.update({ where: { id: current.id }, data: { grade } });
      return;
    }
    await tx.installerMasterGrade.update({
      where: { id: current.id },
      data: { dateTo: addDaysUtc(today, -1) },
    });
    await tx.installerMasterGrade.create({
      data: { installerId, grade, dateFrom: today, dateTo: current.dateTo },
    });
  }

  async remove(id: string) {
    await this.findRow(id);
    return this.prisma.installerMaster.delete({ where: { id } });
  }
}
