'use client';

import Link from 'next/link';

import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';
import { AdminSaveNotice } from '@/shared/ui/admin/AdminSaveNotice';

import { PhotoTemplateRulesInfoTip } from '../PhotoTemplateRulesInfoTip';
import styles from './PhotoTemplateEditorView.module.css';
import { useLeaveGuard } from './hooks/useLeaveGuard';
import type { PhotoTemplateEditorModel } from './hooks/usePhotoTemplateEditor';
import { CanvasPanel } from './panels/CanvasPanel';
import { IconPickerModal } from './panels/IconPickerModal';
import { LayersPanel } from './panels/LayersPanel';
import { UploadedFontsPanel } from './panels/UploadedFontsPanel';
import { PropertiesPanel } from './properties/PropertiesPanel';
import { EditorStage } from './stage/EditorStage';

export interface PhotoTemplateEditorViewProps {
  model: PhotoTemplateEditorModel;
}

export function PhotoTemplateEditorView({ model }: PhotoTemplateEditorViewProps) {
  const guard = useLeaveGuard({
    enabled: !model.loading,
    isDirty: model.dirty,
    saving: model.saving,
    save: model.save,
  });

  const selected = model.selectedLayer;

  /** Пипетка из панели инструментов красит выделенный текст или иконку. */
  const togglePicking = () => {
    if (model.picking) {
      model.cancelPick();
      return;
    }
    if (selected?.type === 'text' || selected?.type === 'icon') {
      model.startPick((color) => model.patchLayer(selected.id, { color }));
    }
  };

  const layoutClass = [
    styles.layout,
    model.leftPanelOpen ? styles.leftOpen : '',
    model.rightPanelOpen ? styles.rightOpen : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={[styles.page, model.focusMode ? styles.focus : ''].filter(Boolean).join(' ')}>
      <header className={styles.header}>
        <Link
          href="/admin/content/photo-template"
          className={styles.backLink}
          title="Вернуться к списку шаблонов. Если есть несохранённые изменения, редактор предложит их сохранить"
        >
          ← Фотошоп
        </Link>
        <div className={styles.title}>
          <input
            className={styles.nameInput}
            value={model.name}
            aria-label="Название шаблона"
            placeholder="Название шаблона"
            title="Название шаблона — как в списке и в выборе при загрузке фото. Сохраняется вместе с шаблоном"
            onChange={(event) => model.setName(event.target.value)}
          />
          {/* «Сохранено» появляется над свободным концом поля названия и не растягивает шапку */}
          <AdminSaveNotice visible={model.saveNoticeVisible} className={styles.notice}>
            Сохранено
          </AdminSaveNotice>
        </div>
        <PhotoTemplateRulesInfoTip />

        <div className={styles.actions}>
          {model.dirty && (
            <span
              className={styles.dirtyMark}
              title="В шаблоне есть изменения, которые ещё не сохранены. Нажмите «Сохранить» (Ctrl+S)"
            >
              Не сохранено
            </span>
          )}
          <button
            type="button"
            className={styles.button}
            disabled={!model.canUndo}
            title="Отменить последнее действие (Ctrl+Z)"
            onClick={model.undo}
          >
            ↶ Отменить
          </button>
          <button
            type="button"
            className={styles.button}
            disabled={!model.canRedo}
            title="Повторить отменённое действие (Ctrl+Shift+Z или Ctrl+Y)"
            onClick={model.redo}
          >
            ↷ Повторить
          </button>
          <button
            data-admin-mutation
            type="button"
            className={styles.primaryButton}
            disabled={model.saving || !model.dirty}
            title="Сохранить шаблон в библиотеке (Ctrl+S). Кнопка активна, когда есть изменения"
            onClick={() => void model.save()}
          >
            {model.saving ? 'Сохранение…' : 'Сохранить'}
          </button>
          <div className={styles.downloads}>
            <button
              type="button"
              className={styles.button}
              disabled={model.downloading}
              title="Скачать PNG-макет в полном размере: без снимка, окно под фото прозрачное"
              onClick={() => void model.downloadPng()}
            >
              Скачать PNG
            </button>
            <button
              type="button"
              className={styles.button}
              disabled={model.downloading}
              title="Скачать файл шаблона со вложенными картинками и шрифтами — чтобы перенести на другой сервер"
              onClick={() => void model.downloadFile()}
            >
              Скачать файл шаблона
            </button>
          </div>
        </div>
      </header>

      {model.errorMessage && <AdminFormMessage type="error">{model.errorMessage}</AdminFormMessage>}

      {model.loading ? (
        <p className={styles.state}>Загрузка шаблона…</p>
      ) : model.notFound ? (
        <div className={styles.stateBox}>
          <AdminFormMessage type="error">
            Шаблон не найден — возможно, его удалили.
          </AdminFormMessage>
          <Link href="/admin/content/photo-template" className={styles.backLink}>
            Вернуться к списку шаблонов
          </Link>
        </div>
      ) : model.loadError ? (
        <div className={styles.stateBox}>
          <AdminFormMessage type="error">{model.loadError}</AdminFormMessage>
          <Link href="/admin/content/photo-template" className={styles.backLink}>
            Вернуться к списку шаблонов
          </Link>
        </div>
      ) : (
        <div className={layoutClass}>
          <aside className={styles.sideColumn} data-side="left" aria-label="Слои, холст и шрифты">
            <LayersPanel
              document={model.document}
              selectedLayerId={model.selectedLayerId}
              uploadingPicture={model.uploading === 'picture'}
              onSelect={model.selectLayer}
              onToggleVisible={(id) => {
                const layer = model.document.layers.find((item) => item.id === id);
                if (layer) model.patchLayer(id, { visible: !layer.visible });
              }}
              onToggleLock={(id) => {
                const layer = model.document.layers.find((item) => item.id === id);
                if (layer) model.patchLayer(id, { locked: !layer.locked });
              }}
              onMove={(id, direction) =>
                direction > 0 ? model.moveLayerUp(id) : model.moveLayerDown(id)
              }
              onReorder={model.reorderLayer}
              onDuplicate={model.duplicateLayer}
              onRemove={model.removeLayer}
              onCopy={model.copyLayer}
              clipboardName={model.clipboardName}
              onPaste={model.pasteLayer}
              onAdd={model.addLayer}
              onAddPicture={(file) => void model.uploadPicture(file)}
              onAddIcon={() => model.openIconPicker(model.addLayer('icon'))}
            />

            <CanvasPanel
              canvas={model.document.canvas}
              onSizeChange={model.setCanvasSize}
              onBackgroundChange={model.setBackground}
              onUploadBackground={(file) => void model.uploadBackground(file)}
              uploading={model.uploading === 'background'}
            />

            <UploadedFontsPanel
              fonts={model.fonts.uploaded}
              status={model.fonts.status}
              uploading={model.uploading === 'font'}
              onUpload={model.fonts.uploadFont}
              onRemove={model.fonts.removeFont}
            />
          </aside>

          <section className={styles.stageColumn} aria-label="Холст шаблона">
            <EditorStage
              ready={model.ready}
              document={model.document}
              selectedLayerId={model.selectedLayerId}
              zoom={model.zoom}
              onZoomChange={model.setZoom}
              snapping={model.snapping}
              picking={model.picking}
              testPhoto={model.testPhoto?.image ?? null}
              testFraming={model.testFraming}
              onSelect={model.selectLayer}
              onChangeLayer={model.setLayerRectLive}
              onCommit={model.commitGesture}
              onPickColor={model.pickColorAt}
              toolbar={{
                leftPanelOpen: model.leftPanelOpen,
                onToggleLeftPanel: model.toggleLeftPanel,
                rightPanelOpen: model.rightPanelOpen,
                onToggleRightPanel: model.toggleRightPanel,
                focusMode: model.focusMode,
                onToggleFocus: model.toggleFocusMode,
                onSnappingChange: model.setSnapping,
                onTogglePicking: togglePicking,
                hasTestPhoto: model.testPhoto !== null,
                onSelectTestPhoto: (file) => void model.setTestPhotoFile(file),
                onClearTestPhoto: () => void model.setTestPhotoFile(null),
              }}
              fragment={
                model.fragment
                  ? { rect: model.fragment.rect, onChange: model.setFragmentRect }
                  : null
              }
            />
          </section>

          <aside className={styles.sideColumn} data-side="right" aria-label="Свойства слоя">
            <PropertiesPanel
              layer={selected}
              document={model.document}
              fontFiles={model.fontFiles}
              picking={model.picking}
              onPatch={model.patchLayer}
              onStartPick={model.startPick}
              onAlign={model.alignLayer}
              onOpenIconPicker={() => {
                if (model.selectedLayerId) model.openIconPicker(model.selectedLayerId);
              }}
              onReplacePicture={(file) => {
                if (model.selectedLayerId) void model.replacePicture(model.selectedLayerId, file);
              }}
              uploading={model.uploading === 'replace'}
              fragment={model.fragment}
              cutting={model.uploading === 'fragment'}
              onStartFragment={() => {
                if (model.selectedLayerId) model.startFragment(model.selectedLayerId);
              }}
              onFragmentChange={model.setFragmentRect}
              onFragmentBackground={model.setFragmentBackground}
              onFragmentConfirm={() => void model.confirmFragment()}
              onFragmentCancel={model.cancelFragment}
            />
          </aside>
        </div>
      )}

      {model.iconPickerLayerId && (
        <IconPickerModal isOpen onClose={model.closeIconPicker} onPick={model.pickIcon} />
      )}

      <ConfirmModal
        isOpen={guard.leaveConfirmOpen}
        title="Есть несохранённые изменения"
        message="В шаблоне есть изменения, которые ещё не сохранены. Сохранить их перед уходом?"
        onClose={guard.cancelLeave}
        onConfirm={() => void guard.confirmLeaveWithSave()}
        confirmText="Сохранить и уйти"
        cancelText="Остаться"
        onDiscard={guard.confirmLeaveWithoutSave}
        discardText="Уйти без сохранения"
        closeOnConfirm={false}
        confirmLoading={guard.leaveSaving}
      />
    </div>
  );
}
