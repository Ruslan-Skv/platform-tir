-- Платёжные ссылки: заказчик платит по ссылке (реквизиты, QR, «Я оплатил», онлайн-оплата ЮKassa).
CREATE TYPE "ContractDocumentPaymentLinkStatus" AS ENUM ('ACTIVE', 'NOTIFIED', 'PAID', 'CANCELLED', 'EXPIRED');

CREATE TABLE "contract_document_payment_links" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT,
    "packageId" TEXT,
    "token" TEXT NOT NULL,
    "status" "ContractDocumentPaymentLinkStatus" NOT NULL DEFAULT 'ACTIVE',
    "amount" DECIMAL(12,2) NOT NULL,
    "purpose" TEXT NOT NULL,
    "customerName" TEXT,
    "executorSnapshot" JSONB,
    "paymentQrs" JSONB,
    "expiresAt" TIMESTAMP(3),
    "notifiedAt" TIMESTAMP(3),
    "notifierName" TEXT,
    "notifierComment" TEXT,
    "paidAt" TIMESTAMP(3),
    "paymentId" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "providerPaymentId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contract_document_payment_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "contract_document_payment_links_token_key" ON "contract_document_payment_links"("token");
CREATE UNIQUE INDEX "contract_document_payment_links_paymentId_key" ON "contract_document_payment_links"("paymentId");
CREATE UNIQUE INDEX "contract_document_payment_links_providerPaymentId_key" ON "contract_document_payment_links"("providerPaymentId");
CREATE INDEX "contract_document_payment_links_packageId_createdAt_idx" ON "contract_document_payment_links"("packageId", "createdAt");
CREATE INDEX "contract_document_payment_links_invoiceId_idx" ON "contract_document_payment_links"("invoiceId");
CREATE INDEX "contract_document_payment_links_status_idx" ON "contract_document_payment_links"("status");

ALTER TABLE "contract_document_payment_links" ADD CONSTRAINT "contract_document_payment_links_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "contract_document_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "contract_document_payment_links" ADD CONSTRAINT "contract_document_payment_links_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "contract_document_payment_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "contract_document_payment_links" ADD CONSTRAINT "contract_document_payment_links_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "contract_document_package_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "contract_document_payment_links" ADD CONSTRAINT "contract_document_payment_links_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "contract_document_payment_links" ADD CONSTRAINT "contract_document_payment_links_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "payment_link_bell_events" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "paymentLinkId" TEXT NOT NULL,
    "packageId" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_link_bell_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "payment_link_bell_events_recipientId_createdAt_idx" ON "payment_link_bell_events"("recipientId", "createdAt");
CREATE INDEX "payment_link_bell_events_paymentLinkId_idx" ON "payment_link_bell_events"("paymentLinkId");
ALTER TABLE "payment_link_bell_events" ADD CONSTRAINT "payment_link_bell_events_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Флаг уведомления «Платёжные ссылки» в настройках колокольчика (по ролям и личных).
ALTER TABLE "admin_notifications_block" ADD COLUMN "notifyOnPaymentLinks" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "user_admin_notification_override" ADD COLUMN "notifyOnPaymentLinks" BOOLEAN NOT NULL DEFAULT true;
