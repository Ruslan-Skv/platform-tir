'use client';

import type { StageGuides } from './LayerOutline';
import styles from './SnapGuides.module.css';

export interface SnapGuidesProps {
  guides: StageGuides;
  canvas: { width: number; height: number };
}

/** Линии, к которым прилип слой во время перетаскивания: края и середины холста и других слоёв. */
export function SnapGuides({ guides, canvas }: SnapGuidesProps) {
  if (guides.x.length === 0 && guides.y.length === 0) return null;
  return (
    <>
      {guides.x.map((x) => (
        <span
          key={`x${x}`}
          className={styles.guideVertical}
          style={{ left: `${(x / canvas.width) * 100}%` }}
        />
      ))}
      {guides.y.map((y) => (
        <span
          key={`y${y}`}
          className={styles.guideHorizontal}
          style={{ top: `${(y / canvas.height) * 100}%` }}
        />
      ))}
    </>
  );
}
