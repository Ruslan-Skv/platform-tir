import { BadRequestException } from '@nestjs/common';

/**
 * Замена актов договора (чистые функции, без обращения к БД): менеджер прикрепил
 * неверный акт — супер-админ открывает для конкретного акта одноразовое разрешение,
 * после чего акт можно заменить (новая дата и файл).
 */

/** Акты, прикрепляемые вручную и доступные для замены. */
export const CONTRACT_ACT_KINDS = ['workStart', 'contractClose'] as const;

export type ContractActKind = (typeof CONTRACT_ACT_KINDS)[number];

export type ContractActReplacementGrant = {
  grantedById: string | null;
  grantedAt: string;
};

/** Открытые (не израсходованные) разрешения на замену — по одному на каждый акт договора. */
export type ContractActReplacementGrants = Partial<
  Record<ContractActKind, ContractActReplacementGrant>
>;

const ACT_FIELDS: Record<
  ContractActKind,
  { stageTab: string; signedAt: string; photoUrl: string; label: string; labelGenitive: string }
> = {
  workStart: {
    stageTab: 'actStart',
    signedAt: 'repairWorkStartActSignedAt',
    photoUrl: 'repairWorkStartActPhotoUrl',
    label: 'Акт начала работ',
    labelGenitive: 'акта начала работ',
  },
  contractClose: {
    stageTab: 'actAcceptance',
    signedAt: 'repairContractCloseActSignedAt',
    photoUrl: 'repairContractCloseActPhotoUrl',
    label: 'Акт сдачи-приёмки',
    labelGenitive: 'акта сдачи-приёмки',
  },
};

/** Этапный таб ЭП, подписанная сессия которого подтверждает этот акт. */
export function contractActStageTab(act: ContractActKind): string {
  return ACT_FIELDS[act].stageTab;
}

/** Название акта для начала сообщения («Акт начала работ»). */
export function contractActLabel(act: ContractActKind): string {
  return ACT_FIELDS[act].label;
}

/** Название акта внутри сообщения («замена акта начала работ»). */
export function contractActLabelGenitive(act: ContractActKind): string {
  return ACT_FIELDS[act].labelGenitive;
}

function plainObject(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null;
}

function trimmedString(form: Record<string, unknown> | null, key: string): string {
  const value = form?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

/** Фото акта прикреплено: заменить можно только уже прикреплённый акт. */
export function isContractActAttached(formData: unknown, act: ContractActKind): boolean {
  return trimmedString(plainObject(formData), ACT_FIELDS[act].photoUrl) !== '';
}

/** Открытые разрешения из колонки `actReplacementGrants` (битый JSON читается как «нет»). */
export function readContractActReplacementGrants(raw: unknown): ContractActReplacementGrants {
  const stored = plainObject(raw);
  if (!stored) return {};
  const grants: ContractActReplacementGrants = {};
  for (const act of CONTRACT_ACT_KINDS) {
    const grant = plainObject(stored[act]);
    if (!grant) continue;
    grants[act] = {
      grantedById: typeof grant.grantedById === 'string' ? grant.grantedById : null,
      grantedAt: typeof grant.grantedAt === 'string' ? grant.grantedAt : '',
    };
  }
  return grants;
}

/** Открывает разрешения; уже открытые не перезаписывает — кто и когда открыл, сохраняется. */
export function withUnlockedContractActs(
  grants: ContractActReplacementGrants,
  acts: readonly ContractActKind[],
  grant: ContractActReplacementGrant,
): ContractActReplacementGrants {
  const next: ContractActReplacementGrants = { ...grants };
  for (const act of acts) {
    if (!next[act]) next[act] = grant;
  }
  return next;
}

/** Закрывает разрешения — израсходованные после замены или отозванные супер-админом. */
export function withoutContractActs(
  grants: ContractActReplacementGrants,
  acts: readonly ContractActKind[],
): ContractActReplacementGrants {
  const next: ContractActReplacementGrants = { ...grants };
  for (const act of acts) delete next[act];
  return next;
}

/** Новая formData: дата и файл акта заменены, остальные поля (в т.ч. отметка закрытия договора) не тронуты. */
export function withReplacedContractAct(
  formData: unknown,
  act: ContractActKind,
  replacement: { signedAt: string; photoUrl: string },
): Record<string, unknown> {
  return {
    ...(plainObject(formData) ?? {}),
    [ACT_FIELDS[act].signedAt]: replacement.signedAt,
    [ACT_FIELDS[act].photoUrl]: replacement.photoUrl,
  };
}

/** Сегодняшняя дата по Москве в виде ГГГГ-ММ-ДД. */
function moscowTodayIsoDate(now: Date = new Date()): string {
  // Локаль sv-SE даёт yyyy-mm-dd (как в signing-stage-effects.service.ts).
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(now);
}

/**
 * Дата акта — календарный день ГГГГ-ММ-ДД и не из будущего: акт не может быть
 * подписан позже сегодняшнего дня. Нарушение — BadRequestException.
 */
export function assertContractActDateIsNotFuture(raw: string, todayIso?: string): void {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  const isCalendarDate = (() => {
    if (!match) return false;
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return (
      date.getUTCFullYear() === Number(match[1]) &&
      date.getUTCMonth() === Number(match[2]) - 1 &&
      date.getUTCDate() === Number(match[3])
    );
  })();
  if (!isCalendarDate) {
    throw new BadRequestException('Укажите дату акта — календарный день в формате ГГГГ-ММ-ДД');
  }
  const today = (todayIso ?? moscowTodayIsoDate()).trim();
  if (raw.trim() > today) {
    throw new BadRequestException(
      `Дата акта не может быть в будущем: укажите дату подписания акта (сегодня ${today})`,
    );
  }
}
