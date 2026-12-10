'use client';

import { getFurnitureImageUrl } from '../form/furniture-form.utils';
import styles from './FurniturePage.module.css';
import type { FurnitureAdminPageModel } from './hooks/useFurniturePage';

/** Кнопки «выше / ниже» для строки редактора (порядок влияет на вывод на сайте). */
function MoveButtons({
  onMove,
  canMoveUp,
  canMoveDown,
}: {
  onMove: (direction: -1 | 1) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  return (
    <>
      <button
        type="button"
        className={styles.moveBtn}
        title="Выше"
        disabled={!canMoveUp}
        onClick={() => onMove(-1)}
      >
        ↑
      </button>
      <button
        type="button"
        className={styles.moveBtn}
        title="Ниже"
        disabled={!canMoveDown}
        onClick={() => onMove(1)}
      >
        ↓
      </button>
    </>
  );
}

/**
 * Редактор групп материалов: у каждой группы — параметры сравнения (строки таблицы)
 * и карточки материалов (на сайте — карточка и колонка таблицы).
 */
export function MaterialGroupsEditor({ model }: { model: FurnitureAdminPageModel }) {
  const {
    settingsForm,
    addMaterialGroup,
    updateMaterialGroup,
    removeMaterialGroup,
    moveMaterialGroup,
    addMaterialParam,
    updateMaterialParam,
    removeMaterialParam,
    moveMaterialParam,
    addMaterialItem,
    updateMaterialItem,
    removeMaterialItem,
    moveMaterialItem,
    updateMaterialItemValue,
    addMaterialItemAdvantage,
    updateMaterialItemAdvantage,
    removeMaterialItemAdvantage,
    uploadingMaterialImage,
    handleMaterialItemImageSelect,
  } = model;

  if (!settingsForm) return null;

  return (
    <>
      {settingsForm.materials.map((group, groupIndex) => (
        <div key={groupIndex} className={styles.itemBlock}>
          <div className={styles.itemBlockHeader}>
            <div className={styles.field}>
              <label className={styles.label}>Группа {groupIndex + 1} — название</label>
              <input
                type="text"
                value={group.name}
                onChange={(e) => updateMaterialGroup(groupIndex, 'name', e.target.value)}
                placeholder="Например: Фасады"
                className={styles.input}
              />
            </div>
            <MoveButtons
              onMove={(direction) => moveMaterialGroup(groupIndex, direction)}
              canMoveUp={groupIndex > 0}
              canMoveDown={groupIndex < settingsForm.materials.length - 1}
            />
            <button
              type="button"
              className={styles.removeRowBtn}
              onClick={() => removeMaterialGroup(groupIndex)}
            >
              Удалить
            </button>
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Описание группы</label>
            <textarea
              value={group.description ?? ''}
              onChange={(e) => updateMaterialGroup(groupIndex, 'description', e.target.value)}
              placeholder="Короткое вступление к группе (1–2 предложения)"
              className={styles.textarea}
              rows={2}
            />
          </div>

          <div className={styles.field}>
            <span className={styles.label}>
              Параметры сравнения — строки таблицы. В том же порядке значения заполняются в каждой
              карточке.
            </span>
            {group.params.map((param, paramIndex) => (
              <div key={paramIndex} className={styles.editorRow}>
                <input
                  type="text"
                  value={param}
                  onChange={(e) => updateMaterialParam(groupIndex, paramIndex, e.target.value)}
                  placeholder="Например: Влагостойкость"
                  className={styles.input}
                />
                <MoveButtons
                  onMove={(direction) => moveMaterialParam(groupIndex, paramIndex, direction)}
                  canMoveUp={paramIndex > 0}
                  canMoveDown={paramIndex < group.params.length - 1}
                />
                <button
                  type="button"
                  className={styles.removeRowBtn}
                  onClick={() => removeMaterialParam(groupIndex, paramIndex)}
                >
                  Удалить
                </button>
              </div>
            ))}
            <button
              type="button"
              className={styles.addRowBtn}
              onClick={() => addMaterialParam(groupIndex)}
            >
              + Добавить параметр
            </button>
          </div>

          <div className={styles.field}>
            <span className={styles.label}>
              Материалы и бренды — карточки на сайте и колонки таблицы сравнения
            </span>
            {group.items.map((item, itemIndex) => {
              const imageKey = `${groupIndex}:${itemIndex}`;
              return (
                <div key={itemIndex} className={styles.nestedBlock}>
                  <div className={styles.itemBlockHeader}>
                    <div className={styles.field}>
                      <label className={styles.label}>Материал {itemIndex + 1} — название</label>
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) =>
                          updateMaterialItem(groupIndex, itemIndex, 'name', e.target.value)
                        }
                        placeholder="Например: МДФ в эмали"
                        className={styles.input}
                      />
                    </div>
                    <MoveButtons
                      onMove={(direction) => moveMaterialItem(groupIndex, itemIndex, direction)}
                      canMoveUp={itemIndex > 0}
                      canMoveDown={itemIndex < group.items.length - 1}
                    />
                    <button
                      type="button"
                      className={styles.removeRowBtn}
                      onClick={() => removeMaterialItem(groupIndex, itemIndex)}
                    >
                      Удалить
                    </button>
                  </div>

                  <div className={styles.fieldRow}>
                    <div className={styles.field}>
                      <label className={styles.label}>Подзаголовок карточки</label>
                      <input
                        type="text"
                        value={item.tagline ?? ''}
                        onChange={(e) =>
                          updateMaterialItem(groupIndex, itemIndex, 'tagline', e.target.value)
                        }
                        placeholder="Любой цвет и идеальная геометрия"
                        className={styles.input}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label}>Изображение</label>
                      {item.imageUrl ? (
                        <div className={styles.imagePreview}>
                          <img
                            src={getFurnitureImageUrl(item.imageUrl)}
                            alt={item.name || 'Материал'}
                          />
                          <div className={styles.imageActions}>
                            <label className={styles.changeImageBtn}>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                  handleMaterialItemImageSelect(groupIndex, itemIndex, e)
                                }
                                className={styles.fileInput}
                                disabled={uploadingMaterialImage === imageKey}
                              />
                              {uploadingMaterialImage === imageKey ? 'Загрузка...' : 'Заменить'}
                            </label>
                            <button
                              type="button"
                              className={styles.changeImageBtn}
                              onClick={() =>
                                updateMaterialItem(groupIndex, itemIndex, 'imageUrl', '')
                              }
                              disabled={uploadingMaterialImage === imageKey}
                            >
                              Убрать
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label className={styles.uploadBtn}>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) =>
                              handleMaterialItemImageSelect(groupIndex, itemIndex, e)
                            }
                            className={styles.fileInput}
                          />
                          {uploadingMaterialImage === imageKey
                            ? 'Загрузка...'
                            : '+ Загрузить изображение'}
                        </label>
                      )}
                    </div>
                  </div>

                  <div className={styles.field}>
                    <label className={styles.label}>Описание *</label>
                    <textarea
                      value={item.description}
                      onChange={(e) =>
                        updateMaterialItem(groupIndex, itemIndex, 'description', e.target.value)
                      }
                      placeholder="Что это, чем отличается, для каких задач подходит"
                      className={styles.textarea}
                      rows={3}
                    />
                  </div>

                  {group.params.length > 0 && (
                    <div className={styles.field}>
                      <span className={styles.label}>
                        Значения параметров — колонка «{item.name.trim() || 'материал'}» в таблице
                        сравнения
                      </span>
                      {group.params.map((param, paramIndex) => (
                        <div key={paramIndex} className={styles.field}>
                          <label className={styles.label}>
                            {param.trim() || `Параметр ${paramIndex + 1}`}
                          </label>
                          <input
                            type="text"
                            value={item.values[paramIndex] ?? ''}
                            onChange={(e) =>
                              updateMaterialItemValue(
                                groupIndex,
                                itemIndex,
                                paramIndex,
                                e.target.value
                              )
                            }
                            placeholder="Значение в таблице сравнения"
                            className={styles.input}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className={styles.field}>
                    <label className={styles.label}>Преимущества (список в карточке)</label>
                    {item.advantages.map((advantage, advantageIndex) => (
                      <div key={advantageIndex} className={styles.dynamicRow}>
                        <input
                          type="text"
                          value={advantage}
                          onChange={(e) =>
                            updateMaterialItemAdvantage(
                              groupIndex,
                              itemIndex,
                              advantageIndex,
                              e.target.value
                            )
                          }
                          placeholder="Не боится воды, пара и моющих средств"
                          className={styles.input}
                        />
                        <button
                          type="button"
                          className={styles.removeRowBtn}
                          onClick={() =>
                            removeMaterialItemAdvantage(groupIndex, itemIndex, advantageIndex)
                          }
                        >
                          Удалить
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className={styles.addRowBtn}
                      onClick={() => addMaterialItemAdvantage(groupIndex, itemIndex)}
                    >
                      + Добавить преимущество
                    </button>
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              className={styles.addRowBtn}
              onClick={() => addMaterialItem(groupIndex)}
            >
              + Добавить материал
            </button>
          </div>
        </div>
      ))}
      <button type="button" className={styles.addRowBtn} onClick={addMaterialGroup}>
        + Добавить группу материалов
      </button>
    </>
  );
}
