-- Доплата «транспортные» сотрудникам: месячная сумма устанавливается индивидуально
-- и действует на период (оклады и планы продаж хранятся так же). В расчёте з/п каждому
-- дню периода начисляется 1/N суммы, действующей на этот день.

-- CreateTable
CREATE TABLE "salary_employee_transports" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "monthlyAmount" DECIMAL(12,2) NOT NULL,
    "dateFrom" DATE,
    "dateTo" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_employee_transports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "salary_employee_transports_userId_dateFrom_idx" ON "salary_employee_transports"("userId", "dateFrom");

-- CreateIndex
CREATE INDEX "salary_employee_transports_dateTo_idx" ON "salary_employee_transports"("dateTo");

-- AddForeignKey
ALTER TABLE "salary_employee_transports" ADD CONSTRAINT "salary_employee_transports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
