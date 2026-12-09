'use client';

import {
  ArrowDownTrayIcon,
  DocumentArrowDownIcon,
  PowerIcon,
  StarIcon,
} from '@heroicons/react/24/outline';

import { useEffect, useState } from 'react';

import Link from 'next/link';

import type { AdminPhotoTemplate } from '@/shared/api/admin-photo';
import { AdminTableIconButton } from '@/shared/ui/admin/AdminTableIconButton';
import { CopyIcon } from '@/shared/ui/icons/CopyIcon';
import { DeleteIcon } from '@/shared/ui/icons/DeleteIcon';

import styles from './TemplateCard.module.css';
import { TemplatePreviewThumb } from './TemplatePreviewThumb';
import { canvasSizeLabel, editorPath, templateSizeOf } from './photo-template-library.utils';

/** Толщина линий — как у общих иконок админки («Копировать», «Удалить»), чтобы в ряду они выглядели одинаково */
const ICON_STROKE = 2;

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

/**
 * Карточка шаблона в библиотеке: превью, название и все действия.
 * «Открыть редактор» — кнопкой с текстом, остальные действия — иконками с подсказками,
 * как в списках договоров и расчётов.
 */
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
      ? 'Выключить — шаблон останется в библиотеке, но не будет предлагаться при загрузке фото'
      : 'Включить — шаблон снова появится в выборе при загрузке фото';
  const makeDefaultTitle = template.isEnabled
    ? 'Сделать основным — шаблон подставляется при загрузке фото по умолчанию'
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

        {/* остальные действия — иконками: слева работа с шаблоном, справа выгрузка и удаление */}
        <div className={styles.actions}>
          <div className={styles.actionGroup}>
            <AdminTableIconButton
              data-admin-mutation
              aria-label="Дублировать шаблон"
              title="Дублировать — создать копию шаблона с тем же содержимым, чтобы сделать вариант на основе готового"
              disabled={busy}
              onClick={() => onDuplicate(template)}
            >
              <CopyIcon />
            </AdminTableIconButton>

            {/* выключенной кнопке браузер не показывает подсказку — объяснение держит обёртка */}
            <span className={styles.hintWrap} title={template.isDefault ? toggleTitle : undefined}>
              <AdminTableIconButton
                data-admin-mutation
                aria-label={template.isEnabled ? 'Выключить шаблон' : 'Включить шаблон'}
                title={toggleTitle}
                disabled={busy || template.isDefault}
                onClick={() => onToggleEnabled(template)}
              >
                <PowerIcon strokeWidth={ICON_STROKE} />
              </AdminTableIconButton>
            </span>

            {!template.isDefault && (
              <span
                className={styles.hintWrap}
                title={template.isEnabled ? undefined : makeDefaultTitle}
              >
                <AdminTableIconButton
                  data-admin-mutation
                  aria-label="Сделать основным"
                  title={makeDefaultTitle}
                  disabled={busy || !template.isEnabled}
                  onClick={() => onMakeDefault(template)}
                >
                  <StarIcon strokeWidth={ICON_STROKE} />
                </AdminTableIconButton>
              </span>
            )}
          </div>

          <div className={styles.actionGroup}>
            <AdminTableIconButton
              aria-label="Скачать PNG"
              title="Скачать PNG — макет в полном размере без снимка, окно под фото прозрачное"
              disabled={busy || isBroken}
              onClick={() => onDownloadPng(template)}
            >
              <ArrowDownTrayIcon strokeWidth={ICON_STROKE} />
            </AdminTableIconButton>

            <AdminTableIconButton
              aria-label="Скачать файл шаблона"
              title="Скачать файл шаблона — со вложенными картинками и шрифтами, чтобы перенести на другой сервер"
              disabled={busy || isBroken}
              onClick={() => onDownloadFile(template)}
            >
              <DocumentArrowDownIcon strokeWidth={ICON_STROKE} />
            </AdminTableIconButton>

            <AdminTableIconButton
              data-admin-mutation
              aria-label="Удалить шаблон"
              title="Удалить — убрать шаблон из библиотеки. Вставленные раньше фото не изменятся"
              disabled={busy}
              onClick={() => onDelete(template)}
            >
              <DeleteIcon />
            </AdminTableIconButton>
          </div>
        </div>
      </div>
    </article>
  );
}
