'use client';

import { createColorRule } from '@/features/photo-template/lib/photo-template-config';
import type { ColorReplacementRule } from '@/features/photo-template/lib/photo-template.types';

import {
  ColorField,
  RangeField,
  Row,
  SubTitle,
  TextField,
  ToggleField,
} from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';
import styles from './ColorReplacements.module.css';

export interface ColorReplacementsProps {
  rules: ColorReplacementRule[];
  isPicking: (key: string) => boolean;
  onChange: (rules: ColorReplacementRule[]) => void;
  /** sourceLayerId — слой-картинка, из которого пипетка берёт исходный цвет */
  onPick: (key: string, handler: (color: string) => void, sourceLayerId?: string) => void;
  /** Слой, к которому относятся замены */
  sourceLayerId: string;
}

function patchRule(
  rules: ColorReplacementRule[],
  id: string,
  patch: Partial<Omit<ColorReplacementRule, 'id'>>
): ColorReplacementRule[] {
  return rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule));
}

/** Замены цветов картинки: «исходный цвет → новый цвет» с допуском — перекрасить логотип или линии макета. */
export function ColorReplacements({
  rules,
  isPicking,
  onChange,
  onPick,
  sourceLayerId,
}: ColorReplacementsProps) {
  return (
    <>
      <SubTitle>Замены цветов</SubTitle>
      <p className={fieldStyles.muted}>
        Перекрашивают выбранный цвет этой картинки, сохраняя сглаживание краёв. Сначала снимите цвет
        кнопкой «Пипетка», затем подберите допуск.
      </p>

      {rules.length > 0 && (
        <ul className={styles.list}>
          {rules.map((rule) => (
            <li key={rule.id} className={styles.rule}>
              <Row>
                <ColorField
                  label="Было"
                  title="Какой цвет картинки заменить. Пипетка берёт исходный цвет прямо с картинки слоя — до уже включённых замен"
                  value={rule.from}
                  onPick={() =>
                    onPick(
                      `${rule.id}:from`,
                      (from) => onChange(patchRule(rules, rule.id, { from })),
                      sourceLayerId
                    )
                  }
                  picking={isPicking(`${rule.id}:from`)}
                  onChange={(from) => onChange(patchRule(rules, rule.id, { from }))}
                />
                <span className={styles.arrow} aria-hidden>
                  →
                </span>
                <ColorField
                  label="Станет"
                  title="Каким цветом заменить исходный"
                  value={rule.to}
                  onChange={(to) => onChange(patchRule(rules, rule.id, { to }))}
                />
              </Row>
              <Row>
                <TextField
                  label="Название"
                  value={rule.name}
                  onChange={(name) => onChange(patchRule(rules, rule.id, { name }))}
                />
                <RangeField
                  label="Допуск"
                  title="Насколько оттенок может отличаться от исходного цвета, чтобы попасть под замену: больше допуск — больше оттенков перекрашивается"
                  value={Math.round(rule.tolerance)}
                  min={0}
                  max={100}
                  onChange={(tolerance) => onChange(patchRule(rules, rule.id, { tolerance }))}
                />
              </Row>
              <Row>
                <ToggleField
                  label="Включена"
                  checked={rule.enabled}
                  onChange={(enabled) => onChange(patchRule(rules, rule.id, { enabled }))}
                />
                <button
                  type="button"
                  className={fieldStyles.button}
                  title="Удалить правило замены цвета"
                  onClick={() => onChange(rules.filter((item) => item.id !== rule.id))}
                >
                  Удалить замену
                </button>
              </Row>
            </li>
          ))}
        </ul>
      )}

      <div>
        <button
          type="button"
          className={fieldStyles.button}
          title="Добавить правило «исходный цвет → новый цвет». Исходный цвет удобно снять пипеткой у поля «Было»"
          onClick={() => onChange([...rules, createColorRule({ from: '#ffffff', to: '#111827' })])}
        >
          + Замена
        </button>
      </div>
    </>
  );
}
