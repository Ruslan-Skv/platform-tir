import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import {
  type NormalizedPartyName,
  normalizePartyName,
  sameParty,
} from '../../common/utils/counterparty-name.util';
import { PrismaService } from '../../database/prisma.service';
import {
  AMOUNT_EPS,
  ENTRY_INCLUDE,
  MANAGER_SELECT,
  MOVEMENT_INCLUDE,
  PAYMENT_FORM_TO_ENTRY_TYPE,
  RECONCILABLE_FORMS,
  type EntryRow,
  type MovementRow,
  addDays,
  entryTotal,
  isoDate,
  linksCovered,
  movementName,
  serializeMovement,
} from './bank-reconciliation-serialize';
import {
  type MatchCandidate,
  type SuggestionReason,
  findSuggestion,
} from './reconciliation-matching';

/** Сегодняшний день (YYYY-MM-DD) по московскому времени — как в интерфейсе пользователя. */
function todayIso(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());
}

/**
 * Сверка «Банк ↔ ДП»: расчёт за период и история зафиксированных связей (чтение).
 * Фиксация и снятие связей — BankReconciliationLinksService.
 */
@Injectable()
export class BankReconciliationService {
  constructor(private readonly prisma: PrismaService) {}

  /** Названия исполнителей, скрытых из сверки (showInReconciliation = false). */
  private async hiddenExecutorNames(): Promise<Set<string>> {
    const rows = await this.prisma.contractDocumentGlobalTemplate.findMany({
      where: { tab: 'executor_profiles' },
      select: { html: true },
    });
    const hidden = new Set<string>();
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.html) as {
          items?: { title?: string; showInReconciliation?: boolean }[];
        };
        for (const item of parsed.items ?? []) {
          if (item.title && item.showInReconciliation === false) hidden.add(item.title);
        }
      } catch {
        /* повреждённый JSON справочника — просто пропускаем */
      }
    }
    return hidden;
  }

  /**
   * Сверка за период: поступления банка с покрытием зафиксированными связями,
   * авто-предложения сопоставления (лаг + групповые зачисления) и оплаты ДП
   * без поступления (в т.ч. «в пути» — лаг ещё не истёк).
   *
   * @param dateTo конец периода; без него период открыт («Весь текущий месяц») —
   *  ограничения по дате нет, а лаг «в пути» считается от сегодняшнего дня
   */
  async preview(params: { dateFrom: string; dateTo?: string; lagDays?: number }) {
    const { dateFrom, dateTo } = params;
    const lagDays = Math.min(Math.max(params.lagDays ?? 3, 0), 14);
    const dateToBounds = dateTo ? { lte: new Date(dateTo) } : {};
    /** Оплата «в пути», пока лаг не истёк к концу периода; у открытого периода конец — сегодняшний день. */
    const transitBase = dateTo ?? todayIso();
    const inPeriod = (date: string) => date >= dateFrom && (dateTo != null ? date <= dateTo : true);

    // Исполнители «Мебели», скрытые из сверки галочкой в справочнике реквизитов.
    const hiddenExecutors = await this.hiddenExecutorNames();

    const bankWhere: Prisma.BankEntryWhereInput = {
      entryDate: { gte: new Date(dateFrom), ...dateToBounds },
    };
    const [bankEntries, dpMovements] = await Promise.all([
      this.prisma.bankEntry.findMany({
        where: bankWhere,
        include: ENTRY_INCLUDE,
        orderBy: [{ entryDate: 'asc' }, { createdAt: 'asc' }],
      }),
      // Оплаты для матчинга грузим с запасом на лаг до начала периода: зачисление
      // 1-го числа может покрывать оплату последних дней предыдущего периода.
      // Участвуют и авто-записи, и ручные проводки — не сверяются наличные (CASH)
      // и переводы на ЛК (LC_TRANSFER): их сверяет вручную супер-админ.
      this.prisma.moneyMovement.findMany({
        where: {
          deletedAt: null,
          paymentForm: { in: RECONCILABLE_FORMS },
          amount: { gt: 0 },
          paymentDate: {
            gte: new Date(addDays(dateFrom, -(lagDays + 1))),
            ...dateToBounds,
          },
        },
        include: { ...MOVEMENT_INCLUDE, bankReconciliationLinks: true },
        orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    // Остатки оплат по всем их связям (в т.ч. созданным раньше периода сверки).
    const movementIds = dpMovements.map((m) => m.id);
    const extraLinks = movementIds.length
      ? await this.prisma.bankReconciliationLink.findMany({
          where: { moneyMovementId: { in: movementIds } },
          select: { moneyMovementId: true, amount: true },
        })
      : [];
    const linkedByMovement = new Map<string, number>();
    for (const link of extraLinks) {
      linkedByMovement.set(
        link.moneyMovementId,
        (linkedByMovement.get(link.moneyMovementId) ?? 0) + link.amount.toNumber(),
      );
    }

    // Живое состояние оплат: остаток и признак полной покрытия.
    type MovementState = {
      row: MovementRow;
      linkedAmount: number;
      remainder: number;
    };
    const movementStates = new Map<string, MovementState>();
    for (const row of dpMovements) {
      const linkedAmount = linkedByMovement.get(row.id) ?? 0;
      // Оплата со связью «с расхождением» считается закрытой целиком: её
      // непокрытый «хвост» от округления не должен висеть в «без поступления» —
      // расхождение показывается в строке самого поступления.
      const hasMismatch = row.bankReconciliationLinks.some(
        (l) => (l.mismatchAmount?.toNumber() ?? 0) > 0,
      );
      movementStates.set(row.id, {
        row,
        linkedAmount: hasMismatch ? row.amount.toNumber() : linkedAmount,
        remainder: hasMismatch ? 0 : row.amount.toNumber() - linkedAmount,
      });
    }

    const serializedCache = new Map<string, ReturnType<typeof serializeMovement>>();
    const serializeState = (state: MovementState) => {
      let serialized = serializedCache.get(state.row.id);
      if (!serialized) {
        serialized = serializeMovement(state.row, state.linkedAmount, hiddenExecutors);
        serializedCache.set(state.row.id, serialized);
      }
      return serialized;
    };

    const withDates = (state: MovementState) => ({
      state,
      date: isoDate(state.row.paymentDate),
    });

    // ── Авто-предложения ──
    // Сначала зачислению подбираются оплаты того же способа (точная оплата →
    // оплаты одного дня → всё окно → оплаты контрагента → часть оплат дня →
    // округление). Затем зачислениям без предложения — оплаты других способов,
    // подтверждённые совпавшим контрагентом: тип зачисления в записи банка
    // определяется по выписке эвристически и может быть ошибочным.
    const suggestedMovementIds = new Set<string>();
    type Suggestion = {
      movements: ReturnType<typeof serializeMovement>[];
      amount: string;
      /** Расхождение до 1 ₽ (округления) для неточного предложения, иначе undefined. */
      mismatchAmount?: string;
      reason: SuggestionReason;
      /** Способ оплат не совпадает с типом зачисления — проверьте способ в записи банка. */
      crossType: boolean;
    };
    const suggestionsByEntry = new Map<string, Suggestion>();

    // Нормализованные заказчики оплат и контрагенты зачислений — для сопоставления.
    const NO_PARTY: NormalizedPartyName = normalizePartyName(null);
    const customerById = new Map<string, NormalizedPartyName>();
    for (const state of movementStates.values()) {
      customerById.set(state.row.id, normalizePartyName(state.row.customerName));
    }
    const entryPartyById = new Map<string, NormalizedPartyName>();
    for (const entry of bankEntries) {
      entryPartyById.set(entry.id, normalizePartyName(entry.counterparty));
    }

    const suggestFor = (entry: EntryRow, crossType: boolean) => {
      const target = entryTotal(entry) - linksCovered(entry.bankReconciliationLinks);
      if (suggestionsByEntry.has(entry.id) || target <= AMOUNT_EPS) return;
      // Переводы на ЛК не сверяются с банком даже через контрагента.
      if (crossType && entry.entryType === 'LC_TRANSFER') return;

      const entryDate = isoDate(entry.entryDate);
      const windowFrom = addDays(entryDate, -lagDays);
      const entryParty = entryPartyById.get(entry.id) ?? NO_PARTY;

      const candidates: MatchCandidate[] = [];
      for (const state of movementStates.values()) {
        if (state.remainder <= AMOUNT_EPS || suggestedMovementIds.has(state.row.id)) continue;
        const date = isoDate(state.row.paymentDate);
        if (date < windowFrom || date > entryDate) continue;
        const entryType = PAYMENT_FORM_TO_ENTRY_TYPE[state.row.paymentForm];
        if (!entryType) continue;
        const sameType = entryType === entry.entryType;
        // Тот же способ — обычный подбор; другой способ — только по контрагенту.
        if (crossType ? sameType : !sameType) continue;
        const customer = customerById.get(state.row.id) ?? NO_PARTY;
        const matchesCounterparty = sameParty(entryParty, customer);
        if (crossType && !matchesCounterparty) continue;
        candidates.push({
          id: state.row.id,
          date,
          remainder: state.remainder,
          customer,
          matchesCounterparty,
        });
      }
      candidates.sort((a, b) => {
        // Совпавший контрагент — первым: от порядка зависит выбор среди равнозначных наборов.
        if (a.matchesCounterparty !== b.matchesCounterparty) {
          return a.matchesCounterparty ? -1 : 1;
        }
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return b.remainder - a.remainder;
      });

      const match = findSuggestion(candidates, target, { crossType });
      if (!match) return;
      for (const candidate of match.candidates) suggestedMovementIds.add(candidate.id);
      const single = match.candidates.length === 1 ? match.candidates[0] : null;
      const diff = single ? single.remainder - target : 0;
      suggestionsByEntry.set(entry.id, {
        movements: match.candidates.map((candidate) =>
          serializeState(movementStates.get(candidate.id)!),
        ),
        reason: match.reason,
        amount: target.toFixed(2),
        mismatchAmount: single && Math.abs(diff) > AMOUNT_EPS ? diff.toFixed(2) : undefined,
        crossType,
      });
    };

    for (const entry of bankEntries) suggestFor(entry, false);
    for (const entry of bankEntries) suggestFor(entry, true);

    /** Оплаты с непокрытым остатком, чей заказчик совпадает с контрагентом зачисления. */
    const counterpartyMatchIds = (entry: EntryRow): string[] => {
      const entryParty = entryPartyById.get(entry.id);
      if (!entryParty?.core) return [];
      const ids: string[] = [];
      for (const state of movementStates.values()) {
        if (state.remainder <= AMOUNT_EPS) continue;
        if (sameParty(entryParty, customerById.get(state.row.id) ?? NO_PARTY)) {
          ids.push(state.row.id);
        }
      }
      return ids;
    };

    // ── Ответ: банк-записи с покрытием и предложениями. ──
    const entries = bankEntries.map((entry) => {
      const covered = linksCovered(entry.bankReconciliationLinks);
      const mismatchAmount = entry.bankReconciliationLinks.reduce(
        (acc, l) => acc + (l.mismatchAmount?.toNumber() ?? 0),
        0,
      );
      const total = entryTotal(entry);
      const remaining = Math.max(0, total - covered);
      const suggestion = suggestionsByEntry.get(entry.id);
      return {
        id: entry.id,
        entryDate: isoDate(entry.entryDate),
        bank: entry.bank,
        entryType: entry.entryType,
        amount: entry.amount.toString(),
        fee: entry.fee.toString(),
        refund: entry.refund.toString(),
        total: total.toFixed(2),
        counterparty: entry.counterparty,
        notes: entry.notes,
        links: entry.bankReconciliationLinks
          .slice()
          .sort(
            (a, b) => a.moneyMovement.paymentDate.getTime() - b.moneyMovement.paymentDate.getTime(),
          )
          .map((link) => ({
            id: link.id,
            amount: link.amount.toString(),
            /** Пояснение, почему зафиксирована урезанная сумма (расхождение). */
            note: link.note ?? null,
            createdAt: link.createdAt.toISOString(),
            moneyMovement: serializeState(
              movementStates.get(link.moneyMovementId) ?? {
                row: link.moneyMovement,
                linkedAmount: 0,
                remainder: link.moneyMovement.amount.toNumber(),
              },
            ),
          })),
        coveredAmount: covered.toFixed(2),
        /** Суммарное расхождение связей (округления) — показывается у «Сверено». */
        mismatchAmount: mismatchAmount.toFixed(2),
        remainingAmount: remaining.toFixed(2),
        suggestion: suggestion ?? null,
        /** Непокрытые оплаты с совпавшим заказчиком — первые кандидаты ручной привязки. */
        counterpartyMatchIds: counterpartyMatchIds(entry),
        status:
          remaining <= AMOUNT_EPS ? 'covered' : covered > AMOUNT_EPS ? 'partial' : 'unmatched',
      };
    });

    // ── Оплаты ДП за период без поступления. ──
    const unmatchedPayments = [...movementStates.values()]
      .map(withDates)
      .filter(({ date }) => inPeriod(date))
      .filter(({ state }) => state.remainder > AMOUNT_EPS)
      .filter(({ state }) => !suggestedMovementIds.has(state.row.id))
      .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1))
      .map(({ state, date }) => ({
        ...serializeState(state),
        /** Лаг ещё не истёк: поступление может прийти после конца периода. */
        inTransit: addDays(date, lagDays) > transitBase,
      }));

    // ── Итоги. ──
    const periodStates = [...movementStates.values()].filter((state) =>
      inPeriod(isoDate(state.row.paymentDate)),
    );
    const dpSum = periodStates.reduce((acc, s) => acc + s.row.amount.toNumber(), 0);
    const matchedDpSum = periodStates.reduce(
      (acc, s) => acc + Math.min(s.linkedAmount, s.row.amount.toNumber()),
      0,
    );
    const suggestedSum = [...suggestionsByEntry.values()].reduce(
      (acc, s) => acc + Number(s.amount),
      0,
    );
    const inTransitSum = unmatchedPayments
      .filter((p) => p.inTransit)
      .reduce((acc, p) => acc + Number(p.remainder), 0);
    const unmatchedDpSum =
      unmatchedPayments.reduce((acc, p) => acc + Number(p.remainder), 0) - inTransitSum;

    const bankSum = entries.reduce((acc, e) => acc + Number(e.total), 0);
    const coveredSum = entries.reduce((acc, e) => acc + Number(e.coveredAmount), 0);
    const remainingBankSum = entries.reduce((acc, e) => acc + Number(e.remainingAmount), 0);

    return {
      dateFrom,
      dateTo: dateTo ?? null,
      lagDays,
      entries,
      unmatchedPayments,
      /** Оплаты с непокрытым остатком в окне сверки — кандидаты для ручной привязки
       *  (в т.ч. предложенные автоматикой другим зачислениям и датированные до
       *  начала периода — в пределах лага). */
      candidates: [...movementStates.values()]
        .filter((state) => state.remainder > AMOUNT_EPS)
        .map(serializeState),
      totals: {
        entriesCount: entries.length,
        paymentsCount: periodStates.length,
        bankSum: bankSum.toFixed(2),
        coveredSum: coveredSum.toFixed(2),
        remainingBankSum: remainingBankSum.toFixed(2),
        dpSum: dpSum.toFixed(2),
        matchedDpSum: matchedDpSum.toFixed(2),
        suggestedSum: suggestedSum.toFixed(2),
        unmatchedDpSum: Math.max(0, unmatchedDpSum).toFixed(2),
        inTransitSum: inTransitSum.toFixed(2),
      },
    };
  }

  /** История зафиксированных связей за период (кто, когда и что сверил). */
  async listLinks(params: { dateFrom?: string; dateTo?: string; limit?: number }) {
    const where: Prisma.BankReconciliationLinkWhereInput = {};
    if (params.dateFrom || params.dateTo) {
      where.createdAt = {};
      if (params.dateFrom) where.createdAt.gte = new Date(params.dateFrom);
      if (params.dateTo) where.createdAt.lte = new Date(`${params.dateTo}T23:59:59.999Z`);
    }
    const links = await this.prisma.bankReconciliationLink.findMany({
      where,
      include: {
        bankEntry: true,
        moneyMovement: { include: MOVEMENT_INCLUDE },
        createdBy: { select: MANAGER_SELECT },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(params.limit ?? 100, 200),
    });
    const hiddenExecutors = await this.hiddenExecutorNames();
    return {
      items: links.map((link) => ({
        id: link.id,
        amount: link.amount.toString(),
        note: link.note ?? null,
        createdAt: link.createdAt.toISOString(),
        createdBy: movementName(link.createdBy),
        bankEntry: {
          id: link.bankEntry.id,
          entryDate: isoDate(link.bankEntry.entryDate),
          bank: link.bankEntry.bank,
          entryType: link.bankEntry.entryType,
        },
        moneyMovement: serializeMovement(
          link.moneyMovement,
          link.moneyMovement.amount.toNumber(),
          hiddenExecutors,
        ),
      })),
    };
  }
}
