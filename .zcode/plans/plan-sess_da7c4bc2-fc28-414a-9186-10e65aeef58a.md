# Напоминания об анкетах в таймлайне «Оплаты и Управление договором»

## Контекст

Менеджеры обязаны заполнять анкеты в модалке «Анкеты договора»: **опросник** (`managerQuestionnaire1`) — после подписания договора, **оценочную анкету** (`postWorkQuestionnaire2`) — после закрытия, но забывают. Нужно встроить в таймлайн (секция «Этапы и статусы договора») модалки хаба ненавязчивые напоминания: сразу после этапа «Подписан» — про опросник, сразу после этапа «Закрыт» — про оценки, со ссылкой-кнопкой, открывающей «Анкеты договора» на нужной вкладке. Напоминания **не блокируют** работу по договору (не влияют на логику «текущего» этапа, статусы, кнопки действий).

Ключевые факты из исследования:
- Таймлайн: `PackagePipelineTimeline.tsx` → `PackagePipelineStepCard.tsx`; модель — `computePackageContractPipelineModel()` в `packagePipeline.ts`. Шаги: `in_project → signed → addendums → payments → work → closed`; «текущий» = первый незавершённый шаг.
- Подписан = `pipeline.packageFlowStatus === 'CONTRACT_CONCLUDED'`; закрыт = `pipeline.contractClosed` (100% оплат + акт).
- Заполненность анкет уже умеют считать `isManagerQuestionnaire1Filled()` (`questionnaires/crmManagerQuestionnaire1.ts`) и `isPostWorkQuestionnaire2Filled()` (`hub/questionnaires/packageQuestionnairesFill.ts`); данные — в `hub.form`.
- Модалка анкет открывается по состоянию: в редакторе — `setQuestionnairesHubPanelTab(tab)` + `setQuestionnairesHubOpen(true)` (`usePackageEditorHeaderHubActions.ts:39`), из списка — `setQuestionnairesHubPackageId(id)` (`useContractsListModalsState.ts:28`).

## Изменения (только frontend)

### 1. Новый компонент — карточка-напоминание в таймлайне
`.../platform/hub/pipeline/PackagePipelineQuestionnaireStep.tsx`
- `<li>` той же структуры, что `PackagePipelineStepCard` (рельса: маркер + коннектор).
- Два состояния:
  - **не заполнена** — янтарный маркер с мягким свечением (по аналогии с `pipelineStepCurrent`, токены `--admin-warning-*`), карточка с янтарной рамкой (как `pipelineAddendumCardAttention`), бейдж «Не заполнена», кнопка `HUB_BTN_PRIMARY` «Заполнить анкету» с иконкой `PackageQuestionnairesHubIcon`;
  - **заполнена** — зелёный маркер (`--admin-success`), приглушённая зелёная карточка, бейдж «Заполнена», вторичная кнопка «Открыть анкету».
- Тексты: «Анкета (опросник)» — «Заполните опросник по клиенту и сделке после подписания договора»; «Анкета (оценки после работ)» — «Заполните оценочную анкету по итогам работ после закрытия договора»; в обоих случаях подсказка «Не блокирует работу по договору».

### 2. Вставка в таймлайн
`PackagePipelineTimeline.tsx`:
- Посчитать `questionnaire1Filled` / `questionnaire2Filled` из `hub.form`.
- Собрать список элементов с чередованием: после шага `signed` (виден при `packageFlowStatus === 'CONTRACT_CONCLUDED'`) — напоминание об опроснике; после шага `closed` (виден при `pipeline.contractClosed`) — напоминание об оценках. Скорректировать расчёт `isLast`, чтобы коннекторы не ломались.
- Новый проп `onOpenQuestionnairesHub?: (tab: PackageQuestionnaireHubTabId) => void`. Напоминания — отдельные `<li>` вне `pipeline.steps`, поэтому логика `currentStepId`/статусов не затрагивается (неблокируемость).

### 3. Стили
`PackageHubModal.module.css`: классы маркера (янтарный/зелёный), карточки и бейджа — по образцу существующих `pipelineStepCurrent` / `pipelineAddendumCardAttention` / `pipelinePayBadgeYellow/Green`.

### 4. Прокидывание колбэка «открыть анкету»
`PackagePipelineSection.tsx` → `PackageHubModalView.tsx` → `usePackageHubModal.tsx` + `PackageHubModal.tsx`: новый опциональный проп `onOpenQuestionnairesHub`.

### 5. Поверхность «редактор договора» (`/admin/contract-documents/contracts/:id`)
`usePackageDocumentEditorModalsProps.ts`: собрать хендлер «установить вкладку → открыть «Анкеты договора» → закрыть хаб» (сеттеры `setQuestionnairesHubPanelTab`, `setQuestionnairesHubOpen`, `setPackageHubOpen` уже есть в опциях); прокинуть через `PackageDocumentEditorModals.tsx` в `PackageHubModal`. Закрытие хаба обязательно: в DOM хаб рендерится после модалки анкет и перекроет её.

### 6. Поверхность «список договоров»
- `useContractsListModalsState.ts`: + состояние `questionnairesHubPreferredTab` (по умолчанию `'questionnaire1'`).
- `ContractsListPageView.tsx`: прокинуть в `ContractsListModals` колбэк `onOpenQuestionnairesHub(packageId, tab)` (запомнить tab + `setQuestionnairesHubPackageId`) и preferred tab.
- `ContractsListModals.tsx`: по клику — запомнить `packageHub.mountedId`, закрыть хаб, открыть анкеты с нужной вкладкой.
- Прокинуть вкладку в модалку анкет списка: `PackageQuestionnairesHubListModal.tsx` (+проп `preferredTab`) → `PackageDocumentEditorPage.tsx` (`questionnairesHubListSurfaceTab`) → `usePackageDocumentEditorController.ts` → `usePackageEditorHubPanelState.ts` (init + синк-эффект по образцу `questionnairesHubListSurfaceOpen`).

## Верификация
1. `cd frontend && npm run type-check && npm run lint` (затронутые файлы).
2. Ручная проверка на dev-сервере в админке на договоре `cmw0joihr006qe57cutqe3aic`:
   - у подписанного договора после шага «Подписан» — янтарное напоминание «Анкета (опросник)» с кнопкой «Заполнить анкету»: из редактора и из списка договоров кнопка открывает «Анкеты договора» на вкладке опросника (хаб закрывается);
   - у закрытого договора после шага «Закрыт» — напоминание «Анкета (оценки после работ)» (из списка открывается сразу на вкладке оценок);
   - после заполнения анкеты напоминание становится зелёным «Заполнена»;
   - регресс: логика «Текущий этап», коннекторы, панель «Отказ», остальные кнопки таймлайна работают как раньше; напоминания ничего не блокируют.
