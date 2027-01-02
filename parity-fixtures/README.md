# Фикстуры паритета формул (frontend ↔ backend)

Одни и те же бизнес-формулы считаются и на фронтенде (живой preview в редакторе договора),
и на бэкенде (списки, план-графики, начисления, з/п). Этот каталог — общие входы и ожидаемые
результаты для них: каждый JSON читают jest-тесты **на обеих сторонах**, поэтому изменение
формулы только с одной стороны роняет тест именно там, где её изменили.

| Фикстура | Что считает | Фронтенд | Бэкенд |
|---|---|---|---|
| `contract-discount.json` | Эффективный % скидки договора и Д/с (рубли → % от итога сметы) | `platform/form/packageContractDiscount.ts` | `contract-document-packages/shared/package-discount.ts` |
| `payment-allocations.json` | Распределение оплат по основаниям (договор / Д/с, возвраты) | `platform/hub/pipeline/packagePipeline.ts` | `list-pipeline/package-list-pipeline-status.ts` |
| `windows-prepayment-70.json` | Дата выхода оплат на ≥70% (срок по «Окнам») | там же | там же |
| `payable-breakdown.json` | Сумма к оплате: договор + Д/с, изделия (окна/двери/потолки) | `platform/payments/packagePaymentTotals.ts` | `computePayableBreakdown` |
| `signed-addenda.json` | «СД итог.» — сумма подписанных Д/с | `packages/pages/contracts/list/contractsListUtils.ts` | `computePackageSignedAddendaTotalRub` |
| `payment-coverage.json` | Покрытие оплат, перелив на Д/с, допуск 0,50 ₽ | `platform/payments/packagePaymentCoverage.ts` | `explainPackageListPipelineStatus` |
| `final-estimate-rows.json` | Строки итоговой сметы за вычетом непроводимых работ + распределение по мастерам | `platform/editor/shared/finalEstimateSummary.ts` | `installer-settlements/installer-accrual.ts` |
| `installer-accrual.json` | «Начислено» мастеру по заказ-наряду (скидка × налог × наценка × разряд, «Углы») | `platform/editor/shared/finalEstimateWorkOrderAccrual.ts` | `computeInstallerAccrual` |
| `installer-grade.json` | Разряд мастера на дату (якорь: прикрепление → ведомость → договор) | `shared/lib/installer-grades` | `installer-grade-resolver.ts` |
| `effective-periods.json` | Периоды действия «значение на дату» | `shared/lib/effective-periods` | `common/utils/effective-periods.helper.ts` |
| `customer-fill-percent.json` | Заполненность карточки заказчика (5 / 12 слотов) | `CRM/Customers/shared/crmCustomerFillPercent.ts` | `crm-customer-fill-percent.util.ts` |

## Правила

- Фикстура = `{ description, frontend, backend, cases: [{ name, …входы, expected }] }`.
  Ожидания считаются один раз (руками или прогоном одной стороны с ручной проверкой) и **не
  пересчитываются автоматически** при правке формулы: сначала решите, какая сторона верна.
- Входы — данные в том виде, в каком они лежат в БД (`formData` пакета, строки журнала оплат),
  без нормализации формы: обе стороны обязаны одинаково читать сырой JSON.
- Деньги сравниваются с точностью до 10⁻⁶ (дробные проценты) или до копейки (начисления);
  порядок строк не важен — тесты сортируют по ключу.
- Новую дублированную формулу добавляйте сюда сразу: фикстура + по тесту на каждой стороне
  (`*.parity.spec.ts` в backend, `*.parity.test.ts` / `__tests__/parity*.test.ts` во frontend).
  Загрузчик: `common/testing/parity-fixture.ts` и `shared/lib/parity/loadParityFixture.ts`.

## Что уже нашлось

- «Окна»: на бэкенде возврат (REFUND) не уменьшал накопленную оплату при поиске даты выхода на 70% —
  теперь уменьшает, как на фронте.
- Счёт на оплату: копия распределения оплат в панели выставления счетов игнорировала возвраты —
  подсказанная сумма счёта после возврата была занижена. Теперь использует общий расчёт.
- Скидка в рублях: четыре копии резолвера (одна на фронте, три на бэке) с разной базой пересчёта
  (одни брали сумму строк сметы при пустом `total`, другие — только `total`). Один резолвер —
  `package-discount.ts`, база как на фронте: только `snapshot.total`.
