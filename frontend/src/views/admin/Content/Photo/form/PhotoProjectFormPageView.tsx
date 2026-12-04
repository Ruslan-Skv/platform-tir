'use client';

import Link from 'next/link';

import { FramePhotoDialog } from '@/features/photo-template/components/FramePhotoDialog';
import { isPortraitFraming } from '@/features/photo-template/lib/framed-photo';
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
    templateStatus,
    templateError,
    framingEnabled,
    retryTemplate,
    frameDialog,
    framingDialogTemplate,
    openFrameDialog,
    closeFrameDialog,
    handleFrameApply,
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

  const templatePreparing = templateStatus === 'loading' || templateStatus === 'idle';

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
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || templatePreparing || templateStatus === 'error'}
          >
            {uploading
              ? 'Обработка...'
              : templatePreparing
                ? 'Подготовка шаблона рамки...'
                : '+ Загрузить фото (можно несколько)'}
          </button>

          {templateStatus === 'error' && (
            <p className={styles.templateError}>
              Шаблон рамки не загрузился, поэтому загрузка фото отключена — иначе снимки попадут на
              сайт без рамки. {templateError}{' '}
              <button
                data-admin-mutation
                type="button"
                className={styles.templateLinkButton}
                onClick={() => void retryTemplate()}
              >
                Попробовать ещё раз
              </button>{' '}
              или{' '}
              <Link href="/admin/content/photo-template" className={styles.templateLink}>
                отключите шаблон
              </Link>
              .
            </p>
          )}

          {framingEnabled && (
            <p className={styles.templateNote}>
              Фото автоматически вставляются в рамку. Положение снимка можно подогнать у каждого
              фото.{' '}
              <Link href="/admin/content/photo-template" className={styles.templateLink}>
                Изменить шаблон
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
                return (
                  <div
                    key={photo.id}
                    className={`${styles.photoItem} ${
                      isPortraitFraming(photo.framing) ? styles.photoItemPortrait : ''
                    }`}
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
                    {canAdjust && (
                      <button
                        data-admin-mutation
                        type="button"
                        className={styles.adjustFrame}
                        onClick={() => openFrameDialog(photo.id)}
                      >
                        Подогнать кадр
                      </button>
                    )}
                    <button
                      data-admin-mutation
                      type="button"
                      className={styles.removePhoto}
                      onClick={() => void handleRemovePhoto(photo.id)}
                      aria-label="Удалить"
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
          <button data-admin-mutation type="submit" className={styles.saveButton} disabled={saving}>
            {saving ? 'Сохранение...' : 'Сохранить'}
          </button>
          <Link href="/admin/content/photo" className={styles.cancelLink}>
            Отмена
          </Link>
        </div>
      </form>

      {frameDialog && framingDialogTemplate && (
        <FramePhotoDialog
          isOpen
          onClose={closeFrameDialog}
          template={framingDialogTemplate}
          photoSrc={frameDialog.photoSrc}
          previewSrc={frameDialog.previewSrc}
          initialFraming={frameDialog.framing}
          onApply={handleFrameApply}
        />
      )}
    </div>
  );
}
