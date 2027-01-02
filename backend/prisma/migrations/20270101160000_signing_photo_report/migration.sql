-- Фотоотчёт к акту и комментарий заказчика при подписании (цифровая приёмка).
ALTER TABLE "contract_document_signing_sessions"
  ADD COLUMN "photoReport" JSONB,
  ADD COLUMN "customerComment" TEXT;
