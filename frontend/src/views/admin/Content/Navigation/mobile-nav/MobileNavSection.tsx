'use client';

import { LinkIcon } from '@heroicons/react/24/outline';

import React, { useId } from 'react';

import type {
  AdminMobileNavItem,
  MobileNavPlacement,
  MobileNavVariant,
} from '@/shared/api/mobile-nav';
import { MOBILE_NAV_MAX_BOTTOM_ITEMS } from '@/shared/api/mobile-nav';
import {
  MOBILE_NAV_ICON_KEYS,
  renderMobileNavIcon,
  renderMobileNavSystemIcon,
} from '@/shared/lib/navigationIcon';

import pageStyles from '../NavigationSectionPage.module.css';
import styles from './MobileNavSection.module.css';
import { type MobileNavSectionModel, useMobileNavSection } from './useMobileNavSection';

const COLUMN_TITLES: Record<MobileNavPlacement, string> = {
  bottom: 'Нижнее меню',
  more: '«Прочее»',
};

/** Варианты мобильного меню — где открывается «Прочее». */
const VARIANT_OPTIONS: Array<{ value: MobileNavVariant; title: string; description: string }> = [
  {
    value: 'bottom-more',
    title: 'Кнопка «Прочее» в нижней панели',
    description: `Список «Прочее» раскрывается над панелью. В панели до ${MOBILE_NAV_MAX_BOTTOM_ITEMS['bottom-more']} кнопок.`,
  },
  {
    value: 'header-burger',
    title: 'Кнопка-бургер в шапке',
    description: `Список «Прочее» раскрывается окошком под шапкой. В нижней панели «Прочее» нет — на его месте шестая кнопка меню (всего до ${MOBILE_NAV_MAX_BOTTOM_ITEMS['header-burger']}).`,
  },
];

/** Стили кнопки страницы: primary | secondary | success */
function btnClass(variant: 'primary' | 'secondary' | 'success', extra?: string): string {
  const variantClass =
    variant === 'primary'
      ? pageStyles.btnPrimary
      : variant === 'success'
        ? pageStyles.btnSuccess
        : pageStyles.btnSecondary;
  return [pageStyles.btn, variantClass, pageStyles.btnSmall, extra].filter(Boolean).join(' ');
}

/** Блок «Мобильное меню»: какие кнопки в нижней панели телефона, какие в «Прочее», и где открывается «Прочее». */
export function MobileNavSection() {
  const model = useMobileNavSection();
  const { layout, loading, message, retry } = model;

  return (
    <section className={pageStyles.section} aria-labelledby="mobile-nav-title">
      <h2 id="mobile-nav-title" className={pageStyles.sectionTitle}>
        Мобильное меню
      </h2>
      <p className={styles.note}>
        Нижняя панель и блок «Прочее» в приложении на телефоне. Переносите кнопки между списками и
        меняйте порядок стрелками. Новые кнопки меню появятся в «Прочее».
      </p>

      {message && (
        <div className={message.type === 'success' ? pageStyles.success : pageStyles.error}>
          {message.text}
        </div>
      )}

      {loading ? (
        <p className={pageStyles.mutedNote}>Загрузка…</p>
      ) : !layout ? (
        <button type="button" className={btnClass('secondary')} onClick={() => void retry()}>
          Повторить
        </button>
      ) : (
        <>
          <VariantSwitch model={model} />
          <div className={styles.columns}>
            <LayoutColumn model={model} placement="bottom" />
            <LayoutColumn model={model} placement="more" />
          </div>
        </>
      )}
    </section>
  );
}

/** Переключатель варианта меню: «Прочее» кнопкой в нижней панели или бургером в шапке. */
function VariantSwitch({ model }: { model: MobileNavSectionModel }) {
  const { layout, saving, canUseBottomMore, setVariant } = model;
  const name = useId();
  if (!layout) return null;
  const bottomMoreBlocked = !canUseBottomMore;

  return (
    <fieldset className={styles.variantBlock} disabled={saving}>
      <legend className={styles.variantLabel}>Где открывать «Прочее» на телефоне</legend>
      {VARIANT_OPTIONS.map((option) => {
        // Кнопка «Прочее» занимает место в панели — вернуть её можно, если в панели не больше 5 кнопок
        const blocked = option.value === 'bottom-more' && bottomMoreBlocked;
        return (
          <label key={option.value} className={styles.variantOption}>
            <input
              data-admin-mutation
              type="radio"
              name={name}
              value={option.value}
              checked={layout.variant === option.value}
              onChange={() => setVariant(option.value)}
              disabled={blocked}
              title={
                blocked
                  ? `Сначала перенесите одну из кнопок в «Прочее»: с кнопкой «Прочее» в панели не больше ${MOBILE_NAV_MAX_BOTTOM_ITEMS['bottom-more']} кнопок`
                  : undefined
              }
            />
            <span className={styles.variantText}>
              <span className={styles.variantTitle}>{option.title}</span>
              <span className={styles.hint}>{option.description}</span>
            </span>
          </label>
        );
      })}
      {bottomMoreBlocked ? (
        <p className={styles.hint}>
          В нижнем меню сейчас {layout.bottom.length} кнопок. Чтобы вернуть «Прочее» в панель,
          сначала перенесите одну из кнопок в «Прочее».
        </p>
      ) : null}
    </fieldset>
  );
}

function LayoutColumn({
  model,
  placement,
}: {
  model: MobileNavSectionModel;
  placement: MobileNavPlacement;
}) {
  const { layout } = model;
  if (!layout) return null;
  const items = layout[placement];
  const isFull = layout.bottom.length >= layout.maxBottomItems;

  return (
    <div className={styles.column}>
      <div className={styles.columnHeader}>
        <h3 className={styles.columnTitle}>{COLUMN_TITLES[placement]}</h3>
        {placement === 'bottom' ? (
          <span className={`${styles.columnMeta} ${isFull ? styles.columnMetaFull : ''}`}>
            Заполнено {items.length} из {layout.maxBottomItems}
          </span>
        ) : (
          <span className={styles.columnMeta}>
            {layout.variant === 'header-burger'
              ? `Открывается бургером в шапке · кнопок: ${items.length}`
              : `Кнопок: ${items.length}`}
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <p className={styles.hint}>
          {placement === 'more'
            ? layout.variant === 'header-burger'
              ? 'В «Прочее» нет кнопок — бургер в шапке телефона не показывается.'
              : 'Блок «Прочее» на телефоне скрыт — все кнопки в нижнем меню.'
            : 'В нижней панели нет кнопок.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {items.map((item, index) => (
            <ItemRow
              key={item.key}
              model={model}
              item={item}
              placement={placement}
              index={index}
              total={items.length}
              bottomFull={isFull}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ItemRow({
  model,
  item,
  placement,
  index,
  total,
  bottomFull,
}: {
  model: MobileNavSectionModel;
  item: AdminMobileNavItem;
  placement: MobileNavPlacement;
  index: number;
  total: number;
  bottomFull: boolean;
}) {
  const {
    layout,
    saving,
    editingKey,
    editForm,
    setEditForm,
    reorder,
    moveTo,
    startEdit,
    saveEdit,
    cancelEdit,
  } = model;
  if (!layout) return null;

  const isEditing = editingKey === item.key;
  const target: MobileNavPlacement = placement === 'bottom' ? 'more' : 'bottom';
  // В нижнюю панель больше maxBottomItems кнопок не помещается
  const moveDisabled = saving || (target === 'bottom' && bottomFull);
  const moveTitle =
    target === 'bottom' && bottomFull
      ? `В нижнем меню не больше ${layout.maxBottomItems} кнопок — сначала перенесите одну из них в «Прочее»`
      : `Перенести в ${target === 'bottom' ? 'нижнее меню' : '«Прочее»'}`;
  const isLink = item.kind === 'nav';

  return (
    <li className={styles.item}>
      <div className={styles.row}>
        <div className={styles.orderButtons}>
          <button
            data-admin-mutation
            type="button"
            className={btnClass('secondary', pageStyles.reorderBtn)}
            onClick={() => reorder(placement, index, 'up')}
            disabled={saving || index === 0}
            title="Поднять"
            aria-label="Поднять"
          >
            ↑
          </button>
          <button
            data-admin-mutation
            type="button"
            className={btnClass('secondary', pageStyles.reorderBtn)}
            onClick={() => reorder(placement, index, 'down')}
            disabled={saving || index === total - 1}
            title="Опустить"
            aria-label="Опустить"
          >
            ↓
          </button>
        </div>

        <span className={styles.itemIcon}>
          {isLink
            ? renderMobileNavIcon(item.icon, '', LinkIcon)
            : renderMobileNavSystemIcon(item.systemCode, '')}
        </span>

        <div className={styles.itemText}>
          <span className={styles.itemLabel}>{item.label}</span>
          <span className={styles.itemOrigin}>
            {isLink ? item.href : 'Служебная кнопка'}
            {isLink && item.label !== item.name ? ` · в меню «${item.name}»` : ''}
          </span>
          {item.note ? <span className={styles.itemNote}>{item.note}</span> : null}
        </div>

        <div className={styles.itemActions}>
          {isLink ? (
            <button
              data-admin-mutation
              type="button"
              className={btnClass('secondary')}
              onClick={() => startEdit(item)}
              disabled={saving}
            >
              Подпись и иконка
            </button>
          ) : null}
          <button
            data-admin-mutation
            type="button"
            className={btnClass(placement === 'bottom' ? 'secondary' : 'primary')}
            onClick={() => moveTo(item.key, target)}
            disabled={moveDisabled}
            title={moveTitle}
          >
            {placement === 'bottom' ? 'В «Прочее»' : 'В нижнее меню'}
          </button>
        </div>
      </div>

      {isEditing && isLink ? (
        <div className={styles.editRow}>
          <div className={styles.editFields}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Подпись на кнопке</span>
              <input
                type="text"
                className={pageStyles.input}
                value={editForm.label}
                maxLength={40}
                placeholder={item.name}
                onChange={(e) => setEditForm((prev) => ({ ...prev, label: e.target.value }))}
              />
              <span className={styles.hint}>
                Пусто — «{item.name}». На нижней панели длинная подпись обрезается, лучше коротко.
              </span>
            </label>

            <div className={styles.field} role="group" aria-label="Иконка кнопки">
              <span className={styles.fieldLabel}>Иконка</span>
              <div className={styles.iconPicker}>
                <button
                  type="button"
                  className={`${styles.iconOption} ${styles.iconDefaultOption} ${editForm.icon === '' ? styles.iconOptionActive : ''}`}
                  aria-pressed={editForm.icon === ''}
                  onClick={() => setEditForm((prev) => ({ ...prev, icon: '' }))}
                >
                  По умолчанию
                </button>
                {MOBILE_NAV_ICON_KEYS.map((iconKey) => {
                  const active = editForm.icon === iconKey;
                  return (
                    <button
                      key={iconKey}
                      type="button"
                      className={`${styles.iconOption} ${active ? styles.iconOptionActive : ''}`}
                      title={iconKey}
                      aria-label={iconKey}
                      aria-pressed={active}
                      onClick={() => setEditForm((prev) => ({ ...prev, icon: iconKey }))}
                    >
                      {renderMobileNavIcon(iconKey, '', LinkIcon)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className={styles.editActions}>
            <button
              data-admin-mutation
              type="button"
              className={btnClass('success')}
              onClick={() => void saveEdit()}
              disabled={saving}
            >
              Сохранить
            </button>
            <button
              type="button"
              className={btnClass('secondary')}
              onClick={cancelEdit}
              disabled={saving}
            >
              Отмена
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
