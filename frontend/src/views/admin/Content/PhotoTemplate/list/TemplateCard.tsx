'use client';

import { useEffect, useState } from 'react';

import Link from 'next/link';

import type { AdminPhotoTemplate } from '@/shared/api/admin-photo';

import styles from './TemplateCard.module.css';
import { TemplatePreviewThumb } from './TemplatePreviewThumb';
import { canvasSizeLabel, editorPath, templateSizeOf } from './photo-template-library.utils';

export interface TemplateCardProps {
  template: AdminPhotoTemplate;
  /** С шаблоном выполняется действие: кнопки карточки выключены */
  busy: boolean;
  onRename: (template: AdminPhotoTemplate, name: string) => void;
  onDuplicate: (template: AdminPhotoTemplate) => void;
  onToggleEnabled: (template: AdminPhotoTemplate) => void;
  onMakeDefault: (template: AdminPhotoTemplate) => void;
  onDelete: (template: AdminPhotoTemplate) => void;
  onDownloadPng: (template: AdminPhotoTemplate) => void;
  onDownloadFile: (template: AdminPhotoTemplate) => void;
}

/** Карточка шаблона в библиотеке: превью, название и все действия. */
export function TemplateCard({
  template,
  busy,
  onRename,
  onDuplicate,
  onToggleEnabled,
  onMakeDefault,
  onDelete,
  onDownloadPng,
  onDownloadFile,
}: TemplateCardProps) {
  const [name, setName] = useState(template.name);

  useEffect(() => {
    setName(template.name);
  }, [template.name]);

  const size = templateSizeOf(template.document);
  const isBroken = size === null;

  /** Название сохраняется при уходе из поля: пустое возвращает прежнее. */
  const commitName = (value: string) => {
    const trimmed = value.trim();
    if (trimmed === '' || trimmed === template.name) {
      setName(template.name);
      return;
    }
    onRename(template, trimmed);
  };

  const toggleTitle = template.isDefault
    ? 'Основной шаблон нельзя выключить — сначала назначьте другим основной'
    : template.isEnabled
      ? 'Выключить шаблон: он останется в библиотеке, но не будет предлагаться при загрузке фото'
      : 'Включить шаблон: он снова появится в выборе при загрузке фото';
  const makeDefaultTitle = template.isEnabled
    ? 'Назначить основным: он подставляется при загрузке фото по умолчанию'
    : 'Сначала включите шаблон: выключенный основным быть не может';

  return (
    <article className={styles.card}>
      <div className={styles.preview}>
        <TemplatePreviewThumb document={template.document} />
        {(template.isDefault || !template.isEnabled) && (
          <div className={styles.badges}>
            {template.isDefault && <span className={styles.badgeDefault}>Основной</span>}
            {!template.isEnabled && <span className={styles.badgeOff}>Выключен</span>}
          </div>
        )}
      </div>

      <div className={styles.body}>
        <input
          className={styles.name}
          value={name}
          aria-label="Название шаблона"
          title="Название шаблона — как в списке и в выборе при загрузке фото. Enter сохраняет, Esc отменяет"
          onChange={(event) => setName(event.target.value)}
          onBlur={(event) => commitName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              event.currentTarget.value = template.name;
              event.currentTarget.blur();
            }
          }}
        />
        <span className={styles.meta}>
          {isBroken
            ? 'Шаблон повреждён или записан в неизвестном формате'
            : canvasSizeLabel(size.width, size.height)}
        </span>

        <Link
          data-admin-mutation
          href={editorPath(template.id)}
          className={styles.editLink}
          title="Открыть шаблон в редакторе слоёв: холст, тексты, картинки, иконки"
        >
          Открыть редактор
        </Link>

        <div className={styles.actions}>
          <button
            data-admin-mutation
            type="button"
            className={styles.button}
            disabled={busy}
            title="Создать копию шаблона с тем же содержимым — удобно сделать вариант на основе готового"
            onClick={() => onDuplicate(template)}
          >
            Дублировать
          </button>
          {/* выключенной кнопке браузер не показывает подсказку — объяснение держит обёртка */}
          <span className={styles.hintWrap} title={template.isDefault ? toggleTitle : undefined}>
            <button
              data-admin-mutation
              type="button"
              className={styles.button}
              disabled={busy || template.isDefault}
              title={toggleTitle}
              onClick={() => onToggleEnabled(template)}
            >
              {template.isEnabled ? 'Выключить' : 'Включить'}
            </button>
          </span>
          {!template.isDefault && (
            <span
              className={styles.hintWrap}
              title={template.isEnabled ? undefined : makeDefaultTitle}
            >
              <button
                data-admin-mutation
                type="button"
                className={styles.button}
                disabled={busy || !template.isEnabled}
                title={makeDefaultTitle}
                onClick={() => onMakeDefault(template)}
              >
                Сделать основным
              </button>
            </span>
          )}
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.button}
            disabled={busy || isBroken}
            title="Скачать PNG-макет в полном размере: без снимка, окно под фото прозрачное"
            onClick={() => onDownloadPng(template)}
          >
            Скачать PNG
          </button>
          <button
            type="button"
            className={styles.button}
            disabled={busy || isBroken}
            title="Скачать файл шаблона со вложенными картинками и шрифтами — чтобы перенести на другой сервер"
            onClick={() => onDownloadFile(template)}
          >
            Скачать файл
          </button>
          <button
            data-admin-mutation
            type="button"
            className={styles.dangerButton}
            disabled={busy}
            title="Удалить шаблон из библиотеки. Вставленные раньше фото не изменятся"
            onClick={() => onDelete(template)}
          >
            Удалить
          </button>
        </div>
      </div>
    </article>
  );
}
