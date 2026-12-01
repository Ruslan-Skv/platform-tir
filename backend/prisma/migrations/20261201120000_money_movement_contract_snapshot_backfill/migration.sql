-- Журнал ДП: восстанавливаем устаревшие снимки номера договора и заказчика
-- в автоматических записях по оплатам. Номер в пакете менялся после проведения
-- оплаты (например, после отмены подписания договору присвоили новый номер),
-- а снимок в записи журнала оставался прежним.
-- (Дальше снимок поддерживается приложением — MoneyMovementPackageSnapshotService.)

-- Только записи по оплатам (sourceId заполнен): ручные записи журнала вводят
-- номер и заказчика вручную. Пустые значения в пакете снимок не затирают.
UPDATE "money_movements" AS m
SET
  "contractNumber" = COALESCE(
    NULLIF(TRIM(pkg."formData" #>> '{contract,number}'), ''),
    m."contractNumber"
  ),
  "customerName" = COALESCE(
    NULLIF(TRIM(pkg."formData" #>> '{customer,fullName}'), ''),
    m."customerName"
  )
FROM "contract_document_packages" AS pkg
WHERE m."packageId" = pkg."id"
  AND m."sourceId" IS NOT NULL
  AND (
    (
      NULLIF(TRIM(pkg."formData" #>> '{contract,number}'), '') IS NOT NULL
      AND m."contractNumber" IS DISTINCT FROM NULLIF(TRIM(pkg."formData" #>> '{contract,number}'), '')
    )
    OR (
      NULLIF(TRIM(pkg."formData" #>> '{customer,fullName}'), '') IS NOT NULL
      AND m."customerName" IS DISTINCT FROM NULLIF(TRIM(pkg."formData" #>> '{customer,fullName}'), '')
    )
  );
