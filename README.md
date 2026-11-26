# AutoMaster CRM

CRM для автосервиса (Душанбе): заказы, Kanban, клиенты, склад, финансы, аналитика, AI-диагностика, Digital Twin боксов, маркетинг, QR, кабинет клиента, BI-конструктор.

Дизайн перенесён из макета `AutoMaster_CRM_v3_GOLD.html`.

## Документы

| Файл | Что внутри |
| --- | --- |
| [docs/TZ_backend.md](docs/TZ_backend.md) | ТЗ на backend, выведенное из макета v3 (ID `BE-*`) |
| [docs/TZ_frontend.md](docs/TZ_frontend.md) | ТЗ на frontend (ID `FE-*`) |
| [docs/TZ_compliance.md](docs/TZ_compliance.md) | Матрица соответствия кода ТЗ: что выполнено, чем подтверждено |
| [docs/IMPROVEMENTS.md](docs/IMPROVEMENTS.md) | Реализованные улучшения и план дальнейших |
| [CLAUDE.md](CLAUDE.md) | Краткая карта проекта, команды и известные ловушки |

## Архитектура

```
backend/                      ASP.NET Core (.NET 10), Clean Architecture
  AutoMaster.Domain           сущности и enum'ы
  AutoMaster.Application      DTO, интерфейсы сервисов, FluentValidation
  AutoMaster.Infrastructure   EF Core + PostgreSQL, реализации сервисов, миграции, сидер
  AutoMaster.API              контроллеры, JWT, middleware, аудит, rate limiting
  AutoMaster.Tests            интеграционные тесты требований ТЗ (xUnit)
  AutoMaster.Admin            Blazor WebAssembly — админ-панель
frontend/                     React 19 + TypeScript + Vite, Zustand, Chart.js, i18n (RU/TJ)
docker-compose.yml            PostgreSQL + API + nginx
```

## Запуск в Docker (production-подобно)

```bash
cp .env.example .env     # заполнить POSTGRES_PASSWORD и JWT_KEY (openssl rand -base64 48)
docker compose up -d --build
# http://localhost:8080   (SEED_DEMO_DATA=true в .env — демо-данные в пустой БД)
```

nginx раздаёт SPA и проксирует `/api` на тот же origin. TLS завершайте на внешнем прокси или добавьте сертификат в `frontend/nginx.conf`.

## Тесты

```bash
cd backend && dotnet test   # 45 тестов; БД automaster_autotests создаётся заново (строка — из appsettings.Development.json или AUTOMASTER_TEST_DB)
cd frontend && npx eslint src && npx tsc -b && npx vite build
```

## Запуск (разработка)

Требуется: .NET SDK 10, Node.js 22+, PostgreSQL 14+.

1. Строка подключения — в `backend/AutoMaster.API/appsettings.Development.json` (файл в `.gitignore`).
   Шаблон: `appsettings.Development.example.json`.
2. API (миграции применяются автоматически, в Development засеваются демо-данные):
   ```bash
   cd backend/AutoMaster.API
   dotnet run            # http://localhost:5050, Swagger: /swagger
   ```
3. Frontend:
   ```bash
   cd frontend
   npm install
   npm run dev           # http://localhost:5173
   ```

### Демо-учётные записи (только Development-сидер)

| Роль | Email | Пароль |
|------|-------|--------|
| Admin | admin@automaster.tj | Admin123! |
| Manager | manager@automaster.tj | Manager123! |
| Mechanic | mechanic@automaster.tj | Mechanic123! |
| Accountant | accountant@automaster.tj | Account123! |
| Client | client@automaster.tj | Client123! |

> Демо-данные (в т.ч. история заказов за 6 месяцев для прогноза и тепловой карты) создаются только в **пустой** БД.

## Модули и роли

| Модуль | URL | Роли |
|--------|-----|------|
| Дашборд | /dashboard | Admin, Manager, Accountant |
| Заказы, расписание, клиенты, авто, лояльность, склад | … | Admin, Manager |
| Kanban | /kanban | Admin, Manager, Mechanic |
| Финансы, отчёты | /finance, /reports | Admin, Accountant |
| Аналитика (KPI, тепловая карта, прогноз) | /analytics | Admin, Manager, Accountant |
| AI-механик (диагностика, прогноз ТО) | /ai | Admin, Manager, Mechanic |
| Digital Twin (боксы, очередь) | /digital-twin | просмотр: + Mechanic; управление: Admin, Manager |
| Голосовой ассистент | /voice | все сотрудники |
| Маркетинг (кампании, промокоды) | /marketing | Admin, Manager |
| QR (запись, оплата, гарантия, промо, проверка) | /qr | Admin, Manager |
| Кабинет клиента | /client-portal | Client (свои данные); Admin/Manager — предпросмотр |
| BI-конструктор | /bi | Admin, Manager, Accountant |
| Филиалы, настройки | /branches, /settings | Admin |

Права проверяются **на сервере** (`[Authorize(Roles=…)]`); фильтрация меню во frontend — только для удобства.

## Безопасность

- JWT access-токен (15 мин) хранится только в памяти; refresh-токен — в HttpOnly cookie, с ротацией.
- В БД хранится только SHA-256 от refresh-токена.
- Пароли — BCrypt (cost 12); блокировка на 15 мин после 5 неудачных входов; защита от перебора email по времени ответа.
- Все эндпоинты требуют аутентификацию по умолчанию (FallbackPolicy).
- Rate limiting: вход/refresh — 10/мин, публичная проверка QR — 30/мин, общий — 300/мин.
- Security-заголовки (CSP, X-Frame-Options, nosniff, no-store), HSTS в production.
- Внутренние ошибки (SQL, LINQ, стек) не отдаются клиенту — только `traceId`.
- QR оплаты/гарантии/промо подписаны HMAC-SHA256: подделать сумму или гарантию нельзя.
- Приложение не стартует без строки подключения и с шаблонным `Jwt:Key` в production.

## Production: переменные окружения

| Переменная | Назначение |
|-----------|-----------|
| `ConnectionStrings__DefaultConnection` | строка подключения к PostgreSQL |
| `Jwt__Key` | секрет подписи JWT, ≥ 32 байт, случайный |
| `Qr__SigningKey` | (необяз.) отдельный ключ подписи QR; иначе выводится из `Jwt__Key` |
| `Cors__Origins__0` | адрес frontend, например `https://crm.automaster.tj` |
| `VITE_API_URL` | (сборка frontend) адрес API, например `https://api.automaster.tj/api` |

## Что не подключено

- Отправка рассылок: кампании сохраняются со статусом «В очереди» — нужен шлюз Telegram Bot API / SMS.
- Голосовой ввод использует Web Speech API браузера (Chrome/Edge); в остальных браузерах — ввод команды текстом.
- AI-механик — экспертная система на правилах (локально, без внешних LLM).
- IoT-датчики — симуляция (реальное оборудование не подключено), помечено в интерфейсе.
