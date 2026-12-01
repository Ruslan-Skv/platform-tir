import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BankEntryType, PaymentForm, Prisma } from '@prisma/client';

import {
  type NormalizedPartyName,
  normalizePartyName,
  sameParty,
} from '../../common/utils/counterparty-name.util';
import { PrismaService } from '../../database/prisma.service';
import {
  type MatchCandidate,
  type SuggestionReason,
  findSuggestion,
} from './reconciliation-matching';

/** Сопоставление способов оплаты ДП с типами зачислений банка. Наличные и
 *  переводы на ЛК не сверяются: они не приходят на расчётный счёт как оплаты
 *  договоров — их сверяет вручную супер-админ (золотая галочка в журнале ДП). */
const PAYMENT_FORM_TO_ENTRY_TYPE: Partial<Record<PaymentForm, BankEntryType>> = {
  TERMINAL: 'TERMINAL_QR',
  QR: 'TERMINAL_QR',
  INVOICE: 'INVOICE_PAYMENT',
  BANK_APP: 'TERMINAL_QR',
};

const RECONCILABLE_FORMS = Object.keys(PAYMENT_FORM_TO_ENTRY_TYPE) as PaymentForm[];

/** Названия способов — для сообщений сверки. */
const PAYMENT_FORM_LABELS: Record<PaymentForm, string> = {
  CASH: 'Наличные',
  TERMINAL: 'Терминал',
  QR: 'QR-код',
  INVOICE: 'По счёту',
  LC_TRANSFER: 'Перевод на ЛК',
  BANK_APP: 'Банк. прилож',
};

const ENTRY_TYPE_LABELS: Record<BankEntryType, string> = {
  TERMINAL_QR: 'Терминал + QR + банк прил.',
  INVOICE_PAYMENT: 'По счёту',
  LC_TRANSFER: 'Перевод на ЛК',
};

/** Допуск сравнения сумм (половина копейки). */
const EPS = 0.005;

const MANAGER_SELECT = { id: true, email: true, firstName: true, lastName: true } as const;

const MOVEMENT_INCLUDE = {
  manager: { select: MANAGER_SELECT },
} as const;

const ENTRY_INCLUDE = {
  createdBy: { select: MANAGER_SELECT },
  bankReconciliationLinks: { include: { moneyMovement: { include: MOVEMENT_INCLUDE } } },
} as const;

type MovementRow = Prisma.MoneyMovementGetPayload<{ include: typeof MOVEMENT_INCLUDE }>;

type EntryRow = Prisma.BankEntryGetPayload<{ include: typeof ENTRY_INCLUDE }>;

function movementName(
  user: { email: string; firstName: string | null; lastName: string | null } | null,
) {
  return user
    ? [user.lastName, user.firstName].filter(Boolean).join(' ').trim() || user.email
    : null;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Сегодняшний день (YYYY-MM-DD) по московскому времени — как в интерфейсе пользователя. */
function todayIso(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());
}

function toNumber(value: Prisma.Decimal | null | undefined): number {
  return value ? value.toNumber() : 0;
}

/** Валовая сумма зачисления: поступление + комиссия + возврат. */
function entryTotal(entry: {
  amount: Prisma.Decimal;
  fee: Prisma.Decimal;
  refund: Prisma.Decimal;
}): number {
  return toNumber(entry.amount) + toNumber(entry.fee) + toNumber(entry.refund);
}

function linksCovered(links: { amount: Prisma.Decimal }[]): number {
  return links.reduce((acc, link) => acc + link.amount.toNumber(), 0);
}

/** Краткая форма оплаты ДП для экрана сверки. */
function serializeMovement(row: MovementRow, linkedAmount: number, hiddenExecutors: Set<string>) {
  const amount = row.amount.toNumber();
  // Исполнитель («Мебель»): в справочнике реквизитов можно скрыть исполнителя
  // из сверки (showInReconciliation = false).
  const executorName =
    row.executorName && !hiddenExecutors.has(row.executorName) ? row.executorName : null;
  return {
    id: row.id,
    paymentDate: isoDate(row.paymentDate),
    amount: row.amount.toString(),
    paymentForm: row.paymentForm,
    /** Исполнитель ручной записи «Мебели», если он не скрыт из сверки. */
    executorName,
    contractNumber: row.contractNumber,
    customerName: row.customerName,
    managerName: movementName(row.manager),
    /** Сколько суммы оплаты уже зафиксировано связями. */
    linkedAmount: linkedAmount.toFixed(2),
    /** Остаток оплаты, не покрытый поступлениями. */
    remainder: Math.max(0, amount - linkedAmount).toFixed(2),
  };
}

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
      if (suggestionsByEntry.has(entry.id) || target <= EPS) return;
      // Переводы на ЛК не сверяются с банком даже через контрагента.
      if (crossType && entry.entryType === 'LC_TRANSFER') return;

      const entryDate = isoDate(entry.entryDate);
      const windowFrom = addDays(entryDate, -lagDays);
      const entryParty = entryPartyById.get(entry.id) ?? NO_PARTY;

      const candidates: MatchCandidate[] = [];
      for (const state of movementStates.values()) {
        if (state.remainder <= EPS || suggestedMovementIds.has(state.row.id)) continue;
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
        mismatchAmount: single && Math.abs(diff) > EPS ? diff.toFixed(2) : undefined,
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
        if (state.remainder <= EPS) continue;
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
        status: remaining <= EPS ? 'covered' : covered > EPS ? 'partial' : 'unmatched',
      };
    });

    // ── Оплаты ДП за период без поступления. ──
    const unmatchedPayments = [...movementStates.values()]
      .map(withDates)
      .filter(({ date }) => inPeriod(date))
      .filter(({ state }) => state.remainder > EPS)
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
        .filter((state) => state.remainder > EPS)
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
    if (entryRemaining <= EPS) {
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
      if (movementRemaining <= EPS) {
        throw new BadRequestException('Оплата уже полностью сверена');
      }
      // Расхождение сумм (например, из-за округления стоимостей) не блокирует
      // сверку: связь фиксируется на доступный остаток, а разница — в note.
      const requested = item.amount ?? movementRemaining;
      const amount = Math.round(Math.min(requested, movementRemaining, entryRemaining) * 100) / 100;
      if (amount <= 0) throw new BadRequestException('Сумма связи должна быть положительной');
      const mismatch = requested - amount;
      const mismatchAmount = mismatch > EPS ? Math.round(mismatch * 100) / 100 : null;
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
