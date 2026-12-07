'use client';

import { BUILTIN_TEMPLATES } from '@/features/photo-template/document/builtin-templates';
import { isPskPresetDocument } from '@/features/photo-template/lib/photo-template-psk-preset';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';

import { PhotoTemplateRulesInfoTip } from '../PhotoTemplateRulesInfoTip';
import { BuiltinTemplates } from './BuiltinTemplates';
import { CreateTemplateModal } from './CreateTemplateModal';
import styles from './PhotoTemplateLibraryView.module.css';
import { TemplateCard } from './TemplateCard';
import type { PhotoTemplateLibraryModel } from './hooks/usePhotoTemplateLibrary';

const PSK_BUILTIN_ID = 'builtin-psk';

export interface PhotoTemplateLibraryViewProps {
  model: PhotoTemplateLibraryModel;
}

export function PhotoTemplateLibraryView({ model }: PhotoTemplateLibraryViewProps) {
  const {
    templates,
    loading,
    loadError,
    reload,
    message,
    busyKey,
    createOpen,
    setCreateOpen,
    createBlank,
    createFromBuiltin,
    duplicate,
    rename,
    toggleEnabled,
    makeDefault,
    deleteTarget,
    setDeleteTarget,
    deleting,
    remove,
    downloadPng,
    downloadFile,
    importFile,
  } = model;

  // фирменный макет ПСК предлагаем, только пока его нет в библиотеке
  const hasPsk = templates.some((template) => isPskPresetDocument(template.document));
  const builtins = BUILTIN_TEMPLATES.filter((item) => item.id !== PSK_BUILTIN_ID || !hasPsk);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>Шаблоны фото</h1>
            <PhotoTemplateRulesInfoTip />
          </div>
          <p className={styles.subtitle}>
            Рамки, в которые при загрузке вставляются фото раздела «Наши работы». Основной
            подставляется по умолчанию, любой включённый можно выбрать при загрузке фото. Сами
            снимки обрабатываются на вкладке «Обработка фото».
          </p>
        </div>
        <div className={styles.headerActions}>
          <label
            className={styles.importButton}
            title="Импортировать шаблон из файла, скачанного на другом сервере: картинки и шрифты вложены в файл, создаётся отдельная копия"
          >
            <input
              type="file"
              accept=".json,application/json"
              className={styles.hiddenInput}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) importFile(file);
              }}
            />
            Импорт файла
          </label>
          <button
            data-admin-mutation
            type="button"
            className={styles.createButton}
            title="Создать пустой шаблон: задать название и размер холста, затем открыть в редакторе"
            onClick={() => setCreateOpen(true)}
          >
            + Создать шаблон
          </button>
        </div>
      </header>

      {message && (
        <AdminFormMessage type={message.type} className={styles.message}>
          {message.text}
        </AdminFormMessage>
      )}

      {loading ? (
        <p className={styles.loading}>Загрузка…</p>
      ) : loadError ? (
        <div className={styles.loadError}>
          <AdminFormMessage type="error">{loadError}</AdminFormMessage>
          <button
            type="button"
            className={styles.button}
            title="Загрузить список шаблонов заново"
            onClick={reload}
          >
            Повторить
          </button>
        </div>
      ) : (
        <>
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Мои шаблоны</h2>
            {templates.length === 0 ? (
              <p className={styles.empty}>
                Шаблонов пока нет. Создайте первый с нуля или возьмите заготовку ниже — её можно
                полностью переделать в редакторе.
              </p>
            ) : (
              <div className={styles.grid}>
                {templates.map((template) => (
                  <TemplateCard
                    key={template.id}
                    template={template}
                    busy={busyKey !== null && busyKey.endsWith(`:${template.id}`)}
                    onRename={rename}
                    onDuplicate={duplicate}
                    onToggleEnabled={toggleEnabled}
                    onMakeDefault={makeDefault}
                    onDelete={setDeleteTarget}
                    onDownloadPng={downloadPng}
                    onDownloadFile={downloadFile}
                  />
                ))}
              </div>
            )}
          </section>

          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Создать из заготовки</h2>
            <p className={styles.sectionNote}>
              Заготовка создаётся отдельным шаблоном-копией: меняйте в ней что угодно — текст,
              цвета, картинки, положение места под фото.
            </p>
            <BuiltinTemplates
              items={builtins}
              busy={busyKey !== null}
              onCreate={createFromBuiltin}
            />
          </section>
        </>
      )}

      {createOpen && (
        <CreateTemplateModal
          isOpen
          busy={busyKey === 'create'}
          onClose={() => setCreateOpen(false)}
          onCreate={createBlank}
        />
      )}

      {deleteTarget && (
        <ConfirmModal
          isOpen
          title="Удалить шаблон?"
          message={`Вы уверены, что хотите удалить шаблон «${deleteTarget.name}»? Уже вставленные в него фото не изменятся.`}
          onConfirm={remove}
          onClose={() => setDeleteTarget(null)}
          confirmText={deleting ? 'Удаление…' : 'Удалить'}
          variant="danger"
          closeOnConfirm={false}
          confirmLoading={deleting}
        />
      )}
    </div>
  );
}
