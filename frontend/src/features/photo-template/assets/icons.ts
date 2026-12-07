import { ICON_DATA, type IconDef } from './icon-data';

/** Набор иконок Tabler Icons: вид 24×24, контур толщиной 2. */
export const ICON_VIEWBOX = 24;

export type { IconDef } from './icon-data';

export const ICON_CATEGORIES: readonly string[] = Array.from(
  new Set(ICON_DATA.map((icon) => icon.category))
);

export const ICONS: readonly IconDef[] = ICON_DATA;

const ICON_BY_ID = new Map(ICONS.map((icon) => [icon.id, icon]));

export function findIcon(id: string): IconDef | undefined {
  return ICON_BY_ID.get(id);
}
