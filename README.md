# MycoMine KZ

**Kazakhstan BioGeo Environmental Intelligence Platform** — исследовательский MVP для предварительной оценки техногенных отвалов и хвостохранилищ: каталог объектов, сценарное моделирование с материальным балансом, экологический скрининг, карта, аналитика и отчёты.

> Расчётные оценки, а не лабораторные результаты. Все демонстрационные объекты, координаты и значения **синтетические (DEMO / SYNTHETIC DATA)**. Платформа не является официальным государственным реестром.

## Быстрый запуск (Docker)

```bash
python3 scripts/init-env.py        # создаст .env со случайными секретами
docker compose up -d --build
```

| Что | Адрес |
|---|---|
| Приложение | http://localhost:3100 |
| Swagger / OpenAPI | http://localhost:8100/api/docs |
| Администратор | `ADMIN_EMAIL` и `ADMIN_PASSWORD` из вашего `.env` |

При старте backend применяет миграции, создаёт администратора (если его нет) и загружает демо-данные (`SEED_DEMO_DATA`). Порты меняются через `FRONTEND_PORT` / `BACKEND_PORT` (при смене порта frontend обновите `CORS_ORIGINS`).

Остановка: `docker compose down` (данные сохраняются в томе `pgdata`; `down -v` удаляет их).

## Администрирование

```bash
docker compose exec backend python -m app.cli bootstrap-admin          # интерактивно или из ADMIN_*
docker compose exec backend python -m app.cli seed-demo                # идемпотентно
docker compose exec backend python -m app.cli reset-code user@example.com
```

Новые пользователи получают роль **VIEWER**; роль аналитика назначает администратор (раздел «Администрирование»).

| Роль | Права |
|---|---|
| ADMIN | всё: пользователи, любые объекты, научные параметры, верификация, аудит, все исследования |
| ANALYST | создаёт объекты и анализы, импортирует CSV, запускает симуляции, формирует отчёты; изменяет только своё |
| VIEWER | только опубликованные объекты, исследования, отчёты и аналитика по ним |

## Локальная разработка без Docker

Нужны Python 3.12+, Node 22+ и PostgreSQL.

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
export DATABASE_URL=postgresql+psycopg://USER:PASS@127.0.0.1:5432/mycomine
export SECRET_KEY=$(openssl rand -hex 32)
.venv/bin/alembic upgrade head
.venv/bin/python -m app.cli bootstrap-admin
.venv/bin/python -m app.cli seed-demo
.venv/bin/uvicorn app.main:app --port 8100 --reload

cd ../frontend            # в другом терминале
npm ci && npm run dev     # http://localhost:3100, прокси на http://127.0.0.1:8100
```

## Тесты

```bash
docker compose --profile test run --rm --build backend-test   # backend + научное ядро на PostgreSQL
docker compose --profile test down
cd frontend && npm test && npm run typecheck                  # формы и страницы
```

Без `TEST_DATABASE_URL` тесты backend используют временную SQLite.

## Архитектура

```
браузер ─► Next.js (App Router) ──/api/*──► FastAPI ─► services ─► repositories ─► PostgreSQL
                                                          └────► scientific_engine (чистый Python)
```

```
backend/app/{api,core,models,schemas,services,repositories,scientific_engine,seed}
backend/{migrations,tests}
frontend/src/{app,components,lib,test}
data/demo/            синтетический набор и пример CSV для импорта
docs/SCIENTIFIC_METHODOLOGY.md
```

Научные расчёты не зависят от веб-фреймворка и БД; роутеры их не содержат.

## Безопасность

- Пароли — только Argon2id (`argon2-cffi`).
- Access JWT (15 мин) хранится в памяти браузера; refresh — случайный токен в HttpOnly, SameSite=Strict cookie, в БД только его SHA-256.
- Ротация refresh-токенов, отзыв всей цепочки при повторном использовании, отзыв при logout, смене пароля и блокировке.
- Ограничение попыток входа (по email и по IP), проверка Origin, список CORS, единый формат ошибок, ORM-запросы, защита CSV от формульных инъекций, журнал аудита.
- Секреты только в переменных окружения; захардкоженных паролей нет.

**Перед публикацией в сеть:** HTTPS и обратный прокси, `ENVIRONMENT=production`, свой `CORS_ORIGINS`, `SEED_DEMO_DATA=false`; `TRUST_PROXY=true` только если прокси перезаписывает `X-Forwarded-For`; рассмотрите `REGISTRATION_ENABLED=false`.

## Известные ограничения

- Модель не валидирована на реальных объектах; без калибровки результаты — только иллюстративные диапазоны.
- Сценарные наборы k, диапазоны доступной фазы и пороги скрининга — соглашения платформы, а не литературные константы.
- Референс риска — глобальный геохимический фон; нормативы РК не предзаполнены.
- Восстановление пароля — по коду от администратора (почта не подключена).
- Через встроенный прокси frontend все клиенты имеют один IP для backend, поэтому лимит по IP общий; регистрация отдельно не ограничивается. Нет 2FA и подтверждения email.
- Интерфейс только на русском; словарь `frontend/src/lib/i18n` покрывает навигацию и общие строки, остальные тексты (в том числе тексты научного ядра) ещё нужно вынести для kk/en.
- Тайлы OpenStreetMap требуют интернета (контур страны рисуется локально); для нагрузки нужен собственный тайл-сервер.
- Аналитика считается в приложении и рассчитана на объёмы MVP (сотни объектов).

## Источники графических материалов

- Фото на главной: James St. John, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Yankee_Doodle_Tailings_Pond_(Butte,_Montana,_USA)_16.jpg), CC BY 2.0 (Монтана, США).
- Контур Казахстана: Natural Earth (public domain) через `world-atlas`.
- Шрифты PDF: DejaVu (`backend/app/assets/fonts/DejaVu-LICENSE.txt`).
