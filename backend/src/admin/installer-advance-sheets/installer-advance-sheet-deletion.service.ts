import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InstallerAdvanceSheetItemStatus, Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { installerAdvanceSheetSearchWhere } from './installer-advance-sheet-search.util';
import { SHEET_INCLUDE, serializeSummary } from './installer-advance-sheet.serializer';

/** Удалённая ведомость — «замороженный» документ: править, выплачивать и комментировать её нельзя. */
export const INSTALLER_ADVANCE_SHEET_DELETED_MESSAGE =
  'Ведомость удалена — действия по ней недоступны';

/**
 * Корзина ведомостей авансов (только супер-админ): ошибочную ведомость без выданных
 * строк убирают в корзину — строки и переписка остаются в базе, из списка и из
 * невыплаченных (чипы план-графика ремонта, автообъединение за день) она пропадает.
 * Оттуда её можно восстановить; безвозвратного удаления и срока хранения нет.
 * Выделено из InstallerAdvanceSheetsService так же, как выплаты, — чтобы тот не разрастался.
 */
@Injectable()
export class InstallerAdvanceSheetDeletionService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Только без выданных строк: выплаченные строки уже создали записи журнала авансов —
   * их сначала отменяют (unpay), и только затем ведомость удаляют.
   */
  async softDelete(id: string, deletedById?: string): Promise<void> {
    const sheet = await this.prisma.installerAdvanceSheet.findUnique({
      where: { id },
      select: { deletedAt: true, items: { select: { status: true } } },
    });
    if (!sheet) {
      throw new NotFoundException('Ведомость не найдена');
    }
    if (sheet.deletedAt) {
      throw new BadRequestException('Ведомость уже удалена');
    }
    if (sheet.items.some((item) => item.status === InstallerAdvanceSheetItemStatus.PAID)) {
      throw new BadRequestException(
        'Нельзя удалить ведомость с выданными строками — сначала отмените выплаты',
      );
    }
    await this.prisma.$transaction([
      // События колокольчика «ведомость создана / пополнена» больше не актуальны.
      this.prisma.installerAdvanceSheetBellEvent.deleteMany({ where: { sheetId: id } }),
      this.prisma.installerAdvanceSheet.update({
        where: { id },
        data: { deletedAt: new Date(), deletedById: deletedById ?? null },
      }),
    ]);
  }

  /**
   * Убрать ошибочную невылаченную строку из ведомости («корзинка» в строке): строка
   * удаляется вместе с перепиской, остальные строки не пересоздаются. Единственную
   * строку ведомости без выплат убрать нельзя — такую ведомость целиком убирают
   * в корзину (softDelete); последняя невылаченная строка частично выплаченной
   * ведомости закрывает её. Сама строка в корзину не попадает — восстановить её нельзя.
   */
  async removeItem(sheetId: string, itemId: string): Promise<void> {
    const sheet = await this.prisma.installerAdvanceSheet.findUnique({
      where: { id: sheetId },
      select: { deletedAt: true, items: { select: { id: true, status: true } } },
    });
    if (!sheet) {
      throw new NotFoundException('Ведомость не найдена');
    }
    if (sheet.deletedAt) {
      throw new BadRequestException(INSTALLER_ADVANCE_SHEET_DELETED_MESSAGE);
    }
    const item = sheet.items.find((candidate) => candidate.id === itemId);
    if (!item) {
      throw new NotFoundException('Строка ведомости не найдена');
    }
    if (item.status === InstallerAdvanceSheetItemStatus.PAID) {
      throw new BadRequestException('Строка уже выплачена — сначала отмените выплату');
    }
    if (sheet.items.length === 1) {
      throw new BadRequestException(
        'Нельзя убрать единственную строку — уберите ведомость в корзину целиком',
      );
    }
    // Переписка строки удаляется каскадом; записи журнала авансов у невылаченной строки нет.
    await this.prisma.installerAdvanceSheetItem.delete({ where: { id: item.id } });
  }

  /** Сколько ведомостей в корзине (значок на кнопке корзины). */
  async trashCount(): Promise<number> {
    return this.prisma.installerAdvanceSheet.count({ where: { deletedAt: { not: null } } });
  }

  /** Корзина: недавно удалённые сверху; поиск — тот же, что в списке. */
  async findTrash(params: { search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    const where: Prisma.InstallerAdvanceSheetWhereInput = {
      deletedAt: { not: null },
      ...installerAdvanceSheetSearchWhere(params.search),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.installerAdvanceSheet.findMany({
        where,
        include: SHEET_INCLUDE,
        orderBy: { deletedAt: 'desc' },
        take: limit,
        skip: (page - 1) * limit,
      }),
      this.prisma.installerAdvanceSheet.count({ where }),
    ]);
    return {
      data: rows.map(serializeSummary),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /**
   * Вернуть ведомость из корзины: она снова в списке со статусом по строкам
   * (ожидала выплаты или вопрос). Выданных строк в ней нет — правило удаления, —
   * поэтому восстановление ничего не пересчитывает.
   */
  async restore(id: string) {
    const sheet = await this.prisma.installerAdvanceSheet.findUnique({
      where: { id },
      select: { deletedAt: true },
    });
    if (!sheet) {
      throw new NotFoundException('Ведомость не найдена');
    }
    if (!sheet.deletedAt) {
      throw new BadRequestException('Ведомость не в корзине');
    }
    const restored = await this.prisma.installerAdvanceSheet.update({
      where: { id },
      data: { deletedAt: null, deletedById: null },
      include: SHEET_INCLUDE,
    });
    return serializeSummary(restored);
  }

  /** Выплаты по удалённой ведомости не проводятся — иначе она «ожила» бы с выданными строками. */
  async assertNotDeleted(sheetId: string): Promise<void> {
    const sheet = await this.prisma.installerAdvanceSheet.findUnique({
      where: { id: sheetId },
      select: { deletedAt: true },
    });
    if (!sheet) {
      throw new NotFoundException('Ведомость не найдена');
    }
    if (sheet.deletedAt) {
      throw new BadRequestException(INSTALLER_ADVANCE_SHEET_DELETED_MESSAGE);
    }
  }
}
