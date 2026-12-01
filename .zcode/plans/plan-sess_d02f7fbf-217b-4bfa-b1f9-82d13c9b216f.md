# Датированные настройки расчёта з/п: периоды действия и «с даты»

## Context

Настройки расчёта з/п (`/admin/accounting/salary` → «Настройки») хранятся без привязки к дате и читаются «как есть» в `SalaryCalculationService.calculate`: глобальная строка-синглтон (налог, удержания за дисциплину, премии за места, «QR+Н»), поля ставок на `SalaryCategory`, правила по офисам (`SalaryRateRule`), оклады и планы продаж (по одной записи на сотрудника с `@@unique([userId])`). Поэтому любое изменение переписывает расчёт за прошлые месяцы. Подтверждённые ведомости (`SalarySettlement`) заморожены снапшотом, но живой расчёт, черновики и «Моя з/п» считаются по текущим значениям.

Решение (по вашим ответам): каждый параметр, влияющий на расчёт, становится **периодом** (`dateFrom`…`dateTo` включительно; `null` — «с начала учёта» / «бессрочно»), а расчёт берёт значения **на дату события**:
- договор: часть «при заключении» — ставка на дату начала расчёта (`signDate`), «при закрытии» — на дату закрытия, доп. соглашения — на дату ДС; налог — на дату этой же части;
- оклад — на каждый день; удержания за опоздание/автозакрытие/прогул — на дату нарушения;
- премии за места, «QR+Н» и планы продаж — на последний день завершённого месяца.

Интерфейс остаётся привычным: поля на месте, при сохранении система спрашивает «применить с даты» и сама закрывает прежний период накануне; ниже блока — история периодов.

## 1. БД — `backend/prisma/schema.prisma` + миграция `salary_effective_periods`

| Сущность | Хранение | Тип шкалы |
|---|---|---|
| Общие параметры: `taxPercent`, `workMode*/autoClose*/truancyEnforced`, `salesBonus*`, `cashQrBonus*` | **новая** `SalaryGlobalParams` (`salary_global_params`): `id, dateFrom?, dateTo?` + 13 полей | непрерывная |
| Бригадир | `SalaryGlobalSetting` (синглтон) — остаются `id, brigadierUserId, timestamps` | не датирован |
| Ставки направления: `vsPercent, splitSign, splitClose, managerPercent, surveyorPercent, brigadierPercent, minPrepaidPercent` | **новая** `SalaryCategoryRates` (`salary_category_rates`): `categoryId` (Cascade), `dateFrom?, dateTo?` + 7 полей | непрерывная |
| Направление: код, название, ВС, активность, порядок | `SalaryCategory` (7 полей ставок убираются) | не датирован |
| Правила по офисам | `SalaryRateRule` + `dateFrom?, dateTo?` (`isActive` остаётся) | необязательная |
| Оклады | `SalaryEmployeeSalary` + `dateFrom?, dateTo?`; `@@unique([userId])` → индекс | необязательная |
| Планы продаж | `SalaryManagerSalesPlan` + `dateFrom?, dateTo?`; `@@unique([userId])` → индекс | необязательная |

Типы шкал:
- **Непрерывная** (общие параметры, ставки направления): периоды идут вплотную, последний — бессрочный; на любую дату действует ровно один период (до первого — первый). Изменение = новая версия «с даты», прежняя закрывается накануне.
- **Необязательная** (оклад, план, правило): период может быть ограничен; вне периодов значения нет (правило вне периода → ставка направления).

Миграция (порядок важен, по образцу `20261201150000_work_day_user_schedule_periods`): создать `salary_global_params` → backfill из синглтона (одна строка, обе границы `NULL`) → `DROP COLUMN` параметров из `salary_global_settings`; создать `salary_category_rates` → backfill по строке на направление → `DROP COLUMN` × 7 из `salary_categories`; `ALTER TABLE` правил/окладов/планов (даты, снять уникальность). SQL прогошу в откатываемой транзакции на локальной БД. ⚠️ На проде — бэкап БД перед деплоем.

## 2. Backend: выбор значений «на дату»

- **Новый `backend/src/common/utils/effective-periods.helper.ts`** (чистые функции, стиль `manager-substitutions.helper.ts`): `findPeriodOn`, `periodsOverlap`, `findPeriodsOverlap`, `addDaysUtc`, `validateContinuousChain` (непрерывность + открытый конец). `findSchedulePeriodForDate` / `findSchedulePeriodsOverlap` из work-days переключаю на него (реэкспорт, тесты остаются).
- **Новый `services/salary-rate-resolver.ts`**: один раз грузит все периоды и строит резолвер — `globalParamsAt(date)`, `categoryRatesAt(categoryId, date)`, `rulePercentAt(categoryId, officeId, role, date)`, `salaryAt(userId, date)`, `planAt(userId, date)`.
- **`services/salary-calc-rows.ts`**: ставка считается на каждую часть отдельно (приоритет «переопределение договора → правило офиса → правило всех офисов → направление» — на дату части); производные фонды (замерщик/ВС/бригадир) и налог — по ставке своей части. `minPrepaidPercent` — на дату `signedAt`. В строку добавляются `netFactor`, `surveyorAmountNet`, `vsAmountNet`, `brigadierAmountNet`, `rateParts[]` (дата, проценты, сплит, налог части); `percents`/`split` остаются как ставка части «заключение» (для совместимости).
- **`salary-calculation.service.ts`**: нет-суммы считаются на бэке — `bySurveyor[].amountNet`, `byOffice[].byCategory[].vsAmountNet/brigadierAmountNet`, `byOffice[].totals.*Net`; `vsByCategory[].vsPercent` — на дату конца периода; `settings.netFactor` остаётся (на дату конца периода) для старых снапшотов.
- **`salary-employee-salaries.service.ts`**: оклад 1/N на каждый день по периоду этого дня; флаги и суммы удержаний — на дату события; доля прогула — оклад на дату прогула. В выплату добавляется `parts[]` (разбивка по периодам оклада), `monthlySalary` — значение последнего периода.
- **`salary-bonuses.service.ts`**: места, минимум, «QR+Н» и план менеджера — на последний день завершённого месяца.
- **`salary-my.service.ts`**: нет-суммы из полей строк вместо `settings.netFactor`.
- **`salary-contracts-sync.service.ts`**: `minPrepaidPercent` на дату заключения.

## 3. Backend: API настроек — `salary-settings.service.ts`, контроллер, DTO

- `GET /admin/salary/settings` — новая форма: `global { brigadierUserId, brigadierName, paramsPeriods[] }`, `employeeSalaries[]` / `managerSalesPlans[]` — по сотруднику с `periods[]`, `categories[]` — справочные поля + `ratePeriods[]` + `rateRules[]` с датами. Даты — «ГГГГ-ММ-ДД».
- Новые маршруты (`SUPER_ADMIN`), все — полный список периодов с транзакционной синхронизацией (как `workDaySchedulePeriods`): `PUT /settings/global-params`, `PUT /settings/categories/:id/rates`, `PUT` и `DELETE /settings/employee-salaries/:userId`, `PUT` и `DELETE /settings/sales-plans/:userId`.
- Существующие: `PUT /settings/global` — только `brigadierUserId`; `PATCH /categories/:id` — справочники и ВС; `createCategory` создаёт и первый бессрочный период ставок; `PUT /categories/:id/rate-rules` принимает `id?/dateFrom/dateTo`.
- Валидация: непрерывная шкала для общих параметров и ставок направления; отсутствие пересечений — для окладов, планов и правил (в рамках «направление+офис+должность»); корректность дат и диапазоны чисел. Ошибки — `BadRequestException` с текстом. Первичный посев (`ensureDefaults`, `DEFAULT_SALARY_CATEGORIES`) создаёт и строки периодов.
- Спека `effective-periods.helper.spec.ts` + `salary-calc-rows.spec.ts` (ставки частей на разные даты, оклад посреди месяца, премия на конец месяца).

## 4. Frontend

- **`shared/lib/effective-periods.ts`**: общие чистые функции, поднятые из `user-schedule-periods.utils.ts` (поиск на дату, пересечения, вставка «с даты» с обрезкой прежнего и возвратом, статус, описание, `affectPast` с функцией-ключом значения) + правила непрерывной шкалы (`insertVersion`, `removeVersion`: последняя → прежняя становится бессрочной, средняя → прежняя продлевается, первая → у следующей снимается начало). Work-days утилиты переходят на них.
- **`shared/api/accounting/admin-salary.ts`**: типы периодов, нормализация дат, новые функции; в `SalaryCategory` остаются «текущие» ставки (период на сегодня) — `SalaryContractsView`/`ContractFormModal` не меняются.
- **Компоненты `views/admin/Accounting/Salary/periods/`**: `EffectiveDateModal` («Применить с даты», по умолчанию сегодня; необязательные «по дату» и «Вернуть прежние значения»; живая подсказка «прежний период действует по …»; при затрагивании прошедших дней — `ConfirmModal`) и `EffectivePeriodsList` (строки периода со статусом, изменение/удаление, `renderValue`).
- **«Настройки» (`SalarySettingsView.tsx`, `useSalarySettings.ts`, `SalaryCategoryModal.tsx`, `SalaryRateRuleModal.tsx`)**:
  - блоки «Общие параметры», «Контроль дисциплины», «Премии» показывают период на сегодня; «Сохранить параметры» → `EffectiveDateModal` → `PUT global-params`; ниже — сворачиваемая «История параметров» (версии с перечнем изменившихся полей, правка/удаление);
  - «Оклады» и «Планы продаж» — по сотруднику: текущее значение + раскрывающаяся история периодов; добавление сотрудника — сразу с датой; сохраняется сразу;
  - «Направления»: таблица показывает текущие ставки; в модалке — справочники и ставки; при изменении ставок — «Применить ставки с даты»; там же история ставок;
  - «Правила по офисам»: модалка получает «с даты» / «по дату»; чип показывает период.
- **Расчёт и «Моя з/п» (`SalaryCalcView.tsx`, `MySalaryPageView.tsx`)**: нет-суммы берутся из полей бэка через помощник `netAmount(value, net, netFactor)` (для старых снапшотов — прежнее умножение); пометка «ставки менялись», если `rateParts` части различаются.

## 5. Что не датировано

Назначения (бригадир, ВС направлений), код/название/активность направления, точечные переопределения % по договору, подмены менеджеров (уже с периодами). Подтверждённые ведомости не меняются.

## Проверка

1. `cd backend`: `npx prisma validate`; прогоны миграции в откатываемой транзакции; `npx prisma migrate deploy` (локальная БД без сброса); `npx nest build`, eslint, `npx jest`.
2. `cd frontend`: `npm run type-check`, `npm run lint`, `npx jest`, `npm run build`.
3. API на второй копии бэка (порт 3002, как в прошлый раз):
   - налог «с 15-го»: месяц до 15-го не меняется, после — по новой ставке; изменение «с будущего числа» не трогает прошлое;
   - ставка направления «с 1-го»: у договора «заключение» в прошлом месяце и «закрытие» в текущем части считаются разными ставками;
   - оклад «с 15-го» — пропорционально дням; план на ограниченный период — премия только в этих месяцах;
   - пересечение периодов, разрыв непрерывной шкалы, конец раньше начала → 400 с текстом;
   - cũые снапшоты ведомостей открываются.
4. Перезапуск бэка на `:3001` — за вами (как в прошлый раз: там запущена старая сборка).
