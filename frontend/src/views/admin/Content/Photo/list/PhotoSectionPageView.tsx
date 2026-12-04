'use client';

import Link from 'next/link';

import { publicUploadUrl } from '@/shared/lib/public-upload-url';
import { stripHtmlToText } from '@/shared/lib/sanitize';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';

import styles from './PhotoSectionPage.module.css';
import type { PhotoSectionPageModel } from './hooks/usePhotoSectionPage';
import { projectDisplayModesSummary, slugifyPhotoCategory } from './photo-section-page.utils';

type PhotoSectionPageViewProps = {
  model: PhotoSectionPageModel;
};

export function PhotoSectionPageView({ model }: PhotoSectionPageViewProps) {
  const {
    categories,
    projects,
    page,
    setPage,
    totalPages,
    loading,
    categoryFilter,
    handleCategoryFilterChange,
    message,
    deleteTarget,
    setDeleteTarget,
    showNewCategory,
    setShowNewCategory,
    newCategoryName,
    setNewCategoryName,
    newCategorySlug,
    setNewCategorySlug,
    handleDelete,
    handleAddCategory,
    cancelNewCategory,
  } = model;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Наши работы</h1>
        <div className={styles.headerActions}>
          <Link
            data-admin-mutation
            href="/admin/content/photo/projects/new"
            className={styles.createButton}
          >
            + Добавить объект
          </Link>
          <Link href="/admin/content/photo-template" className={styles.viewLink}>
            Шаблон рамки
          </Link>
          <Link href="/photo" target="_blank" rel="noreferrer" className={styles.viewLink}>
            Просмотр на сайте
          </Link>
        </div>
      </div>

      {message && <div className={`${styles.message} ${styles[message.type]}`}>{message.text}</div>}

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Категории</h2>
        <ul className={styles.categoriesList}>
          {categories.map((cat) => (
            <li key={cat.id} className={styles.categoryItem}>
              <Link
                href={`/photo/${cat.slug}`}
                target="_blank"
                rel="noreferrer"
                className={styles.categoryLink}
              >
                {cat.name}
              </Link>
              <span className={styles.categoryCount}>({cat._count?.projects ?? 0})</span>
              <button
                data-admin-mutation
                type="button"
                className={styles.deleteButton}
                onClick={() => setDeleteTarget({ type: 'category', id: cat.id, name: cat.name })}
              >
                Удалить
              </button>
            </li>
          ))}
        </ul>
        {showNewCategory ? (
          <div className={styles.addForm}>
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => {
                setNewCategoryName(e.target.value);
                setNewCategorySlug(slugifyPhotoCategory(e.target.value));
              }}
              placeholder="Название"
              className={styles.input}
            />
            <input
              type="text"
              value={newCategorySlug}
              onChange={(e) => setNewCategorySlug(e.target.value)}
              placeholder="Slug"
              className={styles.input}
            />
            <button
              type="button"
              className={styles.saveButton}
              onClick={() => void handleAddCategory()}
            >
              Создать
            </button>
            <button type="button" className={styles.cancelButton} onClick={cancelNewCategory}>
              Отмена
            </button>
          </div>
        ) : (
          <button
            data-admin-mutation
            type="button"
            className={styles.addButton}
            onClick={() => setShowNewCategory(true)}
          >
            + Добавить категорию
          </button>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Объекты (проекты с фото)</h2>
        <div className={styles.filters}>
          <select
            value={categoryFilter}
            onChange={(e) => handleCategoryFilterChange(e.target.value)}
            className={styles.select}
          >
            <option value="">Все категории</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <p className={styles.loading}>Загрузка...</p>
        ) : projects.length === 0 ? (
          <p className={styles.empty}>Объектов пока нет. Создайте объект и загрузите фото.</p>
        ) : (
          <>
            <div className={styles.projectsGrid}>
              {projects.map((project) => {
                const descriptionText = project.description
                  ? stripHtmlToText(project.description)
                  : '';
                return (
                  <div key={project.id} className={styles.projectCard}>
                    <div className={styles.projectImage}>
                      {project.photos[0] ? (
                        <img
                          src={publicUploadUrl(project.photos[0].imageUrl)}
                          alt={project.title}
                        />
                      ) : (
                        <div className={styles.projectImagePlaceholder}>Нет фото</div>
                      )}
                    </div>
                    <div className={styles.projectInfo}>
                      <h3 className={styles.projectTitle}>{project.title}</h3>
                      {project.category && (
                        <span className={styles.projectCategory}>{project.category.name}</span>
                      )}
                      <span className={styles.projectDisplayMode}>
                        {projectDisplayModesSummary(project)}
                      </span>
                      <span className={styles.projectPhotoCount}>{project.photos.length} фото</span>
                      {descriptionText && (
                        <p className={styles.projectDescription}>
                          {descriptionText.slice(0, 100)}
                          {descriptionText.length > 100 ? '…' : ''}
                        </p>
                      )}
                    </div>
                    <div className={styles.projectActions}>
                      <Link
                        href={`/admin/content/photo/projects/${project.id}/edit`}
                        className={styles.editLink}
                      >
                        Редактировать
                      </Link>
                      <button
                        data-admin-mutation
                        type="button"
                        className={styles.deleteButton}
                        onClick={() =>
                          setDeleteTarget({ type: 'project', id: project.id, name: project.title })
                        }
                      >
                        Удалить
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className={styles.pagination}>
                <button
                  type="button"
                  className={styles.pageButton}
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  ← Назад
                </button>
                <span className={styles.pageInfo}>
                  Страница {page} из {totalPages}
                </span>
                <button
                  type="button"
                  className={styles.pageButton}
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Вперёд →
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Подтверждение удаления"
        message={
          deleteTarget
            ? `Удалить ${deleteTarget.type === 'category' ? 'категорию' : 'объект'} «${deleteTarget.name}»?`
            : ''
        }
        confirmText="Удалить"
        cancelText="Отмена"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
        variant="danger"
      />
    </div>
  );
}
