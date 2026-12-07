# Библиотека шаблонов фото и редактор слоёв

## Context

Раздел `/admin/content/photo-template` сейчас умеет только дорабатывать один PNG-макет: перекрашивать цвета и закрывать подписи зонами. Создать рамку без графического редактора нельзя, шаблон один, скачать его нельзя. В исходном плане несколько шаблонов, история и скачивание PNG были отложены — теперь они нужны, плюс редактор «с нуля», готовые шрифты и выбор шаблона.

Решения, подтверждённые вами:
- один новый редактор: старый шаблон ПСК открывается уже в новом формате;
- основной шаблон по умолчанию + выбор при загрузке фото;
- «Скачать» = PNG-макет + файл шаблона с импортом.

## Что получится

- **Библиотека.** Любое число шаблонов: создать, дублировать, переименовать, удалить, включить/выключить, назначить основным. Готовые заготовки и импорт файла.
- **Редактор слоёв.** Место под фото, текст, картинка, иконка, фигура. У каждого слоя: положение, размер, поворот, прозрачность, скругление, обводка, тень, режим наложения; заливка цветом или градиентом. Выравнивание и привязка при перетаскивании, порядок слоёв, скрыть/заблокировать, отмена/повтор, тестовое фото.
- **Шрифты.** Сразу 26 популярных семейств с кириллицей + загрузка своих.
- **«Наши работы».** Основной шаблон по умолчанию, выбор другого или «без рамки», смена шаблона у отдельного фото в «Подогнать кадр».

## Модель шаблона (JSON, структуру ведёт фронтенд)

```ts
// version 2
{ canvas: { width, height, background }, layers: Layer[] }   // слои снизу вверх
Layer = { id, type: 'photo'|'text'|'picture'|'icon'|'shape', name, visible, locked,
          x, y, width, height, rotation, opacity, cornerRadius,
          stroke: {color,width}|null, shadow: {color,blur,x,y}|null, blend, …по типу }
photo:   { fit }                                   // ровно один в шаблоне
text:    { text, fontFamily, fontWeight, italic, underline, fontSize, letterSpacing,
           lineHeight, multiline, autoFit, color, align, vAlign, backdrop }
picture: { src, fit, colorReplacements[], backdrop }     // backdrop: none | match | color
icon:    { iconId, color, filled, strokeScale }
shape:   { shape: 'rect'|'ellipse'|'line', fill: цвет | градиент(from,to,angle) | нет }
background = цвет | градиент | картинка
```

В документе `version: 1` хранится нынешний конфиг. Отрисовка выбирается по версии: v1 — существующий движок `lib/render.ts` (не меняется), v2 — новый.

Старый шаблон конвертируется на лету при открытии: фон → фон холста, PNG → слой-картинка на весь холст вместе с его заменами цветов, окно и подписи → текстовые слои с подложкой «как вокруг», снимок → на весь холст под слоями (как сейчас). В базе он остаётся v1, пока не нажато «Сохранить».

## Изменения

### 1. Бэкенд
- `prisma/schema.prisma`: модели `PhotoTemplate {id, name, document Json, isEnabled, isDefault, sortOrder, createdAt, updatedAt}` и `PhotoTemplateFont {id, family, weight, style, url, fileName}`; у `Photo` — `templateId String?`; модель `PhotoTemplateSettings` удаляется.
- Миграция `photo_template_library` (SQL вручную, по образцу существующих):
  - создаёт таблицы;
  - переносит строку `main` в шаблон `legacy-main` («Шаблон фото», основной) и шрифты из конфига — в библиотеку шрифтов;
  - проставляет `templateId='legacy-main'` у фото с кадром;
  - затем удаляет `photo_template_settings`.
  - После — `npx prisma generate`.
- `photo-template.controller.ts` и `photo-template.service.ts`: `GET`/`POST /admin/photo-template`, `PUT|DELETE /:id`, `PUT /:id/default`, `GET|POST /fonts`, `DELETE /fonts/:id`; `POST assets` без изменений. Guards, роли и префикс в `admin-api-route-resources.config.ts` не меняются.
- Проверка документа: для v1 — прежние проверки, для v2 — холст и массив слоёв; глубже структуру ведёт фронтенд.
- DTO (class-validator, лишние поля отклоняются): новые `create-photo-template.dto.ts` и `create-photo-template-font.dto.ts`, переписывается `update-photo-template.dto.ts`; `templateId?` добавляется в `create-photo.dto.ts`, `create-photos-batch.dto.ts`, `update-photo.dto.ts`; `photo.service.ts` сохраняет поле.
- Спеки: переписать `photo-template.spec.ts` (CRUD, основной, удаление, проверка v1/v2, шрифты), дополнить `photo-framed-upload.spec.ts`.

### 2. Движок — `frontend/src/features/photo-template/`
- `lib/canvas-draw.ts`: примитивы рисования (`drawText`, `drawImageFit`, `drawPhoto`, `drawPlaceholder`) выносятся из `lib/render.ts` без изменения поведения; v2 переиспользует их же.
- `document/`: `types.ts`; `template-document.ts` (нормализация, фабрики слоёв, пресеты холста 3:4 3024×4032, 4:3, 1:1, 9:16, свой размер); `legacy-convert.ts`; `dispatch.ts`; `builtin-templates.ts` — 4 заготовки на слоях («Классика», «Шапка и подвал», «Круглое фото», «История 9:16»).
- `engine/`: `scene.ts` — чистая сборка списка операций отрисовки (порядок, прозрачность, поворот, обрезка, подложки, режим «вырезать окно» для PNG); `paint.ts` — исполнитель на canvas 2D с кэшем слоёв-картинок; `picture-pixels.ts` — подложки и замены цветов по пикселям (на базе `applyColorReplacements`); `layer-geometry.ts` — изменение размера с поворотом, привязка, выравнивание.
- `editor/`: `history.ts` (записи + индекс, лимит 100 — тот же приём, что в `views/admin/ContractDocuments/packages/platform/templateEditorHistory.ts`); `export-template.ts`; `svg-rasterize.ts`; `lib/download.ts`.
- `lib/load-template.ts` и новый `hooks/useReadyTemplate.ts` (вместо `useReadyPhotoTemplate`): загрузка картинок и шрифтов по id шаблона или без него.
- `lib/framing.ts` не меняется: кадр считается относительно прямоугольника слоя «Фото».

### 3. Библиотека — `/admin/content/photo-template`
`views/admin/Content/PhotoTemplate/list/`: `PhotoTemplateLibraryView`, `TemplateCard` (превью, размер, отметки «Основной»/«Выключен»), `TemplatePreviewThumb`, `CreateTemplateModal` (имя + размер холста), `BuiltinTemplates` (4 заготовки + фирменный ПСК, если его нет в библиотеке), `hooks/usePhotoTemplateLibrary.ts`.

Удаление — через `shared/ui/ConfirmModal`, сообщения — `AdminFormMessage`; схема shell / hook / view как в `Content/Promotions`. Пункт сайдбара переименовать в «Шаблоны фото» (зеркала подписи в `AdminSidebar.tsx`, `admin-resources.ts`, `resources.config.ts`).

### 4. Редактор — `/admin/content/photo-template/[id]`
Три колонки: слои — холст — свойства.
- `editor/stage/`: `EditorStage`, `LayerOutline` (8 ручек + ручка поворота), `StageToolbar` (масштаб, тестовое фото, пипетка, привязка), `SnapGuides`. Перетаскивание, растягивание (Shift — с сохранением пропорций), поворот (Shift — шаг 15°), стрелки 1 px / 10 px, Delete, Esc, клик по пустому месту снимает выделение.
- `editor/panels/`: `LayersPanel` (выбор, видимость, замок, порядок стрелками и перетаскиванием — приём из `views/admin/ContractDocuments/packages/platform/tabs/usePackageEditorTabOrder.ts`, дублировать, удалить), `CanvasPanel` (размер, фон), `UploadedFontsPanel`, `IconPickerModal`.
- `editor/properties/`: `PropertiesPanel`, `CommonProperties`, секции по типам слоя, `ColorField` (цвет + пипетка с холста), `FontPicker`. Поля — существующий `TemplateFields.tsx`.
- `editor/hooks/usePhotoTemplateEditor.ts`: документ, выделение, история (жест попадает в историю один раз, при отпускании кнопки), загрузка картинок через `uploadPhotoTemplateAsset`, сохранение, защита от ухода с несохранёнными правками.

Убираются как заменённые: `PhotoTemplatePageView`, `TemplateBasicsPanel`, `TemplateColorsPanel`, `TemplateZonesPanel`, `TemplateFontsPanel`, `TemplateStage`, `TemplateZoneLayer`, `hooks/usePhotoTemplatePage.ts`, `lib/detect-window.ts` с тестом.

### 5. Шрифты и иконки
- **Шрифты.** 26 семейств Google Fonts (свободная лицензия OFL) с кириллицей: Montserrat, Inter, Roboto, Open Sans, Raleway, Rubik, Manrope, Jost, Golos Text, PT Sans, Exo 2, Playfair Display, PT Serif, Lora, Cormorant Garamond, Prata, Bebas Neue, Russo One, Unbounded, Comfortaa, Tenor Sans, Philosopher, Caveat, Marck Script, Lobster, Amatic SC. Плюс уже подключённые на сайте Play и Oswald.
  - Веса 400/600/700 (+курсив у текстовых), woff2 cyrillic+latin, около 2–3 МБ.
  - Лежат в `frontend/public/fonts/photo-templates/` вместе с лицензиями.
  - Подгружаются в админке по требованию через FontFace (как `loadTemplateFonts`), публичные страницы не затрагивают.
- **Иконки.** Около 80 встроенных (Tabler Icons, MIT, включая VK / Telegram / WhatsApp / Instagram; красятся цветом, вариант залитый или контурный) + загрузка своих SVG: растрируются в браузере в PNG до отправки, SVG на сервер по-прежнему не принимается.
- Наборы нужно скачать из сети. Если источники недоступны: иконки возьму из уже установленного `lucide-react` (без брендов), а по шрифтам доложу — механизм и загрузка своих всё равно заработают.

### 6. Скачивание, экспорт, импорт
- **PNG** — документ без снимка, окно под фото вырезано прозрачным, в полном разрешении холста.
- **Файл шаблона** — JSON с документом и вложенными картинками и шрифтами. Импорт в библиотеке заливает вложенные файлы через `POST assets` и создаёт копию шаблона.

### 7. «Наши работы» и публичная страница
- `Content/Photo/form/`: селектор шаблона у кнопки загрузки (по умолчанию основной, выбор запоминается), вариант «Без рамки»; у фото сохраняется `templateId`. Если в библиотеке пусто — применяется преднастройка ПСК, как сейчас.
- `FramePhotoDialog`: выбор шаблона внутри диалога, кадр пересобирается выбранным шаблоном. Если шаблон фото удалён — диалог предлагает выбрать другой.
- `views/photo/ui/PhotoPage/`: пропорция плиток и слайдера берётся из кадра (3:4, 1:1, 4:3, 9:16) вместо только 3:4.

### 8. Справка
Обновить текст `PhotoTemplateRulesInfoTip.tsx` под новые возможности.

## Порядок работы и проверка

Иду стадиями 1 → 8, после каждой прогоняю проверки. Коммитов не делаю — изменения остаются в рабочем дереве.

- **Бэкенд:** `npx jest src/admin/photo`, типы, линтер.
- **Фронтенд:** `npm run test -- photo-template` (нормализация, конвертация ПСК, геометрия, порядок отрисовки, история, экспорт), `npm run type-check`, `npm run lint`, `npm run format:check`, `npm run check-architecture`.
- **Миграция:** применяю только если `DATABASE_URL` ведёт на локальную базу (хост проверяю, не выводя секретов). Иначе оставляю SQL вам для `prisma migrate deploy` на сервере. Перед применением на проде сделайте резервную копию базы.
- **Браузер:** админка требует входа. Если вы залогинитесь во вкладке встроенного браузера, проверю по чек-листу:
  - создание шаблона и каждого типа слоя, перетаскивание, поворот, привязка, отмена/повтор;
  - сохранение и перезагрузка, конвертация шаблона ПСК;
  - скачивание PNG и файла, импорт;
  - загрузка фото с выбранным шаблоном, смена шаблона в «Подогнать кадр»;
  - плитки `/photo` для 3:4, 1:1 и 9:16.

## Ограничения
- Конвертация старого шаблона может отличаться на ±1 тон на сглаженных краях включённых подписей — внешне не заметно.
- Нет выделения нескольких слоёв, копирования между шаблонами и групп. Массовая пересборка старых фото по новому шаблону по-прежнему вне объёма.
- Удаление шаблона не трогает уже вставленные фото. Файлы удалённых картинок остаются на диске, как и сейчас.