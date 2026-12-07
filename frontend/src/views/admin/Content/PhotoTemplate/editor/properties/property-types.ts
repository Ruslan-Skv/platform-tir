import type { TemplateLayer } from '@/features/photo-template/document/types';
import type { Alignment } from '@/features/photo-template/engine/layer-geometry';

/** Общие для секций свойств: правка слоя и пипетка. */
export interface LayerPropertyProps {
  /** true — пипетка сейчас берёт цвет для поля key */
  isPicking: (key: string) => boolean;
  /** Готовая правка слоя — сразу попадает в историю */
  onPatch: (patch: Partial<TemplateLayer>) => void;
  /**
   * Включить пипетку для поля key. sourceLayerId — слой-картинка, из которой нужен
   * исходный цвет (иначе берётся цвет готового кадра).
   */
  onPick: (key: string, handler: (color: string) => void, sourceLayerId?: string) => void;
}

export interface CommonPropertiesProps extends LayerPropertyProps {
  layer: TemplateLayer;
  onAlign: (alignment: Alignment) => void;
}
