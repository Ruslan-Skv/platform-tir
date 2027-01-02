# Platform TIR (Территория интерьерных решений)

Многофункциональная платформа для интерьерных решений на Next.js 16 + NestJS.

## Структура проекта
- `/frontend` — Next.js 16 приложение (App Router)
- `/backend` — NestJS API (PostgreSQL, Elasticsearch, Prisma)
- `/nginx` — конфигурация reverse proxy для production
- `/scripts` — скрипты деплоя (SSL, бэкап)
- `/deploy` — флот экземпляров: общий edge-nginx и сценарии создания/обновления компании (см. [deploy/README.md](deploy/README.md))
- `/docs` — документация

## Документация

| Документ | Содержание |
|----------|------------|
| [DEPLOYMENT.md](DEPLOYMENT.md) | Production-деплой первого экземпляра |
| [deploy/README.md](deploy/README.md) | Несколько компаний на одном сервере: экземпляр на компанию, бренд и модули — из профиля компании |
| [DOCKER.md](DOCKER.md) | Локальная разработка в Docker |
| [docs/CATALOG.md](docs/CATALOG.md) | **Каталог товаров** — API, SSR, фильтры, SEO, кэш |
| [docs/TESTING.md](docs/TESTING.md) | Тестирование |
| [docs/PWA.md](docs/PWA.md) | PWA |
| [docs/CRM-WORKFLOWS.md](docs/CRM-WORKFLOWS.md) | Договоры и CRM на расстоянии: ЭП-подписание, фотоотчёт к акту, платёжные ссылки (ЮKassa), заявка → замер, импорт из Excel, паритет формул |

## Быстрый старт

**Локальная разработка:** `DOCKER.md`  
**Деплой на сервер:** `DEPLOYMENT.md`  
**Новая компания на этом же сервере (отдельный экземпляр):** `deploy/README.md`

## Подсчёт строк кода

Счётчик — `cloc` (devDependency в `backend` и `frontend`; нужен `perl` — в Windows он входит в Git for Windows). Считаются только отслеживаемые git файлы исходных языков (TypeScript, JavaScript, CSS, SQL, Prisma, shell, Dockerfile, YAML) — без сгенерированных отчётов и сторонних копий. Всё настроено в [`scripts/count-loc.mjs`](scripts/count-loc.mjs).

```bash
npm run loc --prefix backend              # только backend
npm run loc --prefix frontend             # только frontend
npm run loc:monorepo --prefix backend     # весь репозиторий
node scripts/count-loc.mjs --by-file      # остальные опции cloc передаются как есть (--json, --total, --everything)
```

В CI это же число (`--total`) передаётся в образ backend (`PROJECT_LOC`), и дашборд админки показывает его суперадмину справа от заголовка. Локально бэкенд считает рабочее дерево сам (`GET admin/project-stats`).

## Установка на смартфон (PWA)

Сайт доступен как **PWA**: пользователь может добавить его на главный экран из браузера (Chrome/Edge — «Установить», Safari — «На экран „Домой“»). Манифест и мета-теги уже настроены. Иконки 192×192 и 512×512 (PNG) для лучшей поддержки — в `frontend/public/icons/` (см. README там). Подробнее: **`docs/PWA.md`**.

## Этапы разработки
1. Базовый корпоративный сайт (SSG)
2. Личные кабинеты и E-commerce
3. Квизы-конструкторы (окна, потолки, жалюзи)
4. 3D-конструктор мебели
5. Маркетплейс
6. Мобильные приложения
