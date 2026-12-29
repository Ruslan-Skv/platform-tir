# Развёртывание Platform TIR в production

## Требования

- Docker и Docker Compose
- **Миграция на новый сервер:** см. [docs/MIGRATION-REG-TO-TIMEWEB.md](docs/MIGRATION-REG-TO-TIMEWEB.md)
- Домен (для SSL)
- Сертификаты Let's Encrypt (опционально, для HTTPS)
- **VPS:** рекомендуется минимум 4 GB RAM, 2 vCPU. См. [docs/VPS-OPTIMIZATION.md](docs/VPS-OPTIMIZATION.md) для подбора параметров и оптимизации производительности.

---

## Быстрый старт

### 1. Подготовка переменных окружения

```bash
cp .env.example .env
```

Отредактируйте `.env` и укажите:

| Переменная | Описание |
|------------|----------|
| `SITE_URL` | Публичный URL сайта, напр. `https://example.com` |
| `NEXT_PUBLIC_API_URL` | URL API для браузера, напр. `https://example.com/api/v1` |
| `CORS_ORIGIN` | Разрешённый origin (через запятую), напр. `https://example.com` |
| `API_BASE_URL` | URL бэкенда, напр. `https://example.com/api/v1`. Для картинок /uploads/ суффикс /api/v1 убирается автоматически |
| `POSTGRES_PASSWORD` | **Обязательно** — пароль PostgreSQL |
| `DATABASE_URL` | Connection string БД (должен соответствовать POSTGRES_*) |
| `JWT_SECRET` | **Обязательно** — секрет JWT (минимум 32 символа) |
| `SITE_URL` | **Для писем** — публичный URL (восстановление пароля, ссылки в письмах заказов) |
| `MAIL_FROM`, `SMTP_*` | Отправка email (восстановление пароля, заказы). Без SMTP письма не отправятся |
| `YANDEX_CLIENT_ID` | Client ID из приложения Яндекс ID (для входа через Яндекс) |
| `YANDEX_CLIENT_SECRET` | Client secret приложения Яндекс ID |

**Вход через Яндекс ID:** см. раздел [«Настройка Yandex OAuth»](#настройка-yandex-oauth) ниже.

Сгенерировать JWT_SECRET:
```bash
openssl rand -hex 32
```

### 2. Запуск

**Вариант A: Образы из GitHub Actions (рекомендуется для VPS)**

Образы собираются при push в `main` и публикуются в GitHub Container Registry. На сервере только pull:

```bash
# После push в main — дождаться успешного завершения workflow в Actions
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml pull
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml up -d
```

Используется `docker-compose.infra.yml` (вместо `docker-compose.yml`), чтобы не тянуть конфигурацию с `build` — иначе Compose попытается собрать образы.

Если репозиторий в другой организации: `GHCR_IMAGE_PREFIX=ghcr.io/your-username docker compose ...`

**Вариант B: Сборка на сервере** (если CI недоступен)

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

(Соберёт образы и присвоит им теги из `image:`.)

### 3. Создание супер-администратора

```bash
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml exec backend node prisma/create-super-admin.cjs
```

Email по умолчанию: `admin@platform.local`; пароль — из `SUPER_ADMIN_PASSWORD` (если не задан, скрипт сгенерирует случайный и напечатает один раз).  
Переменные: `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`

---

## Настройка Yandex OAuth

Если при нажатии «Войти через Яндекс» появляется «Вход через Яндекс временно недоступен» или `GET /api/v1/auth/yandex` возвращает 400:

### 1. Переменные окружения

Убедитесь, что в `.env` указаны и переданы в backend:

```
SITE_URL=https://601270.ru
YANDEX_CLIENT_ID=<Client ID из панели>
YANDEX_CLIENT_SECRET=<Client secret>
```

Без `YANDEX_CLIENT_ID` бэкенд возвращает 400. `docker-compose.prod.yml` передаёт эти переменные в backend.

### 2. Регистрация приложения в Яндекс OAuth

1. Перейдите на [oauth.yandex.com](https://oauth.yandex.com/) и войдите в аккаунт.
2. [Создайте приложение](https://oauth.yandex.com/client/new/id).
3. **Платформа:** выберите **Web services**.
4. **Redirect URI** — укажите **точно** (без слэша в конце):
   ```
   https://601270.ru/auth/yandex/callback
   ```
   Для кириллического домена добавьте второй URI:
   ```
   https://xn-----mlcbabasabfm9bcdf6aacfbc3aeg7f4dwdza7f.xn--p1ai/auth/yandex/callback
   ```
5. **Права доступа:** включите «Яндекс ID» → имя, email, аватар (нужно для входа).
6. Сохраните приложение. Скопируйте **Client ID** и **Client secret**.

### 3. Статус «НЕ подключен» в личном кабинете Яндекс ID

В [id.yandex.ru](https://id.yandex.ru) → «Приложения с доступом к аккаунту» приложение может показывать «НЕ подключен», пока вы не выполнили хотя бы один вход через него. После успешной авторизации статус изменится.

### 4. Перезапуск после изменений

После добавления переменных в `.env`:
```bash
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml up -d
```

---

## Яндекс.Метрика (публичная часть)

Счётчик подключён в layout'е сайта и на странице 404 (`frontend/src/app/not-found.tsx`): публичные страницы — да, `/admin` и квизы на отдельных доменах — нет (у них свои страницы 404 без счётчика). Переходы внутри SPA Метрика не отслеживает сама, поэтому показ отправляется при каждой смене адреса.

Номер счётчика вшивается в образ frontend при сборке, в `.env` на сервере его задавать не нужно:

1. В [Метрике](https://metrika.yandex.ru) создайте счётчик с адресом сайта `https://601270.ru`. «Код счётчика» копировать не нужно.
2. GitHub → Settings → Secrets and variables → Actions → **Variables** → создайте `NEXT_PUBLIC_YANDEX_METRIKA_ID` с номером счётчика.
3. Запустите workflow **Build and push Docker images** (или сделайте push в `main`), затем на сервере `docker compose … pull && docker compose … up -d`.

Без переменной счётчик не подключается, а CSP остаётся прежним. При включённом счётчике CSP разрешает адреса Метрики в `script-src`, `connect-src` и `frame-src` — весь список из документации ([Установка счетчика на сайт с CSP](https://yandex.ru/support/metrica/code/install-counter-csp.html)), не только `mc.yandex.ru`: в режиме без сторонних cookie (когда браузер их блокирует) `tag.js` отправляет показы на `mc.yandex.md` и вставляет iframe `mc.yandex.md/metrika/match.html`. Список — в `frontend/next.config.js`.

Ошибки в консоли при проверке: `net::ERR_ABORTED 499` на `tag.js` — это не сайт: так локальный блокировщик рекламы (например, Kaspersky с перехватом HTTPS) подменяет скрипт Метрики пустым ответом.

Проверка: в DevTools → Network есть запросы к `mc.yandex.ru/watch`; в Метрике — «Настройка» → «Проверка счётчика». Параметры счётчика (карта кликов, Вебвизор, точный показатель отказов) — в `frontend/src/features/yandex-metrika/yandex-metrika.ts`.

Страницы 404. Метрика не получает HTTP-статус, поэтому визит, в котором показана страница 404, помечается параметром «Страница 404» с адресом страницы (`ym(…, 'params', …)`). Смотреть в Метрике: «Отчёты» → «Содержание» → «Параметры визитов». Несуществующие адреса (`/blog/<нет>`, `/product/<нет>`, `/catalog/products/<нет>` и т. п.) отдают настоящий статус 404.

---

## Сессии и `/auth/refresh` (401 в консоли)

Access-токен хранится в `localStorage`, refresh — в httpOnly cookie `rt` (path `/api/v1/auth`, `Secure` в production).

После деплоя с новой схемой авторизации пользователям с **старыми** токенами в браузере нужно **выйти и войти снова** — иначе в консоли будут 401 на `POST /api/v1/auth/refresh` (cookie `rt` нет или сессия в БД отозвана).

Проверка на сервере:

| Что проверить | Значение |
|---------------|----------|
| `CORS_ORIGIN` | `https://601270.ru` (+ зеркала при необходимости) |
| `REFRESH_COOKIE_SECURE` | `true` при HTTPS |
| `REFRESH_COOKIE_DOMAIN` | пусто или `.601270.ru` (не ставить, если сомневаетесь) |
| `NEXT_PUBLIC_API_URL` при сборке frontend | `/api/v1` (относительный, см. GitHub Actions) |
| Миграции | `docker compose … exec backend npx prisma migrate deploy` |

После входа в DevTools → Application → Cookies → `601270.ru` должна появиться cookie `rt` с path `/api/v1/auth`.

---

## Несколько доменов и зеркалирование

**Основной домен:** 601270.ru  
**Зеркала (301 → основной):** территория-интерьерных-решений.рф, territory-interior.ru, psk-pobeda.ru

> Смена основного домена (был territory-interior.ru, стал 601270.ru):
> 1. В `.env` на сервере обновите `SITE_URL`, `NEXT_PUBLIC_SITE_URL`, `API_BASE_URL`, `CORS_ORIGIN` (см. `.env.production.example`).
> 2. `NEXT_PUBLIC_SITE_URL` вшивается в образ frontend при сборке — обновите переменную репозитория GitHub (Settings → Secrets and variables → Actions → Variables) и запустите workflow, затем на сервере `docker compose … pull && docker compose … up -d`.
> 3. Redirect URI в приложении Яндекс OAuth поменяйте на `https://601270.ru/auth/yandex/callback`.
> 4. SSL-сертификат уже покрывает 601270.ru — пересдача не нужна. Каталог certbot `/etc/letsencrypt/live/territory-interior.ru` — это имя lineage от первого выпуска, оно остаётся (скрипты `renew-ssl.sh` / `expand-ssl-domains.sh` учитывают это).

1. **NEXT_PUBLIC_API_URL** — относительный путь `/api/v1`.
2. **CORS_ORIGIN** — все домены (на случай запросов до редиректа):
   ```
   CORS_ORIGIN=https://601270.ru,https://territory-interior.ru,https://xn-----mlcbabasabfm9bcdf6aacfbc3aeg7f4dwdza7f.xn--p1ai,https://psk-pobeda.ru
   ```
3. **SSL:** все домены должны быть в сертификате Let's Encrypt. При первом запуске `setup-ssl.sh` включает основной домен и зеркала. Для добавления нового домена (например, psk-pobeda.ru) к уже существующему сертификату:
   ```bash
   chmod +x scripts/expand-ssl-domains.sh
   ./scripts/expand-ssl-domains.sh
   ```
4. **DNS:** A-записи всех доменов должны указывать на IP сервера.
5. Готовый шаблон: `cp .env.production.example .env`

### Квиз «Мебель на заказ» (отдельный домен)

**Домен лендинга:** mebel-na-zakaz-51.ru (не редиректится на основной сайт).

1. **DNS:** A-запись `mebel-na-zakaz-51.ru` → IP сервера.
2. **CORS_ORIGIN** — добавьте домен квиза:
   ```
   CORS_ORIGIN=https://601270.ru,...,https://mebel-na-zakaz-51.ru
   ```
3. **QUIZ_DOMAINS** и **NEXT_PUBLIC_QUIZ_DOMAINS** — `mebel-na-zakaz-51.ru` (см. `.env.example`).
4. **SSL:** включите домен в сертификат (`scripts/expand-ssl-domains.sh` или certbot `-d mebel-na-zakaz-51.ru`).
5. **nginx:** в `nginx/nginx-ssl.conf` есть `server_name mebel-na-zakaz-51.ru` → тот же frontend/backend.
6. **Админка:** раздел «Квизы → Мебель» (`/admin/quiz/mebel`) — тексты, шаги, уведомления, заявки.
7. **Реклама на кухни:** ссылка с `?type=kitchen` пропускает шаг выбора типа мебели.

Локальная проверка: `http://localhost:3000/quiz` или `http://localhost:3000/quiz?type=kitchen`.

### Квиз «Ремонт и отделка» (отдельный домен)

**Домен лендинга:** remont-kvartir-51.ru.

1. **DNS:** A-запись `remont-kvartir-51.ru` → IP сервера.
2. **CORS_ORIGIN** — добавьте `https://remont-kvartir-51.ru`.
3. **QUIZ_DOMAINS** и **NEXT_PUBLIC_QUIZ_DOMAINS** — через запятую с доменом мебели: `mebel-na-zakaz-51.ru,remont-kvartir-51.ru`.
4. **SSL:** certbot `-d remont-kvartir-51.ru` или `scripts/expand-ssl-domains.sh`.
5. **nginx:** `server_name remont-kvartir-51.ru` в `nginx/nginx-ssl.conf`.
6. **Seed:** `docker compose … exec backend node prisma/seed-quiz-remont.cjs`
7. **Админка:** «Квизы → Ремонт» (`/admin/quiz/remont`) — направления, шаги, заявки.
8. **Реклама по направлению:** `?type=repair|windows|doors|ceilings|blinds|furniture` пропускает первый шаг.

---

## SSL (HTTPS)

### Автоматическая настройка (рекомендуется)

На сервере в `~/platform-tir`:

```bash
chmod +x scripts/setup-ssl.sh
./scripts/setup-ssl.sh
```

Скрипт: останавливает nginx → получает сертификаты Let's Encrypt → копирует в `nginx/ssl/` → запускает nginx с SSL.

### Ручная настройка

1. Остановить nginx: `docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml stop nginx`
2. Получить сертификаты:
   ```bash
   sudo apt-get install -y certbot
   sudo certbot certonly --standalone -d 601270.ru -d territory-interior.ru -d xn-----mlcbabasabfm9bcdf6aacfbc3aeg7f4dwdza7f.xn--p1ai -d mebel-na-zakaz-51.ru -d remont-kvartir-51.ru -d psk-pobeda.ru -d www.psk-pobeda.ru --non-interactive --agree-tos --email admin@territory-interior.ru
   ```
3. Скопировать в проект (каталог lineage — имя первого домена при выпуске сертификата):
   ```bash
   mkdir -p nginx/ssl
   sudo cp /etc/letsencrypt/live/601270.ru/fullchain.pem nginx/ssl/
   sudo cp /etc/letsencrypt/live/601270.ru/privkey.pem nginx/ssl/
   sudo chown $(whoami) nginx/ssl/*.pem
   ```
4. Запустить с SSL:
   ```bash
   docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml -f docker-compose.ssl.yml up -d
   ```

### Обновление сертификатов

Let's Encrypt выдаёт сертификаты на 90 дней. Certbot работает в режиме **standalone** (занимает порт 80), поэтому перед обновлением нужно останавливать Docker nginx.

Добавьте в crontab (`crontab -e`):

```
0 3 * * * /home/ruslan/platform-tir/scripts/renew-ssl.sh >> /home/ruslan/platform-tir/logs/renew-ssl.log 2>&1
```

Проверка (на сервере, ~1 мин простоя сайта):

```bash
cd ~/platform-tir
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml -f docker-compose.ssl.yml stop nginx
sudo certbot renew --dry-run
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml -f docker-compose.ssl.yml up -d nginx
```

**Не используйте** `certbot --nginx` / `python3-certbot-nginx`: nginx работает в Docker, а не на хосте.

### Вариант: внешний reverse proxy (Traefik, Caddy, Cloudflare)

Разверните приложение без SSL. Проксируйте порт 80 на nginx. SSL настраивается во внешнем прокси.

---

## GitHub Actions: сборка образов

При каждом push в `main` workflow `.github/workflows/docker-publish.yml`:

1. Собирает backend, frontend, nginx
2. Публикует в `ghcr.io/<owner>/platform-tir-*:latest`
3. Первый запуск: вкладка **Actions** → выбрать workflow → **Run workflow**

После успешного выполнения образы доступны на сервере через `docker compose ... pull`.  
Если репозиторий приватный: GitHub → Packages → нужный образ → Package settings → Change visibility → Public.

---

## Архитектура production

```
                    ┌─────────────┐
                    │   nginx     │  :80 (опционально :443)
                    │  (reverse   │
                    │   proxy)    │
                    └──────┬──────┘
                           │
           ┌───────────────┼───────────────┐
           │               │               │
           ▼               ▼               ▼
    ┌─────────────┐ ┌─────────────┐ ┌─────────────┐
    │  frontend   │ │   backend   │ │  /uploads/  │
    │   :3000     │ │   :3001     │ │  → backend  │
    └─────────────┘ └──────┬──────┘ └─────────────┘
                           │
              ┌────────────┼────────────┐
              ▼            ▼            ▼
       ┌──────────┐ ┌──────────────┐ (Elasticsearch)
       │ postgres │ │elasticsearch │
       └──────────┘ └──────────────┘
```

- PostgreSQL, Elasticsearch, backend, frontend **не** доступны снаружи (порты не публикуются)
- Единственная точка входа — nginx (порт 80, опционально 443)

---

## Обновление приложения

Данные в БД, загрузки и volumes **сохраняются** — обновляются только образы и код.

```bash
cd ~/platform-tir
git pull
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml -f docker-compose.ssl.yml pull
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml -f docker-compose.ssl.yml up -d
```

*Без SSL уберите `-f docker-compose.ssl.yml` из команд.*

Миграции Prisma выполняются автоматически при старте backend (`prisma migrate deploy`).

---

## Обслуживание и доработка

### Файлы compose

| Режим | Файлы |
|-------|-------|
| С SSL | `-f docker-compose.infra.yml -f docker-compose.prod.yml -f docker-compose.ssl.yml` |
| Без SSL | `-f docker-compose.infra.yml -f docker-compose.prod.yml` |

### Алиас для удобства

Добавьте в `~/.bashrc` (на сервере):

```bash
alias dc='docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml -f docker-compose.ssl.yml'
```

После `source ~/.bashrc` можно вызывать `dc pull`, `dc up -d`, `dc logs backend` и т.д.

### Обновление приложения (порядок действий)

| Шаг | Действие | Сохранность данных |
|-----|----------|--------------------|
| 1 | `git pull` | — |
| 2 | `docker compose ... pull` | ✅ Volumes не трогаются |
| 3 | `docker compose ... up -d` | ✅ БД, uploads, индексы сохраняются |
| 4 | `docker image prune -f` | ✅ Удаляет только висячие образы `<none>`; запущенные контейнеры не трогает |

После каждого `pull` с тегом `latest` предыдущие слои остаются без тега и могут занимать много места в `/var/lib/docker`. Шаг 4 освобождает этот объём.

```bash
docker image prune -f
```

**Важно:** не используйте `down -v` — флаг `-v` удаляет volumes и данные.

### Переменные окружения (.env)

Переменные для production берутся из **корневого** `.env` (рядом с `docker-compose.yml`). Docker Compose автоматически загружает его при запуске. Запускайте команды из корня проекта:

```bash
cd ~/platform-tir   # или путь к проекту
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml up -d
```

Проверьте, что `.env` содержит `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`, `SITE_URL` и другие нужные переменные.

### Изменение .env (пароли, CORS, домены)

`restart` не подхватывает новые переменные. Нужно пересоздать контейнеры:

```bash
docker compose ... up -d
```

Compose пересоздаст контейнеры с обновлённым `.env`. После изменения суперадмина:

```bash
docker compose ... up -d backend
docker compose ... exec backend node prisma/create-super-admin.cjs
```

### Перезапуск приложения

| Ситуация | Команда |
|----------|---------|
| Временный сбой | `docker compose ... restart backend` (или frontend, nginx) |
| Новые переменные из .env | `docker compose ... up -d` |
| Обновление образа (после pull) | `docker compose ... up -d` |
| Полная перезагрузка стека | `docker compose ... down` затем `up -d` |

**Порядок старта:** postgres → elasticsearch → backend → frontend → nginx (Compose соблюдает `depends_on`).

### Внутренний мониторинг (Uptime Kuma)

Отдельный контейнер из [`docker-compose.monitoring.yml`](docker-compose.monitoring.yml): проверка доступности сайта и API, уведомления (email и др.). Он **не входит** в основной стек (`docker-compose.infra.yml` + `docker-compose.prod.yml`), поэтому типичный деплой приложения этот сервис **не трогает**.

#### Первый запуск (один раз)

Из корня репозитория на сервере:

```bash
cd ~/platform-tir
docker compose -f docker-compose.monitoring.yml up -d
```

Панель по умолчанию слушает только **localhost** (**127.0.0.1:3002**). Доступ с вашего компьютера без открытия порта в интернет:

```bash
ssh -L 3002:127.0.0.1:3002 user@IP_СЕРВЕРА
```

В браузере: `http://127.0.0.1:3002`. Настройка мониторов и SMTP — в интерфейсе Kuma (см. комментарии в начале `docker-compose.monitoring.yml`).

#### Повседневная работа и деплой

| Действие | Нужно ли что-то делать с Kuma |
|----------|-------------------------------|
| `git pull`, `dc pull`, `dc up -d` (обновление приложения) | **Нет** |
| `dc restart backend` / `frontend` / `nginx` | **Нет** |
| Перезагрузка VPS | Обычно **нет**: у сервиса задано `restart: unless-stopped` |

Повторно вызывать `docker compose -f docker-compose.monitoring.yml up -d` нужно только если вы меняли этот compose-файл, обновляете образ Kuma или поднимаете мониторинг после удаления контейнера.

#### Предупреждение `Found orphan containers ([uptime-kuma])`

При `dc up -d` Compose может сообщить, что контейнер `uptime-kuma` — «сирота» относительно **текущего** набора compose-файлов. Так и задумано: мониторинг описан в другом файле, на работу стека это **не влияет**. **Не добавляйте** к основному деплою флаг `--remove-orphans`, если не хотите удалить контейнер мониторинга.

#### Обновление образа и перезапуск только Kuma

```bash
docker compose -f docker-compose.monitoring.yml pull
docker compose -f docker-compose.monitoring.yml up -d
```

Если нужно перезапустить только контейнер без обновления образа:

```bash
docker restart uptime-kuma
```

Настройки и история проверок хранятся в Docker volume (в compose — `uptime-kuma-data`); при обычных перезапусках приложения они **сохраняются**.

### Ручное применение миграций

Обычно не требуется — backend при старте выполняет `prisma migrate deploy`. Если нужно:

```bash
docker compose ... exec backend npx prisma migrate deploy
```

### Наполнение раздела «Окна» (прод)

После деплоя с миграциями раздела «Окна» заполните его контентом (REHAU/VEKA/WHS, настройки страницы, пункт меню):

```bash
docker compose ... exec backend node prisma/seed-windows.cjs
```

Идемпотентно: создаёт только недостающее, правки из админки не затирает.
Принудительно обновить тексты брендов/систем из `prisma/data/windows-section.json`:

```bash
docker compose ... exec -e WINDOWS_SECTION_FORCE=1 backend node prisma/seed-windows.cjs
```

### Наполнение раздела «Мебель» (прод)

Миграция `20261210120000_rework_furniture_section` убирает из раздела цены и калькулятор и заменяет тексты уже существующих настроек, категорий и изделий (загруженные изображения и переключатели блоков сохраняются). Колонки с ценами удаляются безвозвратно — перед деплоем сделайте бэкап (`./scripts/backup.sh`). Если раздел на сервере уже был заполнен, после деплоя делать ничего не нужно.

Если раздел пуст (настройки страницы, категории и изделия ещё не создавались), миграция ничего не создаёт — заполните его сидом:

```bash
docker compose ... exec backend node prisma/seed-furniture.cjs
```

Сид создаёт настройки страницы (преимущества, материалы и фурнитура со сравнением, этапы, FAQ, SEO-тексты), 6 категорий с 21 изделием и пункт меню «Мебель на заказ» → `/furniture`.
Идемпотентен: повторный запуск ничего не меняет, правки из админки не затирает.

Вернуть тексты к версии из `prisma/data/furniture-section.json` (загруженные в админке изображения, переключатели блоков и видимость изделий сохраняются):

```bash
docker compose ... exec -e FURNITURE_FORCE=1 backend node prisma/seed-furniture.cjs
```

После сида заполните через админку («Мебель», `/admin/content/furniture`) то, чего нет в JSON: картинку баннера раздела, изображения изделий и карточек материалов. Страница `/furniture` и меню навигации кэшируются на 60 с — изменения появляются в течение минуты.

### Наполнение раздела «Жалюзи» (прод)

Миграция `20261215120000_rework_blinds_section` убирает из раздела цены и калькулятор и заменяет тексты уже существующих настроек и изделий (загруженные изображения и переключатели блоков сохраняются). Колонки с ценами (`blinds_products.priceFrom` и поля калькулятора в `blinds_page_block`) удаляются безвозвратно — перед деплоем сделайте бэкап (`./scripts/backup.sh`). Если раздел на сервере уже был заполнен, после деплоя делать ничего не нужно: миграция сама заполнит новые блоки (преимущества, ткани, материалы и механизмы со сравнением, пункты с иконками в шапке) и уберёт из текстов цены и обещания «недорого».

Если раздел пуст (настройки страницы, категории и изделия ещё не создавались), миграция ничего не создаёт — заполните его сидом:

```bash
docker compose ... exec backend node prisma/seed-blinds.cjs
```

Сид создаёт настройки страницы (преимущества, ткани, материалы и механизмы со сравнением, этапы, FAQ, SEO-тексты), 5 категорий с 18 изделиями и пункт меню «Жалюзи» → `/blinds`.
Идемпотентен: повторный запуск ничего не меняет, правки из админки не затирает.

Вернуть тексты к версии из `prisma/data/blinds-section.json` (загруженные в админке изображения и видео изделий, переключатели блоков и видимость изделий сохраняются):

```bash
docker compose ... exec -e BLINDS_FORCE=1 backend node prisma/seed-blinds.cjs
```

Эта команда подходит для любого исходного состояния раздела: пустой она заполнит с нуля, уже заполненный — приведёт к версии из JSON. Если после деплоя не хочется разбираться, какой из двух случаев у вас, достаточно выполнить её одну.

После сида заполните через админку («Жалюзи», `/admin/content/blinds`) то, чего нет в JSON: картинку баннера раздела, изображения изделий и карточек материалов. Абсолютные цены в раздел не возвращайте — стоимость показывайте только относительно («бюджетно», «средне», «дорого»). Страница `/blinds` кэшируется на 60 с — изменения появляются в течение минуты.

### Перенос картинок каталога ремонта в файлы (прод)

Картинки раздела «Ремонт квартир» (фон карточки категории, hero, фон этапа, фон CTA) раньше
хранились в базе как base64 — страница `/catalog/services` весила 5 МБ и открывалась секунду.
Теперь админка грузит их файлами в `uploads/service-catalog`, а то, что уже лежит в базе,
разово переносится скриптом. Скрипт меняет данные, поэтому перед ним — бэкап (`scripts/backup.sh`).

```bash
# 1. Посмотреть, что будет перенесено (ничего не меняет)
docker compose ... exec backend node prisma/migrate-service-catalog-images-to-uploads.cjs

# 2. Перенести
docker compose ... exec backend node prisma/migrate-service-catalog-images-to-uploads.cjs --apply
```

Сначала пишет все файлы, затем обновляет базу одной транзакцией; при ошибке база остаётся
прежней. Идемпотентен — повторный запуск пишет «Нечего переносить». Запускать нужно
в контейнере бэкенда: файлы должны попасть в volume `backend_uploads`.

### Страницы с кэшем на 1 минуту (ISR)

`/windows`, `/blinds`, `/furniture`, `/stretch-ceilings`, `/catalog/services` кэшируются на 60 с
(`export const revalidate = 60` в `page.tsx`). Остальные страницы сайта рендерятся на каждый запрос:
у многих title и description приходят из админки, и кэшировать их нельзя — при сбое бэкенда
закэшировалась бы «пустая» страница.

Две особенности:

- **Прогрев при старте.** Образ собирается без бэкенда, поэтому пререндер этих страниц в образе —
  с запасным содержимым и метаданными по умолчанию. Сервер сам запрашивает их через 5 с после старта
  (`frontend/src/instrumentation.ts`), так что первый посетитель или робот после деплоя получает
  страницу с настоящими метаданными. Добавили страницу с `revalidate` — внесите её в `ISR_PAGES`.
- **Меню навигации** кэшируется на 60 с (тег `navigation`). После правок в админке меню кэш
  сбрасывается автоматически (`POST /api/revalidate`). Если править меню напрямую в базе,
  изменения появятся в HTML в течение минуты.

### Резервное копирование

Две копии данных:

| Копия | Где | Хранение | Зачем |
|-------|-----|----------|-------|
| Локальная | `backups/` на сервере | 7 дней (`RETENTION_DAYS` в `.env`) | быстро откатить неудачную миграцию или изменение |
| Внешняя | S3 Selectel, зашифрованная | 7 дневных и 6 месячных (`BACKUP_S3_KEEP_DAYS`, `BACKUP_S3_KEEP_MONTHS`) | отказ диска, сервера или провайдера |

Что копируется:

| Данные | Файл | Примечание |
|--------|------|------------|
| PostgreSQL (том `postgres_data`) | `postgres_<дата>.sql` | в S3 — в сжатом виде (`.sql.gz`) |
| Загрузки (том `backend_uploads`: изображения, договоры, счета, документы оплат) | `uploads_<дата>.tar.gz` | |
| Конфигурация: `.env`, `docker-compose*.yml`, `nginx/` с SSL-сертификатами, `secrets/` | `config_<дата>.tar.gz` | права 600 — внутри пароли и секреты |
| Elasticsearch (том `elasticsearch_data`) | — | **не копируется**: это поисковый индекс товаров, он пересобирается из базы (`reindex-elasticsearch`) |

Код и образы уже вне сервера — в GitHub и GHCR.

#### Как работает ночной запуск

`scripts/backup.sh` по cron: дамп базы → архив загрузок → архив конфигурации → чистка старых локальных копий → `scripts/backup-offsite.sh` (выгрузка в S3).

- Дамп считается готовым, только если `pg_dump` дописал завершающую строку; оборванный дамп не остаётся на диске.
- Предупреждение `tar` «file changed as we read it» (файл изменился во время архивации) не считается ошибкой.
- Второй запуск не стартует, пока идёт предыдущий: при архиве 5–20 ГБ выгрузка занимает 10–30 минут.
- После выгрузки размеры файлов в S3 сверяются с локальными, а дамп базы скачивается обратно, расшифровывается и сверяется по sha256 — восстановление проверяется каждую ночь.
- О любом сбое приходит уведомление адресатам из админки (`scripts/notify.sh`). В уведомлении есть причина; не удалась только выгрузка в S3 — повторите её командой из уведомления, дамп заново делать не нужно.

#### Настройка внешней копии (один раз)

1. **В панели Selectel.**
   - Создайте бакет: класс хранения — **«Ледяное»**, пул — `ru-3` (Санкт-Петербург) или `ru-7` (Москва), только в них есть этот класс. Класс уже созданного бакета сменить нельзя. Включите **Virtual-Hosted адресацию** — так требует инструкция Selectel по rclone.
   - Создайте сервисного пользователя с доступом к S3 и выпустите для него S3-ключ (Access key и Secret key).
   - Проверьте **политику доступа** бакета (вкладка «Политика доступа»): если политика создана, запрещено всё, что в ней не разрешено явно. Скрипту нужны `s3:GetObject`, `s3:PutObject`, `s3:ListBucket`, `s3:DeleteObject` (удаление копий старше `BACKUP_S3_KEEP_DAYS`) и `s3:AbortMultipartUpload` (убрать части оборванной загрузки). Без права на удаление выгрузка работает, а первый запуск, которому уже есть что удалять, падает с `403 AccessDenied` — `backup-offsite.sh --check` проверяет это заранее настоящим удалением крошечного файла.
   - Включите уведомления о балансе и автопополнение: при нулевом балансе доступ к данным блокируется, а через 30 дней они удаляются безвосстановно.
2. **На сервере — rclone не ниже 1.69** (в репозитории Ubuntu версия старее и с Selectel не работает):
   ```bash
   sudo -v ; curl https://rclone.org/install.sh | sudo bash
   rclone version
   ```
3. **В `.env`** (блок «Резервные копии в S3 Selectel» в `.env.production.example`):
   ```
   BACKUP_S3_BUCKET=имя-бакета
   BACKUP_S3_ACCESS_KEY=...
   BACKUP_S3_SECRET_KEY=...
   BACKUP_S3_PASSWORD=...          # openssl rand -hex 24
   BACKUP_S3_REGION=ru-3
   ```
4. **Адресаты уведомлений о сбоях** задаются в админке — «Настройки → Каналы уведомлений о заявках», вкладка «Заказы и обратная связь», событие «Резервные копии»: email, Telegram и MAX, так же, как для остальных событий. Боты и почта — те же, что у сайта (`TELEGRAM_BOT_TOKEN`, `MAX_BOT_TOKEN`, `SMTP_*`). Событие появляется в админке после деплоя: миграция применяется при старте backend. Когда база недоступна, скрипт берёт последние сохранённые адресаты (`backups/.notify-channels.json`), а если их нет — `BACKUP_ALERT_TELEGRAM_CHAT_ID`, `BACKUP_ALERT_MAX_CHAT_ID` и `DISK_ALERT_EMAIL` из `.env`.
5. **Сохраните в менеджере паролей** ключ S3, `BACKUP_S3_PASSWORD` и копию `.env`. Без пароля расшифровать копии невозможно — именно тогда, когда сервер потерян. Пароль не меняйте: копии, созданные со старым паролем, станут нечитаемыми (скрипты при несовпадении пароля останавливаются и уведомляют).
6. **Проверьте и запустите вручную:**
   ```bash
   chmod +x scripts/backup-offsite.sh scripts/restore-from-s3.sh scripts/notify.sh
   ./scripts/backup-offsite.sh --check     # rclone, ключи, доступ к бакету, пароль шифрования и право удаления
   ./scripts/notify.sh "Проверка" "Уведомления о сбоях бэкапа работают"   # придёт адресатам из админки
   ./scripts/backup.sh                     # первый раз выгрузит весь архив загрузок
   ./scripts/restore-from-s3.sh --list
   ```

Первый запуск занимает 10–30 минут (весь архив загрузок уезжает в S3). Чтобы он не прервался при разрыве SSH, запустите его в фоне и следите за журналом: `nohup ./scripts/backup.sh > /tmp/backup-first.log 2>&1 &`, затем `tail -f /tmp/backup-first.log`.

Cron менять не нужно — `backup.sh` сам вызывает выгрузку в S3. Пока `BACKUP_S3_BUCKET` не задан, копии остаются только локальными.

#### Расписание

Добавить в crontab (`crontab -e`), например ежедневно в 2:00:

```
0 2 * * * /home/ruslan/platform-tir/scripts/backup.sh >> /home/ruslan/platform-tir/backups/backup.log 2>&1
```

*Перед добавлением в cron выполните `./scripts/backup.sh` вручную — создастся каталог `backups/`.*

Семь локальных копий при архиве 5–20 ГБ занимают 35–140 ГБ — проверьте запас диска или уменьшите `RETENTION_DAYS`. Внешние копии: 13 × архив, в «Ледяном» от 0,89 ₽ за ГБ в месяц; входящий трафик у Selectel бесплатный.

**Мониторинг диска и очистка:** см. [docs/VPS-OPTIMIZATION.md](docs/VPS-OPTIMIZATION.md) — скрипты `disk-monitor.sh` (оповещения на email при 80%+) и `cleanup-disk.sh` (еженедельная очистка Docker, логов).

**Ручной запуск** (перед крупными обновлениями):

```bash
./scripts/backup.sh
```

#### Копия базы из админки

Кнопка со стрелкой вниз в шапке админки (видна только суперадмину) открывает окно «Копия базы данных» с двумя вкладками: скачать копию на компьютер и восстановить базу из файла. Загрузки и конфигурация в эту копию не входят — они в ночных копиях.

**Скачать копию** — дамп всей базы в том же формате, что и ночные копии: `<база>_<дата>_<время>.sql`. Так копию можно забрать на локальный компьютер без SSH, например перед рискованным изменением.

- Куда сохранить: по умолчанию файл уходит в папку загрузок браузера. В Chrome и Edge можно выбрать папку — тогда копия пишется в неё сразу по мере создания, и недописанный файл не остаётся. Выбранная папка используется и для запасной копии перед восстановлением.
- Дамп делает `pg_dump` из образа backend (ставится при сборке образа; версия клиента должна совпадать с версией `postgres` в `docker-compose.infra.yml`). Для локальной разработки нужен клиент PostgreSQL в `PATH` либо путь к нему в `PG_DUMP_BIN`.
- Файл сохраняется только целым: оборванный дамп браузер не сохранит и покажет ошибку.
- Один дамп за раз: пока он качается, второй запрос получает «дождитесь окончания». Дамп читает все таблицы, поэтому не запускайте его во время деплоя; если таблица занята (идёт миграция), через 30 секунд придёт «база занята, повторите позже». Дамп дольше 20 минут останавливается.
- В файле все данные сайта (персональные данные, зарплаты) — храните его так же, как копию `.env`: не в общих папках и не в облаке без шифрования.
- Кто и когда скачивал — в журнале backend: `docker compose logs backend | grep AdminBackupService`.

**Восстановить из файла** — возвращает базу из дампа (`.sql`, `.sql.gz` или архив pg_dump `.dump`, до 4 ГБ) без SSH и скриптов:

1. Выберите файл. Он уходит на сервер частями по 20 МБ и там проверяется: это целый дамп PostgreSQL, а не случайный или оборванный файл. Пока файл загружается и проверяется, база не меняется.
2. Подтвердите замену: отметьте, что понимаете последствия, и введите слово «ВОССТАНОВИТЬ». По умолчанию перед заменой админка скачивает текущую копию базы — будет куда вернуться, если восстановление оказалось ошибкой.
3. Дамп загружается во временную базу и лишь затем подменяет рабочую: сайт работает как обычно и недоступен несколько секунд только в момент замены. Всё занимает обычно пару минут.

Что важно знать:

- Заменяется всё: заказы, договоры, пользователи. После восстановления в админку нужно войти заново — аккаунты и пароли теперь те, что были на момент копии.
- Если копия старее этой версии приложения, админка предупредит: перезапустите backend (`docker compose … restart backend`) — при старте он применит недостающие миграции. Если копия новее приложения — обновите приложение до той же версии.
- Файл восстанавливают утилиты PostgreSQL из образа backend (`psql`, `pg_restore`) от имени пользователя базы приложения. Для локальной разработки они должны быть в `PATH`, либо пути к ним — в `PG_PSQL_BIN` и `PG_RESTORE_BIN` (как `PG_DUMP_BIN` для `pg_dump`). Копии, где есть объекты других ролей (например, созданные от имени `postgres`), восстановятся, только если этот пользователь — суперпользователь; иначе админка объяснит, чего не хватает.
- Начатое восстановление нельзя отменить: оно доходит до конца, даже если закрыть вкладку, — итог будет виден в окне копии. Неудачное (файл не подошёл, база занята) оставляет рабочую базу нетронутой.
- Файл лежит на сервере до восстановления и удаляется сразу после него; недогруженный — через два часа. Кто и когда восстанавливал — в журнале: `docker compose logs backend | grep DatabaseRestoreService`.
- Файл — это SQL, который выполняется на сервере базы. Поэтому восстановление доступно только суперадмину, и файл должен быть из доверенного источника.
- Копию больше 4 ГБ восстанавливайте скриптом: `./scripts/restore-backup.sh`.

##### После аварии: данные потеряны или сервер переустановлен

Если осталась копия, скачанная из админки (или ночная копия, распакованная из S3):

1. Разверните проект заново (см. «Быстрый старт»). После запуска backend база будет пустой, но со всеми таблицами.
2. Создайте супер-администратора (`docker compose … exec backend node prisma/create-super-admin.cjs`) и войдите в админку.
3. Кнопка копии базы → «Восстановить из файла» → выберите файл копии → подтвердите. Запасную копию пустой базы можно не делать.
4. Обновите страницу и войдите под аккаунтом из копии. Если копия старее приложения — перезапустите backend, чтобы применились миграции.

Загрузки файлов (картинки каталога, документы) и конфигурация в эту копию не входят — их возвращают скриптами, как в разделе ниже.

Файл из админки восстанавливается и вручную — `./scripts/restore-backup.sh <файл>`; на своём компьютере — `psql` или pgAdmin. В дампах с сервера есть команда `\restrict`, поэтому нужен `psql` не старее 16.10 (у `postgres` в контейнере версия подходящая).

#### Восстановление

**Из локальной копии** (неудачная миграция, случайное удаление):

```bash
./scripts/restore-backup.sh backups/postgres_<дата>.sql backups/uploads_<дата>.tar.gz --clean
```

`--clean` пересоздаёт базу; без него данные загружаются в существующую.

**Из S3:**

```bash
./scripts/restore-from-s3.sh --list     # какие копии есть
./scripts/restore-from-s3.sh latest     # скачать и расшифровать последнюю в backups/restore/
```

Скрипт распечатает готовые команды: `restore-backup.sh` для базы и загрузок, `tar -xzf` для конфигурации. Скачанные файлы удаляются вручную, локальная чистка их не трогает.

**На новом сервере** (старый потерян):

1. Установите Docker и rclone, клонируйте репозиторий.
2. Создайте `.env` из `.env.production.example` и впишите в него переменные `BACKUP_S3_*` из менеджера паролей.
3. `./scripts/restore-from-s3.sh latest` — скачает копию в `backups/restore/`.
4. Распакуйте архив конфигурации и перенесите в каталог проекта `.env`, `nginx/ssl/`, `secrets/` — это вернёт пароли, `JWT_SECRET` и сертификаты.
5. Запустите стек (`docker compose … up -d`) и выполните команду `restore-backup.sh … --clean`, которую напечатал шаг 3.
6. Реиндексируйте Elasticsearch — команду напомнит `restore-backup.sh`.

Копия, которую ни разу не восстанавливали, может оказаться негодной. Раз в несколько месяцев восстанавливайте её на тестовом сервере.

### Цикл разработка → публикация

1. **Локально:** вносите изменения, тестируете
2. **Миграции:** `cd backend && npx prisma migrate dev --name описание`
3. **Push в main:** `git push`
4. **GitHub Actions:** собирает образы и пушит в GHCR
5. **На сервере:** `git pull` → `dc pull` → `dc up -d`
6. Миграции применяются при старте backend (в т.ч. индексы каталога — см. [docs/CATALOG.md](docs/CATALOG.md))

### Чего избегать

- `docker compose down -v` — удаляет volumes и данные БД
- `docker volume rm` для `postgres_data`, `backend_uploads`
- Сборка на сервере (`--build`) — долго; используйте образы из GHCR

---

## Volumes и данные

| Volume | Назначение |
|--------|------------|
| `postgres_data` | Данные PostgreSQL — копируется |
| `elasticsearch_data` | Индексы Elasticsearch — не копируются, пересобираются из базы |
| `backend_uploads` | Загруженные файлы (изображения, договоры, счета) — копируется |

Резервное копирование: `scripts/backup.sh` — локально и в S3 (см. раздел «Резервное копирование»).

---

## Проверка работоспособности

- Главная: `http://your-server/`
- API health: `http://your-server/api/v1/site-public/config`
- Swagger: `http://your-server/api/v1/docs` (в production можно отключить)
- Каталог товаров (архитектура, API, чеклист после деплоя): [docs/CATALOG.md](docs/CATALOG.md)

---

## Устранение неполадок

### Backend не стартует
- Проверьте `DATABASE_URL` и доступность PostgreSQL
- Проверьте логи: `docker compose logs backend`

### CORS-ошибки
- Убедитесь, что `CORS_ORIGIN` в `.env` совпадает с доменом, с которого открывается сайт
- Для нескольких доменов: `CORS_ORIGIN=https://example.com,https://www.example.com`

### Вход через Яндекс: 400 или «Временно недоступен»
- Добавьте `YANDEX_CLIENT_ID`, `YANDEX_CLIENT_SECRET`, `SITE_URL` в `.env` и перезапустите backend
- Redirect URI в приложении Яндекс OAuth должен **точно** совпадать с `{SITE_URL}/auth/yandex/callback`
- См. [«Настройка Yandex OAuth»](#настройка-yandex-oauth)

### 413 Request Entity Too Large (создание/редактирование товара)
Ошибка при отправке формы товара с несколькими или крупными изображениями (body запроса превышает лимит nginx).

**Решение:** В конфигах nginx уже задано `client_max_body_size 25m;` (в `nginx/nginx.conf` и `nginx/nginx-ssl.conf`). После обновления конфигов перезапустите nginx:

```bash
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml restart nginx
```

При использовании SSL: `docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml -f docker-compose.ssl.yml restart nginx`

### 502 Bad Gateway
- Backend ещё не готов — проверьте `docker compose ps` и healthcheck
- Увеличьте `start_period` в healthcheck при медленном сервере

### Backend unhealthy, контейнер backend не запускается
Backend выполняет `prisma migrate deploy` при старте. Если миграция в БД помечена как failed (P3009), deploy прерывается и контейнер падает.

**Решение 1 — пометить failed-миграцию как применённую (если схема уже есть):**
```bash
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml run --rm backend npx prisma migrate resolve --applied 20240101_000000_init
```
Затем перезапустите:
```bash
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml up -d
```

**Решение 2 — миграция упала из‑за «No space left on device»:**
1. Освободите место на диске: `df -h`, `docker system prune`, `docker image prune -a`
2. Проверьте, создана ли таблица:  
   `docker compose ... exec postgres psql -U platform_user -d platform_tir -c "\dt admin_resource_role*"`
3. Если таблица есть:  
   `npx prisma migrate resolve --applied 20250319_000000_add_admin_resource_role_permissions`
4. Если таблицы нет:  
   `npx prisma migrate resolve --rolled-back 20250319_000000_add_admin_resource_role_permissions`  
   затем `dc up -d` — миграция применится повторно.

**Решение 3 — принудительно синхронизировать схему (миграции не используются):**
```bash
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml run --rm backend npx prisma db push
```
После этого снова `dc up -d`. При следующем деплое миграции могут конфликтовать; предпочтительно использовать Решение 1.

**Просмотр логов backend:**
```bash
docker compose -f docker-compose.infra.yml -f docker-compose.prod.yml logs backend
```

### Ошибка `products.createdById does not exist`
Схема БД не совпадает с Prisma. Нужно применить миграции:

```bash
docker compose ... exec backend npx prisma migrate deploy
```

Если миграции уже применены, проверьте, что последний деплой содержит папку `backend/prisma/migrations/` с нужными миграциями (в т.ч. `20250317_000000_add_product_created_by_updated_by`, `20250319_000000_add_admin_resource_role_permissions`).

### ERR_HTTP2_PROTOCOL_ERROR, Failed to load chunk
Ошибка возникает при загрузке статики Next.js (`/_next/static/chunks/*.js`, `*.css`) через nginx с HTTP/2.

**Причина:** Несовместимость HTTP/2 в nginx с проксированием к Node.js при множественных параллельных запросах chunks.

**Решение:** В `nginx/nginx-ssl.conf` уже отключён HTTP/2 (`listen 443 ssl` вместо `listen 443 ssl http2`). Если проблема осталась:
1. Убедитесь, что на сервере развёрнута актуальная версия конфига (с отключённым HTTP/2)
2. Перезапустите nginx: `docker compose ... restart nginx`
3. Очистите кэш браузера и попробуйте в режиме инкогнито

**При использовании Cloudflare:** проверьте SSL/TLS режим (Full или Full Strict), отключите HTTP/2 на время диагностики в настройках Cloudflare.
