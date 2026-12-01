# Индивидуальные графики сотрудников с периодами действия (без пересчёта прошлого)

## Context

График сотрудника сейчас хранится без привязки к дате: «свой график» — это флаг `useCustomWorkSchedule` + `workDayWeeklySchedule` на `User`, иначе — недатированный график офиса. Резолв `resolveDaySchedule(user, office, settings, dayOfWeek)` (`backend/src/admin/work-days/utils/work-day.utils.ts`) знает только день недели, поэтому смена графика переписывает прошлое:

- в журнале `/admin/crm/work-days` строки «Прогул» / «Выходной по графику» синтезируются на лету в `appendScheduleDayRows` (`services/work-day-journal.service.ts`) по **текущему** графику для каждой даты окна;
- `closeForgottenWorkDay` считает ранний уход за прошлый день по текущему графику;
- удержания за прогулы в зарплате (`salary-employee-salaries.service.ts`) идут через тот же `attachRequests`.

(`lateMinutes` / `earlyLeaveMinutes` в записях `WorkDay` сохранены и не пересчитываются.)

Решение: индивидуальный график становится **периодом** с датами действия (`dateFrom`…`dateTo` включительно; `dateTo = null` — «начиная с даты, бессрочно»). Резолв — датированным: на конкретную дату берётся период сотрудника, накрывающий её; вне периодов — график офиса. Существующие «свои графики» миграция переносит в период «с начала учёта» (обе границы открыты) — история считается ровно так же, как сейчас.

## 1. БД

**`backend/prisma/schema.prisma`** — новая модель + обратная связь на `User`:

```prisma
/// Период действия индивидуального графика сотрудника: с dateFrom по dateTo включительно.
/// dateTo = null — бессрочно («начиная с даты»), dateFrom = null — с начала учёта
/// (так переносятся прежние «свои графики»). Вне периодов — график офиса.
model WorkDayUserSchedulePeriod {
  id             String    @id @default(cuid())
  userId         String
  dateFrom       DateTime? @db.Date
  dateTo         DateTime? @db.Date
  weeklySchedule Json      // тот же формат { "1".."7": { enabled, startTime, endTime, gracePeriodMinutes } }
  createdById    String?
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  user      User  @relation("WorkDayUserSchedulePeriodUser", fields: [userId], references: [id], onDelete: Cascade)
  createdBy User? @relation("WorkDayUserSchedulePeriodCreatedBy", fields: [createdById], references: [id], onDelete: SetNull)

  @@index([userId, dateFrom])
  @@index([dateTo])
  @@map("work_day_user_schedule_periods")
}
```

Из `User` удаляются устаревшие `useCustomWorkSchedule`, `workDayStartTime`, `workDayEndTime`, `workDaysOfWeek`, `gracePeriodMinutes`, `workDayWeeklySchedule` — читаются только модулем work-days (сидах/скриптах/e2e не встречаются). Поля офиса не трогаем.

**Миграция** `work_day_user_schedule_periods` (`prisma migrate dev --create-only`, затем правка SQL; стиль — `20260713143000_work_days_weekly_and_user_toggle`), порядок важен:
1. `CREATE TABLE` + индексы + FK (`userId` → Cascade, `createdById` → SetNull).
2. Backfill: для каждого пользователя с `useCustomWorkSchedule = true` — период с `dateFrom = NULL`, `dateTo = NULL`, `weeklySchedule = COALESCE("workDayWeeklySchedule", jsonb_build_object(...из legacy-полей...))`.
3. `DROP COLUMN` × 6.

⚠️ В миграции есть `DROP COLUMN` — перед деплоем на прод нужен бэкап БД.

## 2. Backend: датированный резолв графика

**`utils/work-day.utils.ts`**
- Источник сотрудника — `workDaySchedulePeriods?: { dateFrom: Date | null; dateTo: Date | null; weeklySchedule: unknown }[]`; у офиса — прежние плоские поля.
- `findSchedulePeriodForDate(periods, date)` — период, накрывающий дату.
- `resolveWeeklySchedule(user, office, settings, date)` / `resolveDaySchedule(user, office, settings, date)` — принимают **дату** (день недели выводится внутри через `getDayOfWeekInTimezone`); приоритет: период на дату → график офиса → дефолт 09:00–18:00 пн–пт. Расписание периода нормализуется существующим `normalizeWeeklySchedule` (фолбэк — дефолт с `settings.defaultGracePeriodMinutes`). `resolveWorkSchedule` (deprecated, форма ответа API) — аналогично.
- `findSchedulePeriodsOverlap(periods)` — для валидации.

**Точки вызова — везде передаём дату, к которой относится график:**
- `work-days.service.ts`: `getUserWithOffice` и include в `runAutoCloseSweep` / `closeForgottenWorkDay` получают `workDaySchedulePeriods: true`; статус/старт/завершение дня — `today`, автозакрытие и забытый день — `day.workDate`. Форма ответа `my/status` (`schedule.*`) не меняется.
- `services/work-day-journal.service.ts` → `appendScheduleDayRows`: пользователи грузятся с периодами, пересекающими окно (`OR: [{dateTo: null}, {dateTo: {gte: from}}]`), на каждую дату — резолв по дате. Здесь прошлое перестаёт пересчитываться.
- Зарплата — без изменений (идёт через `attachRequests`).

## 3. Backend: настройки сотрудника

- **`dto/work-day.dto.ts`**: в `UpdateUserWorkScheduleDto` плоские поля графика заменяются на `workDaySchedulePeriods?: WorkDaySchedulePeriodDto[]` (`@ValidateNested({ each: true }) @Type(() => …)` — образец `blog/dto/blog-post-block.dto.ts`): `id?`, `dateFrom?: string | null`, `dateTo?: string | null` (`@Matches(/^\d{4}-\d{2}-\d{2}$/)`), `weeklySchedule: Record<string, unknown>`.
- **`work-day-users.service.ts`**:
  - `listTrackedUsers` (`USER_WORK_SCHEDULE_SELECT` в `work-day-schedule.helpers.ts`) возвращает `workDaySchedulePeriods` (`orderBy dateFrom asc` — NULL первыми).
  - `updateUserWorkSchedule`: если передан `workDaySchedulePeriods` — валидация (`dateTo ≥ dateFrom`, корректная форма недельного графика: ключи «1»–«7», `HH:mm`, допуск 0–120; отсутствие пересечений; ошибки → `BadRequestException` с понятным текстом), затем синхронизация в транзакции: удалить отсутствующие, обновить существующие (сверка `id` + `userId`), создать новые; `createdById` — текущий суперадмин (прокинуть из контроллера).
- Новых маршрутов нет — `PATCH /admin/work-days/users/:userId` (`SUPER_ADMIN`) уже есть.
- Спека `utils/work-day.utils.spec.ts` (jest): выбор периода по дате (до первого периода и между периодами → офис; ограниченный; бессрочный; `dateFrom = null`), детектор пересечений.

## 4. Frontend

**`shared/api/crm/admin-work-days.ts`**: тип `WorkDaySchedulePeriod { id; dateFrom: string | null; dateTo: string | null; weeklySchedule }`; в `WorkDayUserSchedule` legacy-поля → `workDaySchedulePeriods`; `updateWorkDayUser` принимает `workDaySchedulePeriods` и пробрасывает текст ошибки сервера (как `startWorkDay`).

**`views/admin/Settings/work-days/`**
- `weekly-schedule.utils.ts`: + `describeWeeklySchedule(schedule)` → «Пн–Пт 09:00–18:00 · 40 ч» (на `WEEKDAY_ROWS` / `getWeeklyScheduleDurationMinutes`).
- Новый `user-schedule-periods.utils.ts` + `user-schedule-periods.utils.test.ts` (чистые функции): `addDaysIso`, статус периода («действует» / «истёк» / «будущий»), `insertSchedulePeriod(draft, period, { returnPrevious })` — «добавить с даты»: предыдущий период, накрывающий дату начала, обрезается накануне; при галке «вернуть прежний график после окончания» для ограниченного периода добавляется копия прежнего с `dateTo + 1`; прочие пересечения — ошибка формы. `periodsAffectPast(before, after, todayIso)` — точная проверка на границах периодов, меняется ли график на прошедших датах.
- Новый компонент `UserSchedulePeriodsEditor.tsx` + `.module.css` (стили карточки — по образцу классов `userCard*`): список периодов («с 01.12.2026 · бессрочно · Вт–Сб 10:00–19:00 (48 ч)», бейдж статуса, «Изменить» / «Удалить»), «+ Добавить период», форма (начало — пусто = «с начала учёта»; конец — пусто = бессрочно; `WeeklyScheduleEditor`; галка «Вернуть прежний график после окончания»; подсказка «предыдущий график будет действовать до …»), строка «Вне периодов — график офиса «X»».
- `WorkDaysSettingsSection.tsx`, `UserCard`: вместо чекбокса «Свой график» + свёрнутого редактора — строка «Сейчас: свой график с 01.12.2026 · 48 ч» (или «график офиса «X»») и редактор периодов. **Периоды сохраняются сразу** («Сохранить» в форме / удаление → `PATCH` только с периодами; карточка расширяется на всю ширину при открытой форме — класс `userCardExpanded` уже есть). «Сохранить сотрудников» продолжает отправлять лишь `officeId` / `workDayTrackingEnabled`. Если `periodsAffectPast` — сначала `ConfirmModal` из `@/shared/ui/ConfirmModal`: «Изменения затрагивают прошедшие дни — учёт за эти даты будет пересчитан. Продолжить?».

## 5. Что не меняется / границы

- Записи `WorkDay` (`lateMinutes`, `earlyLeaveMinutes`, `isDayOffWork`) — сохранённые значения не пересчитываются.
- `GET /admin/work-days/my/status`, виджеты/гейт «Мой рабочий день», журнал, отпуска/прощения/праздники — без изменений (журнал просто начинает считать по графику на дату).
- **График офиса остаётся без периодов**: его смена по-прежнему влияет на прошлое тех, кто работает по офисному графику. Механизм при необходимости потом распространю и на офисы — здесь не делаю.

## Проверка

1. `cd backend && npx prisma validate && npx prisma migrate dev --create-only --name work_day_user_schedule_periods` → правка SQL → `npx prisma migrate dev`; `npm run build`; `npx jest work-day`.
2. `cd frontend && npm run type-check && npm run lint && npm run test -- user-schedule-periods && npm run build`.
3. Сценарии (суперадмин):
   - у сотрудника с «своим графиком» после миграции — один период «с начала учёта», журнал за прошлый месяц не изменился (сравнить до/после);
   - «Добавить период с 15.12»: до 14.12 — старый график, с 15.12 — новый; прошлые прогулы/выходные на месте;
   - временный период 15.12–20.12 с «вернуть прежний» → с 21.12 снова прежний;
   - удаление/правка периода, начинавшегося в прошлом → `ConfirmModal`; добавление будущего периода — без подтверждения;
   - пересекающиеся периоды → 400 от сервера (curl);
   - сотрудник без периодов → график офиса, «Мой рабочий день» показывает расписание на сегодня.
