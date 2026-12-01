import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import {
  AMOUNT_EPS,
  ENTRY_TYPE_LABELS,
  PAYMENT_FORM_LABELS,
  PAYMENT_FORM_TO_ENTRY_TYPE,
  entryTotal,
  linksCovered,
} from './bank-reconciliation-serialize';

/**
 * Связи сверки «поступление банка ↔ оплата ДП»: фиксация и снятие.
 * Расчёт сверки за период и история связей — BankReconciliationService.
 */
@Injectable()
export class BankReconciliationLinksService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Зафиксировать связи: суммы перестают участвовать в дальнейших сверках.
   * amount по умолчанию — максимум доступного (остаток оплаты и остаток зачисления);
   * явным значением фиксируют частичное покрытие (клиент платил частями).
   * Способ оплаты ДП может не совпасть с типом зачисления (тип в записи банка
   * определяется по выписке эвристически): привязка не блокируется, а возвращает
   * предупреждение — способ записи стоит проверить в разделе «Банк».
   */
  async createLinks(
    dto: { bankEntryId: string; items: { moneyMovementId: string; amount?: number }[] },
    createdById?: string,
  ) {
    const entry = await this.prisma.bankEntry.findUnique({
      where: { id: dto.bankEntryId },
      include: { bankReconciliationLinks: true },
    });
    if (!entry) throw new NotFoundException('Поступление банка не найдено');

    const entryTotalAmount = entryTotal(entry);
    const alreadyCovered = linksCovered(entry.bankReconciliationLinks);
    let entryRemaining = entryTotalAmount - alreadyCovered;
    if (entryRemaining <= AMOUNT_EPS) {
      throw new BadRequestException('Поступление уже полностью сверено');
    }

    const movementIds = dto.items.map((item) => item.moneyMovementId);
    const movements = await this.prisma.moneyMovement.findMany({
      where: { id: { in: movementIds }, deletedAt: null },
      include: { bankReconciliationLinks: true },
    });
    const movementById = new Map(movements.map((m) => [m.id, m]));

    const prepared: {
      moneyMovementId: string;
      amount: number;
      mismatchAmount: number | null;
      note: string | null;
    }[] = [];
    /** Предупреждения о несовпадении способа оплаты ДП и типа зачисления (по одному на способ). */
    const crossTypeNotes = new Set<string>();
    for (const item of dto.items) {
      const movement = movementById.get(item.moneyMovementId);
      if (!movement) throw new NotFoundException(`Оплата ДП не найдена (${item.moneyMovementId})`);
      const expectedType = PAYMENT_FORM_TO_ENTRY_TYPE[movement.paymentForm];
      if (!expectedType) {
        throw new BadRequestException(
          `Оплата ДП способом «${PAYMENT_FORM_LABELS[movement.paymentForm] ?? movement.paymentForm}» не сверяется с банком`,
        );
      }
      if (expectedType !== entry.entryType) {
        crossTypeNotes.add(
          `Способ оплаты ДП «${PAYMENT_FORM_LABELS[movement.paymentForm]}» не совпадает с зачислением «${ENTRY_TYPE_LABELS[entry.entryType]}» — проверьте способ оплаты записи в разделе «Банк»`,
        );
      }
      const movementAmount = movement.amount.toNumber();
      const linked = linksCovered(movement.bankReconciliationLinks);
      const movementRemaining = movementAmount - linked;
      if (movementRemaining <= AMOUNT_EPS) {
        throw new BadRequestException('Оплата уже полностью сверена');
      }
      // Расхождение сумм (например, из-за округления стоимостей) не блокирует
      // сверку: связь фиксируется на доступный остаток, а разница — в note.
      const requested = item.amount ?? movementRemaining;
      const amount = Math.round(Math.min(requested, movementRemaining, entryRemaining) * 100) / 100;
      if (amount <= 0) throw new BadRequestException('Сумма связи должна быть положительной');
      const mismatch = requested - amount;
      const mismatchAmount = mismatch > AMOUNT_EPS ? Math.round(mismatch * 100) / 100 : null;
      const note =
        mismatchAmount != null
          ? `Расхождение сумм: к сопоставлению заявлено ${requested.toFixed(2)} ₽, зафиксировано ${amount.toFixed(2)} ₽ (разница ${mismatchAmount.toFixed(2)} ₽)`
          : null;
      prepared.push({ moneyMovementId: movement.id, amount, mismatchAmount, note });
      entryRemaining = Math.round((entryRemaining - amount) * 100) / 100;
    }

    for (const item of prepared) {
      await this.prisma.bankReconciliationLink.upsert({
        where: {
          bankEntryId_moneyMovementId: {
            bankEntryId: entry.id,
            moneyMovementId: item.moneyMovementId,
          },
        },
        update: { amount: item.amount, note: item.note, mismatchAmount: item.mismatchAmount },
        create: {
          bankEntryId: entry.id,
          moneyMovementId: item.moneyMovementId,
          amount: item.amount,
          note: item.note,
          mismatchAmount: item.mismatchAmount,
          createdById: createdById ?? null,
        },
      });
    }

    return {
      bankEntryId: entry.id,
      created: prepared.length,
      warnings: [...prepared.filter((p) => p.note).map((p) => p.note), ...crossTypeNotes],
    };
  }

  /** Снять фиксацию (только супер-админ): суммы вернутся в будущие сверки. */
  async removeLink(linkId: string) {
    const link = await this.prisma.bankReconciliationLink.findUnique({ where: { id: linkId } });
    if (!link) throw new NotFoundException('Связь сверки не найдена');
    await this.prisma.bankReconciliationLink.delete({ where: { id: linkId } });
    return { deleted: true };
  }

  /** Снять всю фиксацию с поступления (только супер-админ). */
  async removeAllLinks(bankEntryId: string) {
    const entry = await this.prisma.bankEntry.findUnique({
      where: { id: bankEntryId },
      include: { bankReconciliationLinks: true },
    });
    if (!entry) throw new NotFoundException('Поступление банка не найдено');
    const result = await this.prisma.bankReconciliationLink.deleteMany({
      where: { bankEntryId },
    });
    return { deleted: result.count };
  }
}
