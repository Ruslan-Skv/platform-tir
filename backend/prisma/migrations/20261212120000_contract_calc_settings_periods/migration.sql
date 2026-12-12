-- Настройки расчётов по договорам (наценка и налог заказ-наряда, цена угла для потолков, порог
-- оплаты Акта начала работ) становятся периодами с моментом начала действия: подписанный договор
-- считается по значениям на момент подписания, черновик — по действующим сейчас. Смена настроек
-- больше не пересчитывает заключённые договоры, оплаты по ним и зарплаты.
-- Граница периода — момент времени, а не дата: подписание фиксируется с точностью до секунды,
-- и договор, подписанный сегодня до смены наценки, не должен её получить.
-- Текущие значения переносятся одним периодом «с начала учёта» — все договоры считаются так же,
-- как до миграции. Пакеты договоров не затрагиваются.
-- Порядок операций важен: сначала перенос, потом удаление старых колонок.

-- CreateTable
CREATE TABLE "contract_document_calc_settings_periods" (
    "id" TEXT NOT NULL,
    "kind" "ContractDocumentPackageKind" NOT NULL,
    "dateFrom" TIMESTAMP(3) NOT NULL,
    "windowsWorkOrderMarkupPercent" INTEGER,
    "ceilingsWorkOrderCornerPrice" INTEGER,
    "repairWorkOrderMarkupPercent" INTEGER,
    "repairWorkOrderTaxPercent" INTEGER,
    "repairWorkStartMinPayPercent" INTEGER,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_document_calc_settings_periods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contract_document_calc_settings_periods_kind_dateFrom_idx" ON "contract_document_calc_settings_periods"("kind", "dateFrom");

-- AddForeignKey
ALTER TABLE "contract_document_calc_settings_periods" ADD CONSTRAINT "contract_document_calc_settings_periods_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Перенос текущих значений: по одному периоду «с начала учёта» на направление с сохранёнными
-- настройками. У направлений без строки настроек значений не было — для них остаются те же
-- значения по умолчанию, что и раньше (наценка 33%, порог оплаты 70%). Кто и когда менял
-- значения последним, берётся из прежней строки настроек.
INSERT INTO "contract_document_calc_settings_periods" (
    "id", "kind", "dateFrom",
    "windowsWorkOrderMarkupPercent", "ceilingsWorkOrderCornerPrice",
    "repairWorkOrderMarkupPercent", "repairWorkOrderTaxPercent", "repairWorkStartMinPayPercent",
    "changedById", "createdAt"
)
SELECT
    md5(random()::text || clock_timestamp()::text),
    s."kind",
    '1970-01-01 00:00:00',
    s."windowsWorkOrderMarkupPercent",
    s."ceilingsWorkOrderCornerPrice",
    s."repairWorkOrderMarkupPercent",
    s."repairWorkOrderTaxPercent",
    s."repairWorkStartMinPayPercent",
    s."updatedById",
    s."updatedAt"
FROM "contract_document_repair_settings" s;

-- AlterTable
ALTER TABLE "contract_document_repair_settings"
    DROP COLUMN "windowsWorkOrderMarkupPercent",
    DROP COLUMN "repairWorkOrderMarkupPercent",
    DROP COLUMN "repairWorkOrderTaxPercent",
    DROP COLUMN "ceilingsWorkOrderCornerPrice",
    DROP COLUMN "repairWorkStartMinPayPercent";
