import type {
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';

/** Свободный расчёт, который не попадает в списки Д/с из-за другого объекта. */
export type AddendumObjectMismatchItem = {
  id: string;
  title: string;
  /** Объект расчёта: заголовок группы, «вне объекта» или адрес из расчёта. */
  objectLabel: string;
};

/** Не выводить в подсказке длинные перечни — первые N расчётов и остаток одним числом. */
const MAX_LISTED_ITEMS = 5;

function presetObjectKey(preset: ContractEstimatePreset): string {
  return preset.groupId ? preset.groupId : '__ungrouped__';
}

function presetObjectLabel(
  preset: ContractEstimatePreset,
  groups: ContractEstimateGroup[]
): string {
  if (!preset.groupId) return 'вне объекта';
  return (
    groups.find((g) => g.id === preset.groupId)?.title?.trim() ||
    (preset.objectAddress ?? '').trim() ||
    'без адреса'
  );
}

/**
 * Свободные расчёты заказчика, относящиеся к другому объекту, чем смета договора:
 * в списках Д/с их нет, хотя в разделе «Расчёты» они выглядят свободными.
 */
export function collectAddendumPresetsBlockedByObject(params: {
  freePresets: ContractEstimatePreset[];
  objectKey: string;
  groups: ContractEstimateGroup[];
}): AddendumObjectMismatchItem[] {
  if (!params.objectKey) return [];
  return params.freePresets
    .filter((p) => presetObjectKey(p) !== params.objectKey)
    .map((p) => ({
      id: p.id,
      title: p.title,
      objectLabel: presetObjectLabel(p, params.groups),
    }))
    .sort((a, b) => a.title.localeCompare(b.title, 'ru'));
}

/** Подсказка под списками Д/с: какие расчёты скрыты и какой адрес объекта им нужен. */
export function formatAddendumObjectMismatchHint(params: {
  items: AddendumObjectMismatchItem[];
  /** Подпись объекта договора («Вне объекта» — у расчётов договора нет адреса). */
  contractObjectLabel: string;
}): string {
  const items = params.items;
  if (items.length === 0) return '';

  const listed = items
    .slice(0, MAX_LISTED_ITEMS)
    .map((item) => `«${item.title}» (${item.objectLabel})`);
  const rest = items.length - listed.length;
  const list = `${listed.join('; ')}${rest > 0 ? ` и ещё ${rest}` : ''}`;

  const target = params.contractObjectLabel.trim();
  let fix: string;
  if (!target) {
    fix =
      'Чтобы прикрепить, адрес объекта расчёта должен совпадать с объектом сметы договора (вкладка «Смета»).';
  } else if (target === 'Вне объекта') {
    fix =
      'У расчётов договора адрес объекта не указан — чтобы прикрепить, уберите адрес объекта в самом расчёте (раздел «Расчёты»).';
  } else {
    fix = `Чтобы прикрепить, откройте расчёт в разделе «Расчёты» и укажите в нём адрес объекта договора: ${target}.`;
  }

  return `Свободные расчёты этого заказчика относятся к другим объектам, поэтому в списки Д/с не попадают: ${list}. ${fix}`;
}
