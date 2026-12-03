import { SalaryRole } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { round2, toDateIso, toNum } from '../salary.constants';
import { type CategoryRatesValues, type SalaryRateResolver } from './salary-rate-resolver';

/** Связи договора з/п, нужные для построения строк расчёта. */
export const CONTRACT_CALC_INCLUDE = {
  office: { select: { id: true, name: true } },
  category: true,
  manager: { select: { id: true, firstName: true, lastName: true } },
  surveyor: { select: { id: true, firstName: true, lastName: true } },
  extraBills: { orderBy: { date: 'asc' as const } },
} as const;

export type SalaryCalcContract = Prisma.SalaryContractGetPayload<{
  include: typeof CONTRACT_CALC_INCLUDE;
}>;

/** Строка расчёта по договору за период — результат buildSalaryCalcRows. */
export type SalaryCalcRow = ReturnType<typeof buildSalaryCalcRows>[number];

/** Ставки на дату события: ставки направления с учётом правила офиса и переопределения договора. */
export type ResolvedRates = CategoryRatesValues & {
  /** Множитель «нет» (налог из фондов на дату события). */
  netFactor: number;
};

/** Часть з/п по договору — событие периода и ставка на его дату. */
export type SalaryRatePart = {
  kind: 'sign' | 'close' | 'extra';
  /** Дата события, на которую взята ставка. */
  date: string;
  /** Сумма доли менеджера по этому событию. */
  amount: number;
  percents: { manager: number; surveyor: number; vs: number; brigadier: number };
  split: { sign: number; close: number };
  netFactor: number;
  /** Доли фондов этого события: начислено и к выплате. */
  vsAmount: number;
  vsAmountNet: number;
  brigadierAmount: number;
  brigadierAmountNet: number;
  /** Получатели фондов на дату события. */
  lead: SalaryFundRecipient;
  brigadierPerson: SalaryFundRecipient;
};

/** Получатель фонда на дату события (id и ФИО); null — не назначен. */
export type SalaryFundRecipient = {
  userId: string | null;
  userName: string | null;
};

const DEFAULT_PERCENT_KEY = {
  [SalaryRole.MANAGER]: 'managerPercent',
  [SalaryRole.SURVEYOR]: 'surveyorPercent',
  [SalaryRole.LEAD_SPECIALIST]: 'vsPercent',
  [SalaryRole.BRIGADIER]: 'brigadierPercent',
} as const;

/**
 * Строки расчёта по договорам периода: ставка каждой части берётся на дату события
 * (заключение / закрытие / доп. соглашение) по приоритету
 * «переопределение договора → правило офиса → правило всех офисов → направление»,
 * производные фонды (замерщик, ВС, бригадир) и налог считаются по ставке своей части.
 * Если на все события периода действовали одинаковые ставки — формулы прежние.
 */
export function buildSalaryCalcRows(input: {
  contracts: SalaryCalcContract[];
  resolver: SalaryRateResolver;
  from: Date;
  to: Date;
  /** Даты набора минимальной предоплаты по пакетам (для авто-договоров). */
  prepaidByPackage: Map<string, Date | null>;
  /** Оплачено деньгами по пакетам (для авто-договоров). */
  paidByPackage: Map<string, number>;
}) {
  const { contracts, resolver, prepaidByPackage, paidByPackage } = input;
  const from = input.from.getTime();
  const to = input.to.getTime();
  const inPeriod = (d: Date | null | undefined) => !!d && d.getTime() >= from && d.getTime() <= to;

  return contracts.map((contract) => {
    const category = contract.category;
    /** Ставки направления с учётом правила и переопределения — на дату. */
    const rateCardAt = (date: Date): ResolvedRates => {
      const rates = resolver.categoryRatesAt(category.id, date);
      const resolvePercent = (role: SalaryRole, override: Prisma.Decimal | null) => {
        if (override !== null && override !== undefined) return toNum(override);
        const byOffice = resolver.rulePercentAt(category.id, contract.officeId, role, date);
        if (byOffice !== null) return byOffice;
        const common = resolver.rulePercentAt(category.id, '*', role, date);
        if (common !== null) return common;
        return rates[DEFAULT_PERCENT_KEY[role]];
      };
      return {
        ...rates,
        managerPercent: resolvePercent(SalaryRole.MANAGER, contract.managerPercentOverride),
        surveyorPercent: resolvePercent(SalaryRole.SURVEYOR, contract.surveyorPercentOverride),
        vsPercent: resolvePercent(SalaryRole.LEAD_SPECIALIST, contract.vsPercentOverride),
        brigadierPercent: resolvePercent(SalaryRole.BRIGADIER, contract.brigadierPercentOverride),
        netFactor: resolver.globalParamsAt(date).netFactor,
      };
    };

    const base = toNum(contract.baseAmount);

    // Минимальная предоплата: пока она не внесена, з/п по договору не считается
    // никому («бронь» без старта исполнения). После внесения доля «при заключении»
    // приходится на месяц даты набора предоплаты (а не дату подписания).
    // Порог предоплаты берётся на дату заключения договора.
    const minPrepaidPercent = resolver.categoryRatesAt(
      category.id,
      contract.signedAt ?? contract.createdAt,
    ).minPrepaidPercent;
    const prepaidReachedAt = contract.sourcePackageId
      ? (prepaidByPackage.get(contract.sourcePackageId) ?? null)
      : contract.prepaidReachedAt;
    const requiresPrepaid = minPrepaidPercent > 0;
    const prepaidOk = !requiresPrepaid || prepaidReachedAt !== null;
    const signDate =
      requiresPrepaid && prepaidReachedAt
        ? laterOf(contract.signedAt, prepaidReachedAt)
        : contract.signedAt;

    const signedIn = prepaidOk && inPeriod(signDate);
    const closedIn = prepaidOk && inPeriod(contract.closedAt);
    const extraBillsInPeriod = prepaidOk ? contract.extraBills.filter((b) => inPeriod(b.date)) : [];
    const extraBase = extraBillsInPeriod.reduce((sum, b) => sum + toNum(b.amount), 0);

    // События периода: каждое со своей ставкой и своим получателем фондов
    type Event = {
      kind: SalaryRatePart['kind'];
      date: Date;
      amount: number;
      rates: ResolvedRates;
      lead: SalaryFundRecipient;
      brigadierPerson: SalaryFundRecipient;
    };
    const events: Event[] = [];
    if (signedIn && signDate) {
      const rates = rateCardAt(signDate);
      events.push({
        kind: 'sign',
        date: signDate,
        amount: base * (rates.managerPercent / 100) * rates.splitSign,
        rates,
        lead: recipientOf(resolver.leadAt(category.id, signDate)),
        brigadierPerson: recipientOf(resolver.brigadierAt(signDate)),
      });
    }
    if (closedIn && contract.closedAt) {
      const rates = rateCardAt(contract.closedAt);
      events.push({
        kind: 'close',
        date: contract.closedAt,
        amount: base * (rates.managerPercent / 100) * rates.splitClose,
        rates,
        lead: recipientOf(resolver.leadAt(category.id, contract.closedAt)),
        brigadierPerson: recipientOf(resolver.brigadierAt(contract.closedAt)),
      });
    }
    for (const bill of extraBillsInPeriod) {
      const rates = rateCardAt(bill.date);
      events.push({
        kind: 'extra',
        date: bill.date,
        amount: toNum(bill.amount) * (rates.managerPercent / 100),
        rates,
        lead: recipientOf(resolver.leadAt(category.id, bill.date)),
        brigadierPerson: recipientOf(resolver.brigadierAt(bill.date)),
      });
    }

    const uniform = events.every(
      (e) =>
        e.rates.managerPercent === events[0]!.rates.managerPercent &&
        e.rates.surveyorPercent === events[0]!.rates.surveyorPercent &&
        e.rates.vsPercent === events[0]!.rates.vsPercent &&
        e.rates.brigadierPercent === events[0]!.rates.brigadierPercent &&
        e.rates.netFactor === events[0]!.rates.netFactor,
    );

    const managerName =
      contract.managerName ||
      [contract.manager?.lastName, contract.manager?.firstName].filter(Boolean).join(' ').trim() ||
      null;
    const surveyorName =
      contract.surveyorName ||
      [contract.surveyor?.lastName, contract.surveyor?.firstName]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      null;
    // Нет замерщика (замера не было или он не указан) — з/п за замер не считается и никому не переходит.
    const hasSurveyor = contract.surveyorHandled && surveyorName != null;

    let managerAmount: number;
    let surveyorAmount: number;
    let vsAmount: number;
    let brigadierAmount: number;
    let surveyorAmountNet: number;
    let vsAmountNet: number;
    let brigadierAmountNet: number;
    let netFactor: number;
    let signPart: number;
    let closePart: number;
    let extraPart: number;

    if (uniform) {
      // Одинаковые ставки на все события — прежние формулы (итог округляется один раз)
      const rates = events[0]?.rates;
      const managerPercent = rates?.managerPercent ?? 0;
      // Замерщик/ВС/бригадир — пропорционально ставке менеджера (как в таблице: зп × %свой / %мен).
      const scale = managerPercent > 0 ? 1 / (managerPercent / 100) : 0;
      signPart = events.filter((e) => e.kind === 'sign').reduce((s, e) => s + e.amount, 0);
      closePart = events.filter((e) => e.kind === 'close').reduce((s, e) => s + e.amount, 0);
      extraPart = events.filter((e) => e.kind === 'extra').reduce((s, e) => s + e.amount, 0);
      managerAmount = round2(signPart + closePart + extraPart);
      surveyorAmount = hasSurveyor
        ? round2(managerAmount * scale * ((rates?.surveyorPercent ?? 0) / 100))
        : 0;
      vsAmount = round2(managerAmount * scale * ((rates?.vsPercent ?? 0) / 100));
      brigadierAmount = round2(managerAmount * scale * ((rates?.brigadierPercent ?? 0) / 100));
      netFactor = rates?.netFactor ?? 1;
      surveyorAmountNet = round2(surveyorAmount * netFactor);
      vsAmountNet = round2(vsAmount * netFactor);
      brigadierAmountNet = round2(brigadierAmount * netFactor);
    } else if (events.length > 0) {
      // Ставки менялись внутри периода — фонды считаются по ставке каждого события
      let surveyorSum = 0;
      let vsSum = 0;
      let brigadierSum = 0;
      let surveyorNetSum = 0;
      let vsNetSum = 0;
      let brigadierNetSum = 0;
      let netWeighted = 0;
      signPart = 0;
      closePart = 0;
      extraPart = 0;
      for (const e of events) {
        const scale = e.rates.managerPercent > 0 ? 1 / (e.rates.managerPercent / 100) : 0;
        const surveyorPart = hasSurveyor ? e.amount * scale * (e.rates.surveyorPercent / 100) : 0;
        const vsPart = e.amount * scale * (e.rates.vsPercent / 100);
        const brigadierPart = e.amount * scale * (e.rates.brigadierPercent / 100);
        surveyorSum += surveyorPart;
        vsSum += vsPart;
        brigadierSum += brigadierPart;
        surveyorNetSum += surveyorPart * e.rates.netFactor;
        vsNetSum += vsPart * e.rates.netFactor;
        brigadierNetSum += brigadierPart * e.rates.netFactor;
        netWeighted += e.amount * e.rates.netFactor;
        if (e.kind === 'sign') signPart += e.amount;
        else if (e.kind === 'close') closePart += e.amount;
        else extraPart += e.amount;
      }
      const total = signPart + closePart + extraPart;
      managerAmount = round2(total);
      surveyorAmount = round2(surveyorSum);
      vsAmount = round2(vsSum);
      brigadierAmount = round2(brigadierSum);
      netFactor =
        total > 0 ? Math.round((netWeighted / total) * 10000) / 10000 : events[0]!.rates.netFactor;
      surveyorAmountNet = round2(surveyorNetSum);
      vsAmountNet = round2(vsNetSum);
      brigadierAmountNet = round2(brigadierNetSum);
    } else {
      // В периоде нет событий договора (например, ожидается предоплата) — нули
      signPart = 0;
      closePart = 0;
      extraPart = 0;
      managerAmount = 0;
      surveyorAmount = 0;
      vsAmount = 0;
      brigadierAmount = 0;
      netFactor = 1;
      surveyorAmountNet = 0;
      vsAmountNet = 0;
      brigadierAmountNet = 0;
    }

    // Разбиение фондов строки по событиям и получателям: точная доля каждого события — по
    // ставке своей даты, с её налогом; возврат (отрицательное событие) — с минусом тому, кто
    // был получателем на его дату. Сумма долей по событиям равна итогу строки до копейки
    // (он округляется отдельно), итоги строки при этом не меняются.
    const fundShare = (e: Event, percent: number) => {
      const scale = e.rates.managerPercent > 0 ? 1 / (e.rates.managerPercent / 100) : 0;
      const amount = e.amount * scale * (percent / 100);
      return { amount, amountNet: amount * e.rates.netFactor };
    };
    const vsSplit = splitFundByShares(
      vsAmount,
      vsAmountNet,
      events.map((e) => ({ ...e.lead, ...fundShare(e, e.rates.vsPercent) })),
    );
    const brigadierSplit = splitFundByShares(
      brigadierAmount,
      brigadierAmountNet,
      events.map((e) => ({
        ...e.brigadierPerson,
        ...fundShare(e, e.rates.brigadierPercent),
      })),
    );
    /** Фонд ВС строки по получателям (ведущим на дату события). */
    const vsParts = vsSplit.byRecipient;
    /** Бригадирский фонд строки по получателям (бригадирам на дату события). */
    const brigadierParts = brigadierSplit.byRecipient;

    // Полная стоимость (договор + все доп. соглашения) — база 100% для колонки «Оплачено».
    const fullAmount = round2(base + contractSum(contract));

    // Ставки для отображения: на дату начала расчёта по договору, если заключение в периоде;
    // иначе — на дату первого события периода (закрытие / доп. соглашение).
    const displayDate =
      signedIn && signDate ? signDate : (events[0]?.date ?? signDate ?? contract.createdAt);
    const display = rateCardAt(displayDate);

    return {
      id: contract.id,
      officeId: contract.officeId,
      officeName: contract.office.name,
      categoryId: category.id,
      categoryCode: category.code,
      categoryName: category.name,
      number: contract.number,
      signedAt: toDateIso(contract.signedAt),
      closedAt: toDateIso(contract.closedAt),
      /** Дата внесения минимальной предоплаты (старт расчёта з/п); null — не требуется/не внесена. */
      prepaidReachedAt: toDateIso(prepaidReachedAt),
      /** Минимальная предоплата направления на дату заключения, % (0 — не требуется). */
      minPrepaidPercent,
      /** Минимальная предоплата требуется, но ещё не внесена — з/п не считается. */
      awaitingPrepaid: requiresPrepaid && !prepaidOk,
      /** Дата, к которой отнесена доля «при заключении» (с учётом сдвига на предоплату). */
      signDate: toDateIso(signDate),
      customerName: contract.customerName,
      managerId: contract.managerId,
      managerName,
      /** Кому фактически начислена доля менеджера (заполняет расчёт после подмен). */
      creditedManagers: [] as SalaryCreditManager[],
      /** Часть суммы ушла подменяющему за этого менеджера (бейдж «подмена»). */
      substitutionApplied: false,
      surveyorId: contract.surveyorId,
      surveyorName,
      managerHandled: contract.managerHandled,
      surveyorHandled: contract.surveyorHandled,
      baseAmount: base,
      /** Оплачено деньгами по договору (null — ручная запись без пакета). */
      paidAmount: contract.sourcePackageId
        ? (paidByPackage.get(contract.sourcePackageId) ?? 0)
        : null,
      /** Оплачено, % от полной стоимости с учётом доп. соглашений (null — нет данных/нулевая стоимость). */
      paidPercent:
        contract.sourcePackageId && fullAmount > 0
          ? round2(((paidByPackage.get(contract.sourcePackageId) ?? 0) / fullAmount) * 100)
          : null,
      extraBillsAmount: round2(extraBase),
      extraBills: extraBillsInPeriod.map((bill) => {
        const event = events.find(
          (e) => e.kind === 'extra' && e.date.getTime() === bill.date.getTime(),
        );
        return {
          date: toDateIso(bill.date),
          amount: round2(toNum(bill.amount)),
          /** Ставка менеджера на дату доп. соглашения, %. */
          percent: event?.rates.managerPercent ?? display.managerPercent,
        };
      }),
      percents: {
        manager: display.managerPercent,
        surveyor: display.surveyorPercent,
        vs: display.vsPercent,
        brigadier: display.brigadierPercent,
      },
      split: { sign: display.splitSign, close: display.splitClose },
      /** Множитель «нет» договора: единый на все события или средневзвешенный, если ставки менялись. */
      netFactor,
      /** Ставки частей договора: событие, дата, ставка на эту дату. */
      rateParts: events.map(
        (e, index): SalaryRatePart => ({
          kind: e.kind,
          date: toDateIso(e.date) ?? '',
          amount: round2(e.amount),
          percents: {
            manager: e.rates.managerPercent,
            surveyor: e.rates.surveyorPercent,
            vs: e.rates.vsPercent,
            brigadier: e.rates.brigadierPercent,
          },
          split: { sign: e.rates.splitSign, close: e.rates.splitClose },
          netFactor: e.rates.netFactor,
          // Доли фондов события — из разбиения итога строки (сумма по событиям = итогу)
          vsAmount: vsSplit.perShare[index]?.amount ?? 0,
          vsAmountNet: vsSplit.perShare[index]?.amountNet ?? 0,
          brigadierAmount: brigadierSplit.perShare[index]?.amount ?? 0,
          brigadierAmountNet: brigadierSplit.perShare[index]?.amountNet ?? 0,
          lead: e.lead,
          brigadierPerson: e.brigadierPerson,
        }),
      ),
      /** На события периода действовали разные ставки или налог. */
      ratesChanged: !uniform,
      parts: { sign: round2(signPart), close: round2(closePart), extra: round2(extraPart) },
      managerAmount,
      surveyorAmount,
      vsAmount,
      brigadierAmount,
      /** Суммы к выплате (за вычетом налога на дату события). */
      surveyorAmountNet,
      vsAmountNet,
      brigadierAmountNet,
      /** Фонд ВС строки по получателям — ведущим специалистам на дату каждого события
       *  (смена ведущего внутри периода делит фонд; сумма частей = vsAmount / vsAmountNet). */
      vsParts,
      /** Бригадирский фонд строки по получателям — бригадирам на дату события. */
      brigadierParts,
      signedInPeriod: signedIn,
      closedInPeriod: closedIn,
      totalAmount: fullAmount,
    };
  });
}

/** Кому начислена доля з/п менеджера по договору. Совпадает с менеджером договора,
 *  кроме периода подмены (отпуск/больничный) — тогда часть/вся сумма уходит
 *  подменяющему с пометкой, за кого она начислена. */
export type SalaryCreditManager = {
  userId: string | null;
  userName: string | null;
  amount: number;
  /** Заполнено, когда сумма начислена подменяющему за отсутствующего менеджера. */
  substitutedForManagerId: string | null;
  substitutedForManagerName: string | null;
};

/** Полная стоимость договора с учётом всех доп. соглашений (для справки). */
function contractSum(contract: { extraBills: Array<{ amount: Prisma.Decimal }> }): number {
  return contract.extraBills.reduce((s, b) => s + toNum(b.amount), 0);
}

/** Поздняя из двух дат (null-компоненты игнорируются). */
function laterOf(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

/** Получатель фонда как «id + ФИО» для ответа; null-поля — не назначен. */
export function recipientOf(
  person: { id: string; firstName: string | null; lastName: string | null } | null,
): SalaryFundRecipient {
  return {
    userId: person?.id ?? null,
    userName: [person?.lastName, person?.firstName].filter(Boolean).join(' ').trim() || null,
  };
}

/** Точная (до округления) доля фонда одного события: получатель на дату события
 *  (не назначен — null-поля), начислено и к выплате (с налогом даты события).
 *  Доля возврата (отрицательного события) отрицательная. */
export type FundShare = SalaryFundRecipient & { amount: number; amountNet: number };

/** Часть фонда, начисленная получателю за период: начислено и к выплате. */
export type SalaryFundPart = {
  userId: string;
  userName: string | null;
  amount: number;
  amountNet: number;
};

/**
 * Сумма в копейках по точным долям: каждая доля округляется вниз до копейки, остаток
 * округления итога уходит долям с наибольшей дробной частью, нехватка — с наименьшей.
 * Итог считается отдельно от слагаемых (округление дважды или по строкам), поэтому остаток
 * может быть больше одной копейки на долю — раздаётся по кругу, пока не кончится.
 * Нулевые доли получают остаток последними, из нехватки не вычитаются. Доли знаковые,
 * сумма равна total до копейки.
 */
function allocateCents(total: number, shares: number[]): number[] {
  const floorCents = (share: number) => Math.floor(share * 100 + 1e-6);
  const cents = shares.map(floorCents);
  let rest = Math.round(total * 100) - cents.reduce((s, c) => s + c, 0);
  const byRemainder = shares
    .map((share, index) => ({
      index,
      // Ненулевые доли — раньше нулевых, среди тех и других — по убыванию дробной части
      rank: (share !== 0 ? 2 : 0) + (share * 100 - floorCents(share)),
    }))
    .sort((a, b) => b.rank - a.rank)
    .map(({ index }) => index);
  for (let i = 0; rest > 0 && byRemainder.length > 0; i = (i + 1) % byRemainder.length) {
    cents[byRemainder[i]!]! += 1;
    rest -= 1;
  }
  const donors = byRemainder
    .slice()
    .reverse()
    .filter((index) => cents[index] !== 0);
  for (let i = 0; rest < 0 && donors.length > 0; i = (i + 1) % donors.length) {
    cents[donors[i]!]! -= 1;
    rest += 1;
  }
  return cents;
}

/**
 * Разбиение итога фонда по долям (событий или получателей) до копейки: возвращает долю
 * каждой части и свёртку по получателям. Один получатель на все части получает весь итог.
 */
export function splitFundByShares(total: number, totalNet: number, shares: FundShare[]) {
  const grossCents = allocateCents(
    total,
    shares.map((share) => share.amount),
  );
  const netCents = allocateCents(
    totalNet,
    shares.map((share) => share.amountNet),
  );
  const perShare = shares.map((_, index) => ({
    amount: round2(grossCents[index]! / 100),
    amountNet: round2(netCents[index]! / 100),
  }));
  // Свёртка по получателям: один человек может вести несколько событий строки.
  // «Не назначен» получателем не является — его доля в разрез не попадает.
  const byRecipientMap = new Map<string, SalaryFundPart>();
  shares.forEach((share, index) => {
    const part = perShare[index]!;
    if (!share.userId || (part.amount === 0 && part.amountNet === 0)) return;
    const group = byRecipientMap.get(share.userId) ?? {
      userId: share.userId,
      userName: share.userName,
      amount: 0,
      amountNet: 0,
    };
    group.amount = round2(group.amount + part.amount);
    group.amountNet = round2(group.amountNet + part.amountNet);
    byRecipientMap.set(share.userId, group);
  });
  return { perShare, byRecipient: [...byRecipientMap.values()] };
}
