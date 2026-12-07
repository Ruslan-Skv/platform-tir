'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import Link from 'next/link';

import {
  normalizeAnyDocument,
  templateDefaultFit,
  templatePhotoArea,
} from '@/features/photo-template/document/dispatch';
import { toErrorMessage } from '@/features/photo-template/hooks/useReadyTemplate';
import { useTemplateFonts } from '@/features/photo-template/hooks/useTemplateFonts';
import { safeFileName } from '@/features/photo-template/lib/download';
import { renderFrameUploadJpeg } from '@/features/photo-template/lib/frame-photo';
import { defaultFraming } from '@/features/photo-template/lib/framing';
import {
  type AnyReadyTemplate,
  loadAnyTemplate,
} from '@/features/photo-template/lib/load-template';
import { canvasToUploadJpeg } from '@/features/photo-template/lib/render';
import {
  type AdminPhotoProject,
  type CreatePhotoBatchItem,
  createPhotos,
  getAdminProjects,
  uploadFramedPhoto,
  uploadPhoto,
} from '@/shared/api/admin-photo';
import { Modal } from '@/shared/ui/Modal';

import { cropFormatPhotoEdit } from '../engine/edit-operations';
import { ensureOverlayFonts } from '../engine/overlays';
import { renderPhoto } from '../engine/process-photo';
import { loadOverlayImagesFor } from '../hooks/useOverlayImages';
import type { SeriesItem } from '../hooks/usePhotoEditor';
import type { PhotoFrameSource } from './FramedPreview';
import styles from './SendToProjectDialog.module.css';
import { HelpText, Section, SelectField, ToggleField } from './ToolFields';
import ui from './editor-ui.module.css';

export interface SendToProjectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  items: readonly SeriesItem[];
  frames: readonly PhotoFrameSource[];
  /** Рамка, выбранная в редакторе; null — предложить «без рамки» */
  frameId: string | null;
  /** Все снимки серии отправлены — редактор освобождается */
  onSent: () => void;
}

interface Progress {
  done: number;
  total: number;
}

interface Result {
  project: AdminPhotoProject | null;
  projectId: string;
  sent: number;
}

const NO_FRAME = 'none';
const PAGE_SIZE = 40;
const PAGE_VISIBLE = 20;
const PROJECT_PAGE = '/admin/content/photo/projects';

/** Даёт браузеру кадр между тяжёлыми снимками — прогресс успевает отрисоваться. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/**
 * Отправка серии в объект «Наши работы»: каждый снимок собирается в полном разрешении,
 * по желанию вставляется в рамку шаблона и загружается, затем все фото добавляются в галерею объекта.
 */
export function SendToProjectDialog({
  isOpen,
  onClose,
  items,
  frames,
  frameId,
  onSent,
}: SendToProjectDialogProps) {
  const fonts = useTemplateFonts();
  const [projects, setProjects] = useState<AdminPhotoProject[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_VISIBLE);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [frameChoice, setFrameChoice] = useState<string>(NO_FRAME);
  const [cropToTemplate, setCropToTemplate] = useState(true);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  // что уже ушло в объект: при повторной попытке эти снимки не отправляются снова
  const [sentIds, setSentIds] = useState<readonly string[]>([]);
  const listedRef = useRef(false);

  const loadProjects = useCallback(async (nextPage: number) => {
    setLoadingProjects(true);
    setProjectsError(null);
    try {
      const response = await getAdminProjects({ page: nextPage, limit: PAGE_SIZE });
      setProjects((previous) => (nextPage === 1 ? response.data : [...previous, ...response.data]));
      setTotal(response.total);
      setPage(nextPage);
    } catch (caught) {
      setProjectsError(toErrorMessage(caught, 'Не удалось загрузить объекты'));
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      listedRef.current = false;
      return;
    }
    setFrameChoice(frameId ?? NO_FRAME);
    setProjectId(null);
    setResult(null);
    setFailures([]);
    setError(null);
    setSentIds([]);
    setSearch('');
    setVisibleCount(PAGE_VISIBLE);
    if (!listedRef.current) {
      listedRef.current = true;
      void loadProjects(1);
    }
  }, [isOpen, frameId, loadProjects]);

  const query = search.trim().toLowerCase();
  const matching = useMemo(
    () => projects.filter((project) => !query || project.title.toLowerCase().includes(query)),
    [projects, query]
  );
  const visible = matching.slice(0, visibleCount);
  const hasMorePages = page * PAGE_SIZE < total;

  const frame = frames.find((item) => item.id === frameChoice) ?? null;

  const send = async () => {
    if (!projectId) return;
    const pending = items.filter((item) => !sentIds.includes(item.photo.id));
    if (pending.length === 0) return;
    setProgress({ done: 0, total: pending.length });
    setFailures([]);
    setError(null);
    try {
      // рамку готовим до отправки: если она не собралась, ничего не уйдёт
      let template: AnyReadyTemplate | null = null;
      let templateAspect: number | null = null;
      if (frame) {
        const document = normalizeAnyDocument(frame.document);
        if (!document) throw new Error('Шаблон рамки повреждён или записан в неизвестном формате');
        template = await loadAnyTemplate(document, fonts.files);
        const area = templatePhotoArea(document);
        templateAspect = area.height > 0 ? area.width / area.height : null;
      }

      const created: CreatePhotoBatchItem[] = [];
      const failed: string[] = [];
      const sent: string[] = [];
      for (let index = 0; index < pending.length; index += 1) {
        const { photo, edit } = pending[index];
        try {
          await ensureOverlayFonts(edit.overlays);
          const images = await loadOverlayImagesFor(edit.overlays);
          const size = { width: photo.width, height: photo.height };
          const finalEdit =
            template && templateAspect && cropToTemplate
              ? cropFormatPhotoEdit(edit, size, 'template', templateAspect)
              : edit;
          // оригиналом сохраняется обработанный снимок: «Подогнать кадр» работает уже с ним
          const { canvas } = renderPhoto(photo.source, finalEdit, {
            maxSide: Number.POSITIVE_INFINITY,
            images,
          });
          const original = new File(
            [await canvasToUploadJpeg(canvas)],
            `${safeFileName(photo.name)}.jpg`,
            { type: 'image/jpeg' }
          );
          if (template) {
            const framing = defaultFraming(
              canvas.width,
              canvas.height,
              templateDefaultFit(template.config)
            );
            const framed = await renderFrameUploadJpeg({ template, photo: canvas, framing });
            const uploaded = await uploadFramedPhoto({ framed, original, framing });
            created.push({
              imageUrl: uploaded.imageUrl,
              originalImageUrl: uploaded.originalImageUrl,
              framing,
              templateId: frame?.id ?? null,
            });
          } else {
            const uploaded = await uploadPhoto(original);
            created.push({ imageUrl: uploaded.imageUrl });
          }
          sent.push(photo.id);
        } catch (caught) {
          failed.push(`${photo.name}: ${toErrorMessage(caught, 'не удалось отправить')}`);
        }
        setProgress({ done: index + 1, total: pending.length });
        await nextFrame();
      }
      if (created.length > 0) await createPhotos(projectId, created);
      setSentIds((previous) => [...previous, ...sent]);
      setFailures(failed);
      setResult({
        project: projects.find((project) => project.id === projectId) ?? null,
        projectId,
        sent: created.length,
      });
      if (failed.length === 0) onSent();
    } catch (caught) {
      setError(toErrorMessage(caught, 'Не удалось отправить фото в объект'));
    } finally {
      setProgress(null);
    }
  };

  // отправленные снимки сразу убираются из редактора: «всё отправлено» считаем по отправленным, а не по остатку серии
  const allSent = sentIds.length > 0 && items.every((item) => sentIds.includes(item.photo.id));
  const project = projects.find((item) => item.id === projectId) ?? null;
  const remaining = Math.max(0, items.length - sentIds.length);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Отправить в проект"
      size="lg"
      alignTop
      className={styles.modal}
    >
      <div className={styles.body}>
        {allSent && result ? (
          <div className={styles.result} role="status">
            <p className={styles.resultTitle}>
              Отправлено {result.sent} фото в объект «
              {result.project?.title ?? project?.title ?? ''}»
            </p>
            <HelpText>
              Снимки добавлены в галерею объекта. Публикация — как у самого объекта.
            </HelpText>
            <div className={ui.row}>
              <Link
                href={`${PROJECT_PAGE}/${result.projectId}/edit`}
                className={ui.button}
                title="Открыть карточку объекта: проверить порядок фото и публикацию"
              >
                Открыть объект
              </Link>
              <button
                type="button"
                className={ui.button}
                title="Закрыть окно и вернуться к обработке"
                onClick={onClose}
              >
                Готово
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className={styles.notice}>
              {remaining} фото будет добавлено в галерею объекта. Оригиналом сохраняется
              обработанный снимок — «Подогнать кадр» в объекте работает уже с ним.
            </p>

            <Section
              title="Куда отправить"
              aside={
                <span className={ui.help}>
                  {matching.length}
                  {query || hasMorePages ? ` из ${total}` : ''}
                </span>
              }
            >
              <input
                type="search"
                className={ui.input}
                value={search}
                placeholder="Поиск по названию объекта"
                aria-label="Поиск по названию объекта"
                title="Поиск по названию объекта среди загруженных. Если объекта нет в списке — загрузите остальные"
                onChange={(event) => {
                  setSearch(event.target.value);
                  setVisibleCount(PAGE_VISIBLE);
                }}
              />
              {projectsError && (
                <p className={styles.error} role="alert">
                  {projectsError}
                </p>
              )}
              {loadingProjects && projects.length === 0 && <HelpText>Загрузка объектов…</HelpText>}
              {!loadingProjects && !projectsError && visible.length === 0 && (
                <HelpText>
                  {query
                    ? 'Среди загруженных объектов совпадений нет.'
                    : 'Объектов пока нет — сначала создайте объект в разделе «Наши работы».'}
                </HelpText>
              )}
              {visible.length > 0 && (
                <ul className={styles.list}>
                  {visible.map((item) => {
                    const active = item.id === projectId;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={
                            active ? `${styles.project} ${styles.projectActive}` : styles.project
                          }
                          aria-pressed={active}
                          title={`Отправить фото в объект «${item.title}»`}
                          onClick={() => setProjectId(item.id)}
                        >
                          <span className={styles.projectTitle}>{item.title}</span>
                          <span className={styles.projectMeta}>
                            {[item.category?.name, `фото: ${item.photos.length}`]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {matching.length > visible.length && (
                <button
                  type="button"
                  className={ui.button}
                  title={`Показать ещё ${Math.min(PAGE_VISIBLE, matching.length - visibleCount)} объектов`}
                  onClick={() => setVisibleCount((value) => value + PAGE_VISIBLE)}
                >
                  Ещё в списке
                </button>
              )}
              {hasMorePages && (
                <button
                  type="button"
                  className={ui.button}
                  disabled={loadingProjects}
                  title={`Загрузить ещё объекты: показаны ${projects.length} из ${total}`}
                  onClick={() => void loadProjects(page + 1)}
                >
                  {loadingProjects ? 'Загрузка…' : `Загрузить ещё (${total - projects.length})`}
                </button>
              )}
            </Section>

            <Section title="Рамка">
              <SelectField
                label="Шаблон рамки"
                value={frameChoice}
                options={[
                  { value: NO_FRAME, label: 'Без рамки' },
                  ...frames
                    .filter((item): item is PhotoFrameSource & { id: string } => item.id !== null)
                    .map((item) => ({ value: item.id, label: item.name })),
                ]}
                title="Рамка, в которую вставится каждый снимок. «Без рамки» — снимок уходит в галерею как есть"
                onChange={setFrameChoice}
              />
              {frame && (
                <>
                  <ToggleField
                    label="Обрезать под формат шаблона"
                    checked={cropToTemplate}
                    title="Кадрировать каждый снимок под пропорции места под фото в рамке — тогда он встанет в рамку целиком, без обрезки по бокам"
                    onChange={setCropToTemplate}
                  />
                  <HelpText>
                    Без обрезки снимок заполняет рамку, как «Подогнать кадр» с действием
                    «заполнить».
                  </HelpText>
                </>
              )}
            </Section>

            {failures.length > 0 && (
              <div className={styles.failures} role="alert">
                <p className={styles.failuresTitle}>
                  Не отправлено {failures.length} фото — их правки остались в редакторе:
                </p>
                <ul>
                  {failures.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </div>
            )}
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}

            <div className={ui.row}>
              <button
                type="button"
                className={ui.button}
                disabled={progress !== null}
                title="Закрыть без отправки"
                onClick={onClose}
              >
                Отмена
              </button>
              <button
                type="button"
                className={ui.primaryButton}
                disabled={!projectId || progress !== null || remaining === 0}
                title="Собрать каждый снимок в полном разрешении, загрузить на сервер и добавить в галерею объекта"
                onClick={() => void send()}
              >
                {progress
                  ? `Обработка и отправка ${progress.done} из ${progress.total}…`
                  : `Отправить ${remaining} фото`}
              </button>
            </div>
            {progress && (
              <progress
                className={styles.progress}
                value={progress.done}
                max={progress.total}
                aria-label="Отправка фото"
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
