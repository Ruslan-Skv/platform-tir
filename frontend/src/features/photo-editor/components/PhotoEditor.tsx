'use client';

import {
  ArrowDownTrayIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  BuildingOfficeIcon,
  InformationCircleIcon,
  PhotoIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

import {
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  normalizeAnyDocument,
  templatePhotoArea,
} from '@/features/photo-template/document/dispatch';
import { toErrorMessage } from '@/features/photo-template/hooks/useReadyTemplate';
import type { StageZoom } from '@/features/photo-template/lib/stage-zoom';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';
import { AdminHelpTooltip } from '@/shared/ui/admin/AdminHelpTooltip';

import { isGeometryEdited, isPhotoEdited } from '../engine/edit-operations';
import {
  cropAspectFor,
  photoGeometry,
  rectAspect,
  rectFromRelative,
  straightenLimit,
} from '../engine/geometry';
import type { PhotoInput } from '../engine/load-photo';
import { renderPhoto } from '../engine/process-photo';
import type { ToneLevels } from '../engine/tone';
import {
  type SeriesItem,
  isEditableTarget,
  photoEditOf,
  usePhotoEditor,
} from '../hooks/usePhotoEditor';
import { DEFAULT_BLUR_SIZE } from '../model/photo-edit.defaults';
import type {
  CropFormatId,
  OverlayItem,
  PhotoEditorTool,
  PhotoPreviewMode,
} from '../model/photo-edit.types';
import { matchingPresetId } from '../model/presets';
import { EditorToolbar } from './EditorToolbar';
import { ExportDialog } from './ExportDialog';
import { Filmstrip } from './Filmstrip';
import type { PhotoFrameSource } from './FramedPreview';
import styles from './PhotoEditor.module.css';
import { PhotoStage } from './PhotoStage';
import { SendToProjectDialog } from './SendToProjectDialog';
import { ToolPanel } from './ToolPanel';
import ui from './editor-ui.module.css';
import { BlurTool } from './tools/BlurTool';
import { CropTool } from './tools/CropTool';
import { OverlaysTool } from './tools/OverlaysTool';
import { SeriesTool } from './tools/SeriesTool';
import { ToneTool } from './tools/ToneTool';

const HELP_STEPS = [
  'Добавьте фото кнопкой «Добавить фото» или перетащите файлы в редактор.',
  'Выберите инструмент над снимком — Кадр, Тон, Надписи или Размытие: его настройки откроются справа.',
  'Рамку кадра и надписи двигайте прямо на снимке, ползунки меняют картинку сразу. Ctrl+Z отменяет действие.',
  'Для серии настройте одно фото и нажмите «Применить к остальным» в панели инструмента.',
  'Готовое: «Скачать» — файлы на диск, «В проект…» — сразу в объект «Наши работы».',
] as const;

const HELP_NOTE =
  'Ctrl + колесо — масштаб, пробел или средняя кнопка мыши — двигать поле, F — во весь экран.';

const NO_FRAMES: readonly PhotoFrameSource[] = [];
const NO_OVERLAYS: readonly OverlayItem[] = [];
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/gif,image/bmp';

/** Что редактор сообщает наружу: убрать серию после отправки в проект. */
export interface PhotoEditorHandle {
  clear: () => void;
}

export interface PhotoEditorProps {
  ref?: React.Ref<PhotoEditorHandle>;
  /** Включённые шаблоны рамок: для показа «В рамке», формата кадра и отправки в проект */
  frames?: readonly PhotoFrameSource[];
  /** Редактор открыт из формы объекта для одного фото: без ленты, скачивания и отправки в проект */
  single?: boolean;
  /** Снимки, которые загружаются при открытии */
  initialInputs?: readonly PhotoInput[];
  /** Изменилось число снимков и обработанных из них — вкладка спрашивает перед уходом */
  onDirtyChange?: (edited: number, total: number) => void;
  /**
   * Применить обработку одного снимка (single): render собирает кадр в полном разрешении.
   * geometryChanged — менялись поворот, отражение, выравнивание или обрезка.
   */
  onApply?: (render: () => HTMLCanvasElement, geometryChanged: boolean) => void | Promise<void>;
  onClose?: () => void;
  /** Идёт применение, экспорт или отправка — редактор нельзя закрывать и перезагружать */
  onBusyChange?: (busy: boolean) => void;
}

function hasFiles(event: DragEvent<HTMLElement>): boolean {
  return Array.from(event.dataTransfer.types).includes('Files');
}

/** Ширина окна, начиная с которой лента серии помещается слева от рабочего поля. */
function filmstripFits(): boolean {
  return typeof window === 'undefined' || window.innerWidth >= 1180;
}

/** Кнопка-иконка с подсказкой при наведении. */
function IconButton({
  label,
  title,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={ui.iconButton}
      disabled={disabled}
      title={title}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/**
 * Редактор обработки фото: лента серии, рабочее поле и панель инструмента.
 * Вся обработка — в браузере; результат скачивается или уходит в проект «Наши работы».
 */
export function PhotoEditor({
  ref,
  frames = NO_FRAMES,
  single = false,
  initialInputs,
  onDirtyChange,
  onApply,
  onClose,
  onBusyChange,
}: PhotoEditorProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const editor = usePhotoEditor(rootRef);
  const { addPhotos, addFiles, clearPhotos, finishGesture } = editor;
  const { current, edit, photos } = editor;

  const [tool, setTool] = useState<PhotoEditorTool>('crop');
  const [previewMode, setPreviewMode] = useState<PhotoPreviewMode>('photo');
  const [frameId, setFrameId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<StageZoom>('fit');
  const [handTool, setHandTool] = useState(false);
  const [filmstripOpen, setFilmstripOpen] = useState(filmstripFits);
  const [panelOpen, setPanelOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [brushSize, setBrushSize] = useState(DEFAULT_BLUR_SIZE);
  const [autoLevels, setAutoLevels] = useState<ToneLevels | null>(null);
  const [dragging, setDragging] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [clearAsk, setClearAsk] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  // жест: пока держат ползунок или ведут кисть, превью собирается уменьшенным
  const [interacting, setInteracting] = useState(false);
  const gestureRef = useRef(false);

  useImperativeHandle(ref, () => ({ clear: clearPhotos }), [clearPhotos]);

  // снимки вкладки или формы загружаются один раз при открытии
  const initialKey = (initialInputs ?? [])
    .map((input) => input.file?.name ?? input.url ?? '')
    .join('|');
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialInputs?.length || loadedRef.current === initialKey) return;
    loadedRef.current = initialKey;
    void addPhotos([...initialInputs]);
  }, [initialInputs, initialKey, addPhotos]);

  const beginGesture = useCallback(() => {
    gestureRef.current = true;
    setInteracting(true);
  }, []);
  const endGesture = useCallback(() => {
    // черновик мог появиться и без сигнала о начале жеста (клавиши у ползунка) —
    // поэтому конец жеста всегда записывает незаписанное
    gestureRef.current = false;
    finishGesture();
    setInteracting(false);
  }, [finishGesture]);

  // страховка: жест заканчивается, даже если кнопку отпустили за пределами ползунка
  useEffect(() => {
    if (!interacting) return;
    const finish = () => endGesture();
    window.addEventListener('pointerup', finish);
    window.addEventListener('keyup', finish);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('keyup', finish);
      window.removeEventListener('blur', finish);
    };
  }, [interacting, endGesture]);

  // у другого снимка — своя выделенная надпись
  useEffect(() => {
    setSelectedOverlayId(null);
  }, [current?.id]);

  useEffect(() => {
    onDirtyChange?.(editor.editedCount, photos.length);
  }, [editor.editedCount, photos.length, onDirtyChange]);

  const busy = applying || exportOpen || sendOpen;
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  // F — во весь экран, Esc — выйти из него (в форме редактор и так в отдельном окне)
  const focusRef = useRef(focusMode);
  focusRef.current = focusMode;
  useEffect(() => {
    if (single) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      if (event.key === 'Escape' && focusRef.current) {
        setFocusMode(false);
        return;
      }
      // на русской раскладке клавиша F даёт «а»
      const key = event.key.toLowerCase();
      if (key === 'f' || key === 'а') setFocusMode((value) => !value);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [single]);

  /** Рамка по умолчанию: основная, иначе первая. */
  const defaultFrame = frames.find((frame) => frame.isDefault) ?? frames[0] ?? null;
  const frame = frames.find((item) => item.id === frameId) ?? defaultFrame;
  const templateAspect = useMemo(() => {
    const document = defaultFrame ? normalizeAnyDocument(defaultFrame.document) : null;
    if (!document) return null;
    const area = templatePhotoArea(document);
    return area.height > 0 ? area.width / area.height : null;
  }, [defaultFrame]);

  /** В пикселях исходника: предел наклона, пропорции автокадра и размер готового кадра. */
  const source = useMemo(() => {
    if (!current || !edit) return null;
    const geometry = photoGeometry({ width: current.width, height: current.height }, edit);
    const inner = rectFromRelative(geometry.inner, geometry.straightened);
    return {
      geometry,
      straightenLimit: straightenLimit(geometry.oriented.width / geometry.oriented.height),
      innerAspect: rectAspect(inner),
    };
  }, [current, edit]);

  const cropFormat: CropFormatId = source ? editor.currentCropFormat(templateAspect) : 'free';
  const cropAspect = source
    ? cropAspectFor(cropFormat, { original: source.innerAspect, template: templateAspect })
    : null;

  /** Размер готового кадра превью: по нему считаются пропорции надписей для выравнивания. */
  const previewFrame = useMemo(() => {
    if (!current || !edit) return { width: 0, height: 0 };
    return photoGeometry(
      { width: current.preview.naturalWidth, height: current.preview.naturalHeight },
      edit
    ).frame;
  }, [current, edit]);

  const items = useMemo<SeriesItem[]>(
    () => photos.map((photo) => ({ photo, edit: photoEditOf(photo) })),
    [photos]
  );

  const onAddInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) addFiles(event.target.files);
    event.target.value = '';
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
  };

  const changeTool = (next: PhotoEditorTool) => {
    setTool(next);
    // кадр и кисть работают по снимку без рамки
    if (next === 'crop' || next === 'blur') setPreviewMode('photo');
  };

  const handleLogoFile = async (id: string | null, file: File): Promise<void> => {
    if (id === null) {
      const created = await editor.addLogo(file);
      if (created) setSelectedOverlayId(created);
      return;
    }
    // замена картинки у уже добавленного логотипа
    const image = await editor.loadLogoImage(file);
    if (image) editor.updateOverlay(id, { src: image.src, aspect: image.aspect });
  };

  const applySingle = async () => {
    if (!current || !edit) return;
    setApplying(true);
    setApplyError(null);
    try {
      await onApply?.(
        () => renderPhoto(current.source, edit, { maxSide: Number.POSITIVE_INFINITY }).canvas,
        isGeometryEdited(edit)
      );
    } catch (error) {
      setApplyError(toErrorMessage(error, 'Не удалось применить обработку'));
    } finally {
      setApplying(false);
    }
  };

  const disabled = !current;
  // без правок применять нечего — иначе снимок перезаписался бы тем же самым
  const nothingToApply = !edit || !isPhotoEdited(edit);
  const overlays = edit?.overlays ?? NO_OVERLAYS;
  const messages = applyError ? [applyError] : editor.errors;

  const toolContent = edit && (
    <>
      {tool === 'crop' && source && (
        <CropTool
          edit={edit}
          disabled={disabled}
          straightenLimit={source.straightenLimit}
          format={cropFormat}
          hasTemplate={templateAspect !== null}
          frame={source.geometry.frame}
          onFormatChange={(next) => editor.setCropFormat(next, templateAspect)}
          onRotate={editor.rotate}
          onFlip={editor.flip}
          onStraighten={editor.draftStraighten}
          onReset={() => editor.apply((value) => ({ ...value, crop: null, straighten: 0 }))}
          onGestureStart={beginGesture}
          onGestureEnd={endGesture}
        />
      )}
      {tool === 'tone' && (
        <ToneTool
          tone={edit.tone}
          sharpen={edit.sharpen}
          vignette={edit.vignette}
          autoLevels={autoLevels}
          disabled={disabled}
          preset={matchingPresetId(edit.tone)}
          onPreset={editor.applyPreset}
          onTone={(patch) =>
            editor.applyDraft((value) => ({ ...value, tone: { ...value.tone, ...patch } }))
          }
          onSharpen={(value) => editor.applyDraft((item) => ({ ...item, sharpen: value }))}
          onVignette={(value) => editor.applyDraft((item) => ({ ...item, vignette: value }))}
          onAutoToggle={(auto) => editor.setTone({ auto })}
          onReset={() => editor.applyPreset('original')}
          onGestureStart={beginGesture}
          onGestureEnd={endGesture}
        />
      )}
      {tool === 'overlays' && (
        <OverlaysTool
          overlays={overlays}
          selectedId={selectedOverlayId}
          disabled={disabled}
          frame={previewFrame}
          onSelect={setSelectedOverlayId}
          onAddText={() => setSelectedOverlayId(editor.addText())}
          onLogoFile={handleLogoFile}
          onChange={editor.updateOverlay}
          onDraft={editor.draftOverlay}
          onRemove={(id) => {
            editor.removeOverlay(id);
            setSelectedOverlayId((selected) => (selected === id ? null : selected));
          }}
          onGestureStart={beginGesture}
          onGestureEnd={endGesture}
        />
      )}
      {tool === 'blur' && (
        <BlurTool
          strokeCount={edit.blurs.length}
          disabled={disabled}
          brushSize={brushSize}
          onBrushSize={setBrushSize}
          onClear={editor.clearBlurs}
        />
      )}
    </>
  );

  const bodyClass = [
    styles.body,
    !filmstripOpen || single ? styles.noFilmstrip : '',
    !panelOpen ? styles.noPanel : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={rootRef}
      className={focusMode ? `${styles.editor} ${styles.editorFocus}` : styles.editor}
      data-photo-editor
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2 className={styles.title}>Обработка фото</h2>
          {!single && photos.length > 0 && (
            <span className={styles.count}>
              {photos.length} фото · обработано {editor.editedCount}
            </span>
          )}
        </div>
        <div className={styles.actions}>
          <IconButton
            label="Отменить"
            title="Отменить последнее действие с текущим фото (Ctrl+Z)"
            disabled={!editor.canUndo || applying}
            onClick={editor.undo}
          >
            <ArrowUturnLeftIcon className={ui.icon} aria-hidden />
          </IconButton>
          <IconButton
            label="Повторить"
            title="Повторить отменённое действие (Ctrl+Shift+Z или Ctrl+Y)"
            disabled={!editor.canRedo || applying}
            onClick={editor.redo}
          >
            <ArrowUturnRightIcon className={ui.icon} aria-hidden />
          </IconButton>

          {!single && (
            <>
              <label
                className={ui.button}
                title="Добавить фотографии в серию: выберите несколько файлов или перетащите их в редактор. JPEG, PNG, WebP, GIF"
              >
                <PlusIcon className={ui.icon} aria-hidden />
                Добавить фото
                <input
                  type="file"
                  multiple
                  accept={PHOTO_TYPES}
                  className={ui.hiddenInput}
                  onChange={onAddInput}
                />
              </label>
              <button
                type="button"
                className={ui.button}
                disabled={photos.length === 0 || applying}
                title="Убрать из редактора все фото серии вместе с правками"
                onClick={() => setClearAsk(true)}
              >
                <TrashIcon className={ui.icon} aria-hidden />
                Очистить
              </button>
              <button
                type="button"
                className={ui.button}
                disabled={photos.length === 0 || applying}
                title="Скачать обработанные фото на диск: формат, качество и размер — для печати, сайта или рассылки. Серия скачивается одним архивом"
                onClick={() => setExportOpen(true)}
              >
                <ArrowDownTrayIcon className={ui.icon} aria-hidden />
                Скачать
              </button>
              <button
                type="button"
                className={ui.primaryButton}
                disabled={photos.length === 0 || applying}
                title="Отправить обработанные фото в объект «Наши работы»: в рамке шаблона или без неё. Снимки добавляются в галерею объекта"
                onClick={() => setSendOpen(true)}
              >
                <BuildingOfficeIcon className={ui.icon} aria-hidden />В проект…
              </button>
            </>
          )}

          {single && (
            <>
              <button
                type="button"
                className={ui.button}
                disabled={applying}
                title="Закрыть редактор, не применяя обработку"
                onClick={onClose}
              >
                Отмена
              </button>
              <button
                type="button"
                className={ui.primaryButton}
                disabled={disabled || nothingToApply || applying}
                title={
                  nothingToApply
                    ? 'Сначала измените фото инструментами — кадр, тон, надписи или размытие'
                    : 'Применить обработку к фото и вернуться в форму объекта'
                }
                onClick={() => void applySingle()}
              >
                {applying ? 'Применение…' : 'Применить'}
              </button>
            </>
          )}

          <AdminHelpTooltip
            title="Как работать с обработкой фото"
            steps={[...HELP_STEPS]}
            note={HELP_NOTE}
            align="end"
          >
            <button
              type="button"
              className={ui.iconButton}
              title="Как работать с обработкой фото"
              aria-label="Как работать с обработкой фото"
            >
              <InformationCircleIcon className={ui.icon} aria-hidden />
            </button>
          </AdminHelpTooltip>
        </div>
      </header>

      {messages.length > 0 && (
        <div className={styles.message}>
          <AdminFormMessage type="error" className={styles.messageBody}>
            {messages.length === 1 ? (
              <span>{messages[0]}</span>
            ) : (
              <ul className={styles.errorList}>
                {messages.map((message, index) => (
                  <li key={`${index}-${message}`}>{message}</li>
                ))}
              </ul>
            )}
          </AdminFormMessage>
          <IconButton
            label="Закрыть сообщение"
            title="Закрыть сообщение"
            onClick={() => {
              editor.dismissErrors();
              setApplyError(null);
            }}
          >
            <XMarkIcon className={ui.icon} aria-hidden />
          </IconButton>
        </div>
      )}

      <div className={bodyClass}>
        {!single && filmstripOpen && (
          <Filmstrip
            photos={photos}
            currentId={current?.id ?? null}
            loading={editor.loading}
            onSelect={editor.select}
            onRemove={editor.removePhoto}
            onAddFiles={addFiles}
            onClear={() => setClearAsk(true)}
          />
        )}

        <div className={styles.stageCell}>
          <PhotoStage
            photo={current}
            edit={edit}
            tool={tool}
            previewMode={previewMode}
            frame={frame}
            zoom={zoom}
            onZoomChange={setZoom}
            handTool={handTool}
            interacting={interacting}
            toolbar={
              <EditorToolbar
                disabled={disabled}
                tool={tool}
                onToolChange={changeTool}
                previewMode={previewMode}
                onPreviewModeChange={setPreviewMode}
                frames={frames}
                frameId={frame?.id ?? null}
                onFrameChange={setFrameId}
                filmstripOpen={filmstripOpen}
                onToggleFilmstrip={() => setFilmstripOpen((value) => !value)}
                panelOpen={panelOpen}
                onTogglePanel={() => setPanelOpen((value) => !value)}
                handTool={handTool}
                onToggleHand={() => setHandTool((value) => !value)}
                hideFocus={single}
                focusMode={focusMode}
                onToggleFocus={() => setFocusMode((value) => !value)}
              />
            }
            note={
              editor.loading > 0 ? (
                <span className={styles.loadingNote} role="status">
                  Чтение фото… {editor.loading}
                </span>
              ) : null
            }
            empty={
              <div className={styles.empty}>
                <PhotoIcon className={styles.emptyIcon} aria-hidden />
                <p className={styles.emptyTitle}>
                  {single ? 'Подготовка фото…' : 'Перетащите фотографии сюда'}
                </p>
                {!single && (
                  <p className={styles.emptyText}>
                    или нажмите «Добавить фото». JPEG, PNG, WebP, GIF — до 36 мегапикселей. Всё
                    обрабатывается прямо в браузере.
                  </p>
                )}
              </div>
            }
            cropAspect={cropAspect}
            onCropDraft={editor.draftCrop}
            selectedOverlayId={selectedOverlayId}
            onSelectOverlay={setSelectedOverlayId}
            onOverlayDraft={editor.draftOverlay}
            brushSize={brushSize}
            onStartStroke={(point) => editor.startStroke(point, brushSize)}
            onExtendStroke={editor.extendStroke}
            onGestureStart={beginGesture}
            onGestureEnd={endGesture}
            onAutoLevels={setAutoLevels}
          />
        </div>

        {panelOpen && (
          <ToolPanel
            tool={tool}
            hasPhoto={edit !== null}
            empty={
              <p className={ui.help}>
                {single
                  ? 'Настройки инструмента появятся, когда снимок загрузится.'
                  : 'Добавьте фото — здесь появятся настройки инструмента.'}
              </p>
            }
          >
            {toolContent}
            {!single && photos.length > 1 && (
              <SeriesTool
                photoCount={photos.length}
                editedCount={editor.editedCount}
                disabled={applying}
                onApplyToAll={editor.applyToAll}
              />
            )}
          </ToolPanel>
        )}
      </div>

      {dragging && (
        <div className={styles.dropOverlay} aria-hidden>
          <span>Отпустите, чтобы добавить фото в серию</span>
        </div>
      )}

      <ConfirmModal
        isOpen={clearAsk}
        onClose={() => setClearAsk(false)}
        onConfirm={clearPhotos}
        title="Убрать все фото?"
        message="Все фото серии и их обработка будут убраны из редактора. Скачанные и отправленные в проект файлы останутся на месте."
        confirmText="Убрать все"
        variant="danger"
      />

      <ExportDialog isOpen={exportOpen} onClose={() => setExportOpen(false)} items={items} />

      <SendToProjectDialog
        isOpen={sendOpen}
        onClose={() => setSendOpen(false)}
        items={items}
        frames={frames}
        frameId={frame?.id ?? null}
        // окно остаётся открытым: показывает, куда ушли снимки, и ссылку на объект
        onSent={clearPhotos}
      />
    </div>
  );
}
