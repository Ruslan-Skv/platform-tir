import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  PROJECT_TRASH_INCLUDE,
  REPAIR_SCHEDULE_TRASH_RETENTION_DAYS,
  REPAIR_SCHEDULE_TRASH_RETENTION_MS,
  filterRepairProjectsBySearch,
  repairScheduleTrashPermanentDeleteAtIso,
  withDerived,
} from './repair-schedule.shared';

@Injectable()
export class RepairSchedulesTrashService {
  constructor(private readonly prisma: PrismaService) {}

  private async purgeExpiredTrash(): Promise<void> {
    const cutoff = new Date(Date.now() - REPAIR_SCHEDULE_TRASH_RETENTION_MS);
    await this.prisma.repairScheduleProject.deleteMany({
      where: { deletedAt: { lt: cutoff } },
    });
  }

  async trashCount() {
    await this.purgeExpiredTrash();
    return this.prisma.repairScheduleProject.count({
      where: { deletedAt: { not: null } },
    });
  }

  async findTrash(params: { search?: string; page?: number; limit?: number }) {
    await this.purgeExpiredTrash();
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    // Корзина живёт не дольше срока хранения (см. purgeExpiredTrash) — строк немного,
    // поэтому поиск и пагинация в памяти: как и в списке, номер договора ищется
    // живой из пакета (как показан пользователю), а не по сохранённому снимку.
    const rows = await this.prisma.repairScheduleProject.findMany({
      where: { deletedAt: { not: null } },
      include: PROJECT_TRASH_INCLUDE,
      orderBy: { deletedAt: 'desc' },
    });
    const filtered = filterRepairProjectsBySearch(
      rows.map((row) => withDerived(row)),
      params.search,
    );
    return {
      data: filtered.slice((page - 1) * limit, page * limit).map((row) => ({
        ...row,
        permanentDeleteAt: row.deletedAt
          ? repairScheduleTrashPermanentDeleteAtIso(row.deletedAt)
          : null,
      })),
      total: filtered.length,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
      trashRetentionDays: REPAIR_SCHEDULE_TRASH_RETENTION_DAYS,
    };
  }

  async restore(id: string) {
    const project = await this.prisma.repairScheduleProject.findUnique({
      where: { id },
      include: PROJECT_TRASH_INCLUDE,
    });
    if (!project) {
      throw new NotFoundException(`Repair schedule project ${id} not found`);
    }
    if (!project.deletedAt) throw new BadRequestException('Договор не в корзине');
    if (project.packageId) {
      // У пакета мог появиться новый проект, пока этот лежал в корзине, —
      // восстановление не должно плодить второй действующий проект договора.
      const active = await this.prisma.repairScheduleProject.findFirst({
        where: { packageId: project.packageId, deletedAt: null, id: { not: id } },
        select: { id: true },
      });
      if (active) {
        throw new BadRequestException(
          'У этого договора уже есть действующий проект план-графика — сначала уберите его в корзину',
        );
      }
    }
    const restored = await this.prisma.repairScheduleProject.update({
      where: { id },
      data: { deletedAt: null, deletedById: null },
      include: PROJECT_TRASH_INCLUDE,
    });
    return withDerived(restored);
  }
}
