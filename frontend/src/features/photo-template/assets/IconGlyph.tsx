import { ICON_VIEWBOX, type IconDef } from './icons';

export interface IconGlyphProps {
  icon: IconDef;
  size?: number;
  /** true — залить контур, false — только линии (как по умолчанию рисует движок) */
  filled?: boolean;
  className?: string;
}

/** Иконка набора как svg в документе — для списка выбора; на canvas ту же иконку рисует drawIcon. */
export function IconGlyph({ icon, size = 24, filled = false, className }: IconGlyphProps) {
  return (
    <svg
      viewBox={`0 0 ${ICON_VIEWBOX} ${ICON_VIEWBOX}`}
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      {icon.paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
