# Build stage: node:20-slim (Debian bookworm) — Prisma 5.x поддерживает OpenSSL 3.0;
# bullseye (EOL) больше не подходит: его security-репозиторий истёк, apt-get падает.
# Alpine/musl не подходят для Prisma.
FROM node:20-slim AS builder

# Husky/git hooks не нужны в образе; CI=true — стандартный маркер для install-скриптов
ENV HUSKY=0
ENV CI=true

RUN apt-get update -y && apt-get install -y --no-install-recommends \
    openssl ca-certificates python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies (retry config for flaky networks)
# scripts/ ещё не скопирован — postinstall удаляем; prisma generate ниже после COPY prisma/
COPY package.json package-lock.json ./
RUN npm pkg delete scripts.postinstall && \
    npm config set fetch-retries 5 && \
    npm config set fetch-retry-mintimeout 20000 && \
    npm config set fetch-retry-maxtimeout 120000 && \
    npm config set audit false && \
    npm ci

# Copy prisma and generate client
COPY prisma ./prisma/
RUN npx prisma generate

# Build application
COPY . .
RUN npm run build

# Production stage
# OpenSSL нужен Prisma Schema Engine (migrate deploy). apt-get работает в CI и локально; на VPS — образы из GHCR.
FROM node:20-slim AS runner

RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates wget \
    && rm -rf /var/lib/apt/lists/*

# pg_dump — скачивание копии базы из админки (кнопка в шапке, только суперадмин).
# Версия клиента должна совпадать с major-версией сервера (postgres:16 в docker-compose.infra.yml):
# младший отказывается работать со старшим сервером, старший пишет в дамп операторы, которых на сервере нет.
# При смене версии postgres — поменяйте и суффикс пакета. В репозитории Debian bookworm только 15-я версия,
# поэтому клиент ставится из репозитория PostgreSQL (PGDG).
RUN mkdir -p /usr/share/postgresql-common/pgdg \
    && wget -q -O /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
         https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    && printf 'Types: deb\nURIs: https://apt.postgresql.org/pub/repos/apt\nSuites: bookworm-pgdg\nComponents: main\nSigned-By: /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc\n' \
         > /etc/apt/sources.list.d/pgdg.sources \
    && apt-get update -y \
    && apt-get install -y --no-install-recommends postgresql-client-16 \
    && rm -rf /var/lib/apt/lists/*

# НУЦ Минцифры — TLS для platform-api2.max.ru (без них fetch в контейнере падает по SSL)
COPY certs/russian_trusted_root_ca.pem certs/russian_trusted_sub_ca.pem /app/certs/
RUN mkdir -p /usr/local/share/ca-certificates \
    && (wget -q -O /usr/local/share/ca-certificates/russian_trusted_root_ca.crt \
          https://gu-st.ru/content/lending/russian_trusted_root_ca_pem.crt \
        || tr -d '\r' < /app/certs/russian_trusted_root_ca.pem \
          > /usr/local/share/ca-certificates/russian_trusted_root_ca.crt) \
    && (wget -q -O /usr/local/share/ca-certificates/russian_trusted_sub_ca.crt \
          https://gu-st.ru/content/lending/russian_trusted_sub_ca_pem.crt \
        || tr -d '\r' < /app/certs/russian_trusted_sub_ca.pem \
          > /usr/local/share/ca-certificates/russian_trusted_sub_ca.crt) \
    && update-ca-certificates \
    && { tr -d '\r' < /usr/local/share/ca-certificates/russian_trusted_root_ca.crt; printf '\n'; \
         tr -d '\r' < /usr/local/share/ca-certificates/russian_trusted_sub_ca.crt; printf '\n'; } \
       > /app/certs/russian-trusted-node.pem

# Node.js 20 по умолчанию доверяет только Mozilla CA, не /etc/ssl/certs
ENV NODE_USE_SYSTEM_CA=1
ENV NODE_EXTRA_CA_CERTS=/app/certs/russian-trusted-node.pem

WORKDIR /app

ENV NODE_ENV=production
ENV HUSKY=0
ENV CI=true

# Create non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nestjs

# Install production dependencies only (retry config for flaky networks)
COPY package.json package-lock.json ./
# prepare/husky и postinstall — только для локальной разработки; prisma generate ниже
RUN npm pkg delete scripts.prepare scripts.postinstall && \
    npm config set fetch-retries 5 && \
    npm config set fetch-retry-mintimeout 20000 && \
    npm config set fetch-retry-maxtimeout 120000 && \
    npm config set audit false && \
    npm ci --omit=dev && npm cache clean --force

# Copy prisma schema, migrations and create-super-admin script
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma/migrations ./prisma/migrations
COPY prisma/data ./prisma/data
COPY prisma/create-super-admin.cjs ./prisma/create-super-admin.cjs
COPY prisma/seed-product-card-badges.cjs ./prisma/seed-product-card-badges.cjs
COPY prisma/seed-quiz-remont.cjs ./prisma/seed-quiz-remont.cjs
# Сид библиотеки шаблонов договоров + снимки для запуска в контейнере
COPY prisma/seed-contract-template-presets.cjs ./prisma/seed-contract-template-presets.cjs
# Системный сид нового экземпляра (настройки, бейджи, мобильное меню, библиотека шаблонов, квизы) — общая логика с демо-сидом
COPY prisma/seed-system.cjs ./prisma/seed-system.cjs
COPY prisma/contract-template-presets.core.cjs ./prisma/contract-template-presets.core.cjs
# Сид раздела «Окна» (настройки + бренды/системы REHAU, VEKA, WHS)
COPY prisma/seed-windows.cjs ./prisma/seed-windows.cjs
# Сид раздела «Натяжные потолки» (настройки + виды полотен, для запуска в контейнере)
COPY prisma/seed-stretch-ceilings.cjs ./prisma/seed-stretch-ceilings.cjs
# Сид раздела «Мебель» (настройки + категории и изделия, для запуска в контейнере)
COPY prisma/seed-furniture.cjs ./prisma/seed-furniture.cjs
# Сид раздела «Жалюзи» (настройки + категории и изделия, для запуска в контейнере)
COPY prisma/seed-blinds.cjs ./prisma/seed-blinds.cjs
# Зачистка осиротевших файлов uploads/knowledge (запускается вручную в контейнере)
COPY prisma/cleanup-knowledge-uploads.cjs ./prisma/cleanup-knowledge-uploads.cjs
# Разовый перенос base64-картинок каталога ремонта из БД в uploads/service-catalog (запускается вручную в контейнере)
COPY prisma/migrate-service-catalog-images-to-uploads.cjs ./prisma/migrate-service-catalog-images-to-uploads.cjs
COPY prisma/seed-data ./prisma/seed-data
RUN npx prisma generate

# Copy built application
COPY --from=builder /app/dist ./dist

# Fonts for PDF stamps (remote signing ПЭП): Roboto TTF under assets/fonts
COPY assets ./assets

# Служебные утилиты (max-group-chat-id.mjs и др.) — запуск вручную в контейнере
COPY scripts ./scripts

# Create uploads directory (backend stores files here)
RUN mkdir -p uploads

# Give nestjs ownership of /app (required for prisma migrate deploy to write engines)
RUN chown -R nestjs:nodejs /app

USER nestjs

# Строки кода проекта — индикатор на дашборде админки (только суперадмин). Исходников всего проекта
# в образе нет: число считает CI (scripts/count-loc.mjs) и передаёт build-arg PROJECT_LOC.
# Стоит после слоёв с COPY, чтобы смена числа не сбрасывала кэш слоёв выше.
ARG PROJECT_LOC
ENV PROJECT_LOC=${PROJECT_LOC}

EXPOSE 3001

# Run migrations then start the app
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/src/main.js"]
