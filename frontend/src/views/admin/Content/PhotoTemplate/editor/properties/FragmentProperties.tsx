'use client';

import type { TemplateRect } from '@/features/photo-template/lib/photo-template.types';

import { NumberField, Row, ToggleField } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';

export interface FragmentPropertiesProps {
  /** Название картинки, из которой вырезают */
  layerName: string;
  rect: TemplateRect;
  removeBackground: boolean;
  /** Фрагмент вырезается и загружается на сервер */
  busy: boolean;
  onChange: (rect: TemplateRect) => void;
  onToggleBackground: (removeBackground: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

const patch = (rect: TemplateRect, field: 'x' | 'y' | 'width' | 'height', value: number) => ({
  ...rect,
  [field]: Math.round(value),
});

/** Вырезание фрагмента картинки: координаты рамки, уборка фона и подтверждение. */
export function FragmentProperties({
  layerName,
  rect,
  removeBackground,
  busy,
  onChange,
  onToggleBackground,
  onConfirm,
  onCancel,
}: FragmentPropertiesProps) {
  return (
    <>
      <p className={fieldStyles.muted}>
        Фрагмент из «{layerName}» станет отдельным слоем-картинкой на своём месте, а место в
        исходной картинке закроется подложкой. Рамку двигают и растягивают на холсте или задают
        числами.
      </p>

      <Row>
        <NumberField
          label="X"
          title="Расстояние от левого края холста до рамки, px макета"
          value={Math.round(rect.x)}
          onCommit={(x) => onChange(patch(rect, 'x', x))}
        />
        <NumberField
          label="Y"
          title="Расстояние от верхнего края холста до рамки, px макета"
          value={Math.round(rect.y)}
          onCommit={(y) => onChange(patch(rect, 'y', y))}
        />
        <NumberField
          label="Ширина"
          title="Ширина рамки, px макета"
          value={Math.round(rect.width)}
          min={4}
          onCommit={(width) => onChange(patch(rect, 'width', width))}
        />
        <NumberField
          label="Высота"
          title="Высота рамки, px макета"
          value={Math.round(rect.height)}
          min={4}
          onCommit={(height) => onChange(patch(rect, 'height', height))}
        />
      </Row>

      <ToggleField
        label="Убрать фон"
        title="Сделать прозрачным цвет, которого в рамке больше всего, — сглаженные края останутся гладкими. Нужно, когда элемент выносят из шапки или подвала макета: без этого под ним останется плашка прежнего фона"
        checked={removeBackground}
        onChange={onToggleBackground}
      />

      <Row>
        <button
          type="button"
          className={fieldStyles.primaryButton}
          disabled={busy}
          title="Вырезать: фрагмент станет новым слоем-картинкой. Отменить можно кнопкой «Отменить»"
          onClick={onConfirm}
        >
          {busy ? 'Вырезание…' : 'Вырезать'}
        </button>
        <button
          type="button"
          className={fieldStyles.button}
          disabled={busy}
          title="Закрыть вырезание, ничего не меняя (Esc)"
          onClick={onCancel}
        >
          Отмена
        </button>
      </Row>
    </>
  );
}
