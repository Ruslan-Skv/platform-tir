'use client';

import type { BuiltinTemplate } from '@/features/photo-template/document/builtin-templates';

import styles from './BuiltinTemplates.module.css';
import { TemplatePreviewThumb } from './TemplatePreviewThumb';

export interface BuiltinTemplatesProps {
  items: readonly BuiltinTemplate[];
  /** true — создаётся шаблон из заготовки: кнопки выключены */
  busy: boolean;
  onCreate: (builtin: BuiltinTemplate) => void;
}

/** Заготовки: готовые шаблоны, из которых одним кликом создаётся своя копия. */
export function BuiltinTemplates({ items, busy, onCreate }: BuiltinTemplatesProps) {
  return (
    <div className={styles.grid}>
      {items.map((item) => (
        <article key={item.id} className={styles.card}>
          <div className={styles.preview}>
            <TemplatePreviewThumb document={item.document} />
          </div>
          <div className={styles.body}>
            <h3 className={styles.name}>{item.name}</h3>
            <p className={styles.description}>{item.description}</p>
            <button
              data-admin-mutation
              type="button"
              className={styles.createButton}
              disabled={busy}
              title="Создать из заготовки отдельный шаблон-копию и открыть его в редакторе"
              onClick={() => onCreate(item)}
            >
              Создать из заготовки
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
