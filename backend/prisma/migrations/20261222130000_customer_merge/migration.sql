-- Объединение карточек-дублей заказчиков (суперадмин): карточка-дубль помечается ссылкой
-- на основную карточку и уходит в корзину; все её связи (договоры, замеры, расчёты, задачи…)
-- переносятся на основную. Помеченную карточку нельзя восстановить из корзины.

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "merged_into_customer_id" TEXT;

-- CreateIndex
CREATE INDEX "customers_merged_into_customer_id_idx" ON "customers"("merged_into_customer_id");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_merged_into_customer_id_fkey" FOREIGN KEY ("merged_into_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
