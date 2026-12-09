'use client';

import Link from 'next/link';

import { PhotoEditorDialog } from '@/features/photo-editor/components/PhotoEditorDialog';
import { FramePhotoDialog } from '@/features/photo-template/components/FramePhotoDialog';
import { type FramedTileShape, framedTileShape } from '@/features/photo-template/lib/framed-photo';
import type { PhotoDisplayMode } from '@/shared/api/admin-photo';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';
import { isRichTextEmpty, toRichTextEditorHtml } from '@/shared/lib/sanitize';
import { BlogPostEditor } from '@/views/admin/Content/Blog/shared/BlogPostEditor';

import styles from './PhotoProjectFormPage.module.css';
import type { PhotoProjectFormPageModel } from './hooks/usePhotoProjectFormPage';
import { PHOTO_DISPLAY_MODES } from './photo-project-form-page.constants';

type PhotoProjectFormPageViewProps = {
  model: PhotoProjectFormPageModel;
};

/** Класс миниатюры по форме готового кадра; квадрат — обычная миниатюра. */
const TILE_SHAPE_CLASS: Record<FramedTileShape, string> = {
  portrait: styles.photoItemPortrait,
  square: '',
  landscape: styles.photoItemLandscape,
  tall: styles.photoItemTall,
};

export function PhotoProjectFormPageView({ model }: PhotoProjectFormPageViewProps) {
  const {
    projectId,
    categories,
    categoryId,
    setCategoryId,
    title,
    setTitle,
    description,
    setDescription,
    displayMode,
    setDisplayMode,
    displayModeMobile,
    setDisplayModeMobile,
    publishedAtLocal,
    setPublishedAtLocal,
    photos,
    loading,
    saving,
    uploading,
    message,
    fileInputRef,
    templatesStatus,
    retryTemplates,
    templateOptions,
    selectedTemplateId,
    selectTemplate,
    frameSelected,
    selectedTemplateName,
    selectedTemplateEditorId,
    templateStatus,
    templateError,
    retryTemplate,
    frameDialog,
    dialogTemplates,
    openFrameDialog,
    closeFrameDialog,
    handleFrameApply,
    editTarget,
    editFrames,
    canEditPhoto,
    openEditDialog,
    closeEditDialog,
    handleEditApply,
    handleSave,
    handleFileSelect,
    handleRemovePhoto,
  } = model;

  if (loading && projectId) {
    return (
      <div className={styles.page}>
        <p className={styles.loading}>Загрузка...</p>
      </div>
    );
  }

  const templatesLoading = templatesStatus === 'loading';
  // выбранный шаблон ещё готовится — кадр собирать нечем
  const templatePreparing =
    frameSelected && (templateStatus === 'loading' || templateStatus === 'idle');
  const templateBroken = frameSelected && templateStatus === 'error';

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <Link href="/admin/content/photo" className={styles.backLink}>
          ← К списку
        </Link>
        <h1 className={styles.title}>{projectId ? 'Редактирование объекта' : 'Новый объект'}</h1>
      </div>

      {message && <div className={`${styles.message} ${styles[message.type]}`}>{message.text}</div>}

      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          void handleSave();
        }}
      >
        <div className={styles.formGroup}>
          <label className={styles.label}>Категория *</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={styles.select}
            required
          >
            <option value="">Выберите категорию</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.formGroup}>
          <label className={styles.label}>Название объекта *</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Квартира ул. Ленина 15"
            className={styles.input}
            required
          />
        </div>

        <div className={styles.formGroup}>
          <label className={styles.label}>Дата и время на сайте</label>
          <p className={styles.fieldHint}>
            Показывается в разделе «Наши работы» у посетителей. Не привязана к моменту сохранения
            записи в админке.
          </p>
          <input
            type="datetime-local"
            value={publishedAtLocal}
            onChange={(e) => setPublishedAtLocal(e.target.value)}
            className={styles.input}
            step={60}
          />
        </div>

        <div className={styles.formGroup}>
          <label className={styles.label}>Описание выполненных работ</label>
          <p className={styles.fieldHint}>
            Чтобы вставить ссылку (например, на группу ВК), выделите текст и нажмите кнопку 🔗 в
            панели редактора.
          </p>
          <BlogPostEditor
            key={projectId || 'new-photo-project'}
            value={toRichTextEditorHtml(description)}
            onChange={(html) => setDescription(isRichTextEmpty(html) ? '' : html)}
            compact
            enableTextAlign={false}
            placeholder="Опишите выполненные работы..."
          />
        </div>

        <div className={styles.formGroup}>
          <label className={styles.label}>Отображение на компьютере и планшете</label>
          <p className={styles.fieldHint}>Ширина экрана больше 768 px</p>
          <select
            value={displayMode}
            onChange={(e) => setDisplayMode(e.target.value as PhotoDisplayMode)}
            className={styles.select}
          >
            {PHOTO_DISPLAY_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.formGroup}>
          <label className={styles.label}>Отображение на телефоне</label>
          <p className={styles.fieldHint}>Ширина экрана до 768 px включительно</p>
          <select
            value={displayModeMobile}
            onChange={(e) => setDisplayModeMobile(e.target.value as PhotoDisplayMode)}
            className={styles.select}
          >
            {PHOTO_DISPLAY_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.formGroup}>
          <label className={styles.label}>Фотографии</label>
          <div className={styles.uploadRow}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileSelect}
              className={styles.hiddenFileInput}
            />
            <button
              type="button"
              className={styles.uploadButton}
              title="Выбрать фото на компьютере — можно несколько. При выбранной рамке каждое фото сразу вставляется в неё"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || templatesLoading || templatePreparing || templateBroken}
            >
              {uploading
                ? 'Обработка...'
                : templatesLoading
                  ? 'Загрузка шаблонов...'
                  : templatePreparing
                    ? 'Подготовка шаблона рамки...'
                    : '+ Загрузить фото (можно несколько)'}
            </button>

            <label
              className={styles.templateField}
              title="Рамка, в которую вставятся загружаемые фото: по умолчанию основной шаблон, можно выбрать любой включённый. «Без рамки» загружает фото как есть. Выбор запоминается на время вкладки"
            >
              Рамка
              <select
                className={styles.templateSelect}
                title="Рамка, в которую вставятся загружаемые фото: по умолчанию основной шаблон, можно выбрать любой включённый. «Без рамки» загружает фото как есть. Выбор запоминается на время вкладки"
                value={selectedTemplateId}
                disabled={uploading || templatesLoading}
                onChange={(e) => selectTemplate(e.target.value)}
              >
                {templateOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {templatesStatus === 'error' && (
            <p className={styles.templateError}>
              Не удалось загрузить список шаблонов — фото можно загрузить только без рамки.{' '}
              <button
                data-admin-mutation
                type="button"
                className={styles.templateLinkButton}
                title="Загрузить список шаблонов ещё раз"
                onClick={() => void retryTemplates()}
              >
                Попробовать ещё раз
              </button>
            </p>
          )}

          {templateBroken && (
            <p className={styles.templateError}>
              Шаблон рамки не загрузился, поэтому загрузка с ним отключена — иначе снимки попадут на
              сайт без рамки. {templateError}{' '}
              <button
                data-admin-mutation
                type="button"
                className={styles.templateLinkButton}
                title="Загрузить выбранный шаблон ещё раз"
                onClick={() => void retryTemplate()}
              >
                Попробовать ещё раз
              </button>{' '}
              или выберите другой шаблон либо «Без рамки».
            </p>
          )}

          {frameSelected && !templateBroken && (
            <p className={styles.templateNote}>
              Фото автоматически вставляются в рамку «{selectedTemplateName}». Положение снимка
              можно подогнать у каждого фото.{' '}
              {selectedTemplateEditorId && (
                <>
                  <Link
                    href={`/admin/content/photo-template/${selectedTemplateEditorId}`}
                    className={styles.templateLink}
                  >
                    Изменить шаблон
                  </Link>{' '}
                  ·{' '}
                </>
              )}
              <Link href="/admin/content/photo-template" className={styles.templateLink}>
                Все шаблоны
              </Link>
            </p>
          )}

          {photos.length > 0 && (
            <div className={styles.photosGrid}>
              {photos.map((photo) => {
                const canAdjust =
                  photo.state === 'ready' &&
                  Boolean(photo.framing) &&
                  Boolean(photo.file || photo.originalImageUrl);
                const shape = framedTileShape(photo.framing);
                return (
                  <div
                    key={photo.id}
                    className={[styles.photoItem, shape ? TILE_SHAPE_CLASS[shape] : '']
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <img src={photo.previewUrl || publicUploadUrl(photo.imageUrl)} alt="" />
                    {photo.state === 'processing' && (
                      <div className={styles.photoState}>Вставляем в рамку…</div>
                    )}
                    {photo.state === 'error' && (
                      <div className={`${styles.photoState} ${styles.photoStateError}`}>
                        Не обработано: {photo.error}
                      </div>
                    )}
                    {(canAdjust || canEditPhoto(photo)) && (
                      <div className={styles.photoActions}>
                        {canAdjust && (
                          <button
                            data-admin-mutation
                            type="button"
                            className={styles.adjustFrame}
                            title="Подогнать положение и масштаб снимка в рамке или пересобрать кадр другим шаблоном"
                            onClick={() => openFrameDialog(photo.id)}
                          >
                            Подогнать кадр
                          </button>
                        )}
                        {canEditPhoto(photo) && (
                          <button
                            data-admin-mutation
                            type="button"
                            className={styles.editPhoto}
                            title="Открыть фото в редакторе обработки: кадр, свет и цвет, надписи и логотип, размытие участков. После «Применить» фото в объекте заменяется обработанным"
                            onClick={() => openEditDialog(photo.id)}
                          >
                            Обработать
                          </button>
                        )}
                      </div>
                    )}
                    <button
                      data-admin-mutation
                      type="button"
                      className={styles.removePhoto}
                      onClick={() => void handleRemovePhoto(photo.id)}
                      aria-label="Удалить"
                      title="Удалить фото из объекта"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className={styles.formActions}>
          <button
            data-admin-mutation
            type="submit"
            className={styles.saveButton}
            title="Сохранить объект: название, описание, отображение и добавленные фото"
            disabled={saving}
          >
            {saving ? 'Сохранение...' : 'Сохранить'}
          </button>
          <Link href="/admin/content/photo" className={styles.cancelLink}>
            Отмена
          </Link>
        </div>
      </form>

      {frameDialog && (
        <FramePhotoDialog
          isOpen
          onClose={closeFrameDialog}
          templates={dialogTemplates}
          initialTemplateId={frameDialog.templateId}
          photoSrc={frameDialog.photoSrc}
          previewSrc={frameDialog.previewSrc}
          initialFraming={frameDialog.framing}
          onApply={handleFrameApply}
        />
      )}

      {editTarget && (
        <PhotoEditorDialog
          isOpen
          input={editTarget.input}
          frames={editFrames}
          onClose={closeEditDialog}
          onApply={handleEditApply}
        />
      )}
    </div>
  );
}
