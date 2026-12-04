'use client';

import type { ColorReplacementRule } from '@/features/photo-template/lib/photo-template.types';

import type { PickTarget } from '../hooks/usePhotoTemplatePage';
import styles from './PhotoTemplatePage.module.css';
import { Panel, Row } from './TemplateFields';

export interface TemplateColorsPanelProps {
  rules: ColorReplacementRule[];
  selectedRuleId: string | null;
  pickTarget: PickTarget | null;
  disabled: boolean;
  onSelect: (id: string) => void;
  onChange: (id: string, patch: Partial<ColorReplacementRule>) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onPickFrom: (id: string) => void;
}

function stop(event: { stopPropagation(): void }) {
  event.stopPropagation();
}

/** Замены цветов в макете: исходный цвет → новый, с пипеткой и допуском. */
export function TemplateColorsPanel({
  rules,
  selectedRuleId,
  pickTarget,
  disabled,
  onSelect,
  onChange,
  onAdd,
  onRemove,
  onPickFrom,
}: TemplateColorsPanelProps) {
  return (
    <Panel
      title="Замены цветов"
      aside={
        <button
          data-admin-mutation
          type="button"
          className={styles.button}
          disabled={disabled}
          onClick={onAdd}
        >
          + Замена
        </button>
      }
    >
      <p className={styles.muted}>
        Красит выбранный цвет макета новым цветом, сохраняя сглаживание краёв текста и иконок. Если
        фон стал тёмным, включите текстовые зоны и задайте им светлый цвет.
      </p>

      <div className={styles.list} role="list">
        {rules.map((rule) => {
          const selected = rule.id === selectedRuleId;
          const pickingThis = selected && pickTarget === 'rule-from';
          return (
            <div
              key={rule.id}
              role="listitem"
              className={`${styles.listItem} ${selected ? styles.listItemSelected : ''}`}
              onClick={() => onSelect(rule.id)}
            >
              <input
                type="checkbox"
                aria-label={`${rule.name}: включена`}
                checked={rule.enabled}
                disabled={disabled}
                onClick={stop}
                onChange={(event) => onChange(rule.id, { enabled: event.target.checked })}
              />
              <div className={`${styles.field} ${styles.growFull}`}>
                <span className={styles.fieldLabel}>Название</span>
                <input
                  type="text"
                  className={styles.input}
                  value={rule.name}
                  aria-label="Название замены"
                  disabled={disabled}
                  onClick={stop}
                  onChange={(event) => onChange(rule.id, { name: event.target.value })}
                />
              </div>
              <div className={styles.colorRow} onClick={stop}>
                <input
                  type="color"
                  className={styles.colorInput}
                  value={rule.from}
                  aria-label="Исходный цвет"
                  disabled={disabled || !rule.enabled}
                  onChange={(event) => onChange(rule.id, { from: event.target.value })}
                />
                <span className={styles.fieldLabel}>→</span>
                <input
                  type="color"
                  className={styles.colorInput}
                  value={rule.to}
                  aria-label="Новый цвет"
                  disabled={disabled || !rule.enabled}
                  onChange={(event) => onChange(rule.id, { to: event.target.value })}
                />
              </div>
              <button
                data-admin-mutation
                type="button"
                className={styles.button}
                disabled={disabled || !rule.enabled}
                onClick={(event) => {
                  stop(event);
                  onPickFrom(rule.id);
                }}
              >
                {pickingThis ? 'Кликните по макету…' : 'Взять с макета'}
              </button>
              <button
                data-admin-mutation
                type="button"
                className={styles.iconButton}
                aria-label="Удалить замену"
                disabled={disabled}
                onClick={(event) => {
                  stop(event);
                  onRemove(rule.id);
                }}
              >
                ×
              </button>

              {selected && (
                <div className={`${styles.field} ${styles.growFull}`} onClick={stop}>
                  <span className={styles.fieldLabel}>Допуск: {rule.tolerance}%</span>
                  <input
                    type="range"
                    className={styles.range}
                    min={0}
                    max={100}
                    value={rule.tolerance}
                    aria-label="Допуск замены цвета"
                    disabled={disabled || !rule.enabled}
                    onChange={(event) =>
                      onChange(rule.id, { tolerance: Number(event.target.value) })
                    }
                  />
                  <span className={styles.fieldHint}>
                    Больше допуск — больше оттенков исходного цвета перекрашивается.
                  </span>
                </div>
              )}
            </div>
          );
        })}
        {rules.length === 0 && <p className={styles.muted}>Замен нет.</p>}
      </div>

      <Row>
        <span className={styles.muted}>
          Чтобы взять цвет с макета, выберите замену и нажмите «Взять с макета».
        </span>
      </Row>
    </Panel>
  );
}
