'use client';

import { useState } from 'react';

import Link from 'next/link';

import type { PhotoTemplatePageModel } from '../hooks/usePhotoTemplatePage';
import styles from './PhotoTemplatePage.module.css';
import { TemplateBasicsPanel } from './TemplateBasicsPanel';
import { TemplateColorsPanel } from './TemplateColorsPanel';
import { TemplateFontsPanel } from './TemplateFontsPanel';
import { type StageZoom, TemplateStage } from './TemplateStage';
import { TemplateZonesPanel } from './TemplateZonesPanel';

type PhotoTemplatePageViewProps = {
  model: PhotoTemplatePageModel;
};

export function PhotoTemplatePageView({ model }: PhotoTemplatePageViewProps) {
  const [zoom, setZoom] = useState<StageZoom>('fit');
  const {
    loading,
    loadError,
    draftError,
    canEdit,
    draft,
    draftTemplate,
    dirty,
    saving,
    uploading,
    message,
    fontWarnings,
    selectedZone,
    selectedZoneId,
    selectedRuleId,
    picking,
    stageItems,
    fontFamilies,
    testPhoto,
    testFraming,
  } = model;

  if (loading) {
    return (
      <div className={styles.page}>
        <p className={styles.muted}>Загрузка…</p>
      </div>
    );
  }

  if (loadError || !draft) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Шаблон фото</h1>
        <p className={`${styles.banner} ${styles.bannerError}`}>
          {loadError ?? 'Шаблон недоступен'}
        </p>
        <Link href="/admin/content/photo" className={styles.backLink}>
          ← К списку
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Шаблон фото</h1>
          <p className={styles.subtitle}>
            Рамка, в которую при загрузке автоматически вставляются фото раздела «Наши работы».
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/admin/content/photo" className={styles.backLink}>
            ← К списку
          </Link>
          <button
            data-admin-mutation
            type="button"
            className={styles.button}
            disabled={!dirty || saving || !canEdit}
            onClick={model.reset}
          >
            Отменить изменения
          </button>
          <button
            data-admin-mutation
            type="button"
            className={styles.primaryButton}
            disabled={!dirty || saving || !canEdit}
            onClick={() => void model.save()}
          >
            {saving ? 'Сохранение…' : dirty ? 'Сохранить' : 'Сохранено'}
          </button>
        </div>
      </header>

      {message && <div className={`${styles.message} ${styles[message.type]}`}>{message.text}</div>}
      {!canEdit && (
        <div className={styles.banner}>
          У вас есть только просмотр этого раздела — изменения недоступны.
        </div>
      )}
      {draftError && <div className={`${styles.banner} ${styles.bannerError}`}>{draftError}</div>}
      {!draft.enabled && (
        <div className={styles.banner}>
          Шаблон выключен: новые фото загружаются в «Наши работы» без рамки.
        </div>
      )}

      <div className={styles.layout}>
        <div className={styles.stageColumn}>
          <TemplateStage
            template={draftTemplate}
            zoom={zoom}
            onZoomChange={setZoom}
            picking={picking !== null}
            onTogglePicking={model.togglePicking}
            onPickColor={model.pickColor}
            items={stageItems}
            selectedItemId={selectedZoneId}
            onSelectItem={model.selectZone}
            onChangeItemRect={model.changeItemRect}
            onRemoveItem={model.removeZone}
            editable={canEdit}
            testPhoto={testPhoto}
            testFraming={testFraming}
            onSelectTestPhoto={(file) => void model.selectTestPhoto(file)}
          />
        </div>

        <div className={styles.panels}>
          <TemplateBasicsPanel
            config={draft}
            disabled={!canEdit}
            uploadingImage={uploading === 'image'}
            picking={picking === 'background'}
            onTogglePicking={() => model.startPick('background')}
            onEnabledChange={(enabled) => model.updateConfig({ enabled })}
            onBackgroundChange={(color) => model.updateConfig({ backgroundColor: color })}
            onWindowChange={model.updatePhotoWindow}
            onDetectWindow={model.detectWindow}
            onWindowFullSize={model.windowFullSize}
            onUploadImage={(file) => void model.uploadTemplateImage(file)}
          />

          <TemplateColorsPanel
            rules={draft.colorReplacements}
            selectedRuleId={selectedRuleId}
            pickTarget={picking}
            disabled={!canEdit}
            onSelect={model.selectRule}
            onChange={model.updateRule}
            onAdd={model.addRule}
            onRemove={model.removeRule}
            onPickFrom={(id) => model.startPick('rule-from', id)}
          />

          <TemplateZonesPanel
            config={draft}
            selectedZoneId={selectedZone?.id ?? null}
            disabled={!canEdit}
            fontFamilies={fontFamilies}
            uploadingZoneId={uploading !== 'image' && uploading !== 'font' ? uploading : null}
            onSelect={model.selectZone}
            onAddText={model.addTextZone}
            onAddImage={model.addImageZone}
            onChange={model.updateZone}
            onRemove={model.removeZone}
            onMove={model.moveZone}
            onUploadImage={(id, file) => void model.uploadZoneImage(id, file)}
          />

          <TemplateFontsPanel
            fonts={draft.fonts}
            failedFonts={fontWarnings}
            disabled={!canEdit}
            uploading={uploading === 'font'}
            onUpload={(file, meta) => void model.uploadFont(file, meta)}
            onRemove={model.removeFont}
          />
        </div>
      </div>
    </div>
  );
}
