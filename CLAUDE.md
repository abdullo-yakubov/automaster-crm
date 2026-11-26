# CLAUDE.md — AutoMaster CRM

Память проекта для Claude Code. Читай это вместо повторного изучения всего репозитория.

## Что это
CRM автосервиса (Душанбе, TJS, UTC+5). Источник требований:
- `AutoMaster_CRM_v3_GOLD.html` — исходный макет (одностраничный, данные в localStorage, многое на `Math.random`). **Не редактировать.**
- `docs/TZ_backend.md`, `docs/TZ_frontend.md` — ТЗ, выведенное из макета (ID требований `BE-*`, `FE-*`).
- `docs/TZ_compliance.md` — матрица соответствия кода ТЗ. **Обновляй её при закрытии требований.**
- `ТЗ_AutoMaster_CRM.md` — исходное ТЗ v1 (историческое).

## Структура
```
backend/  .NET 10, Clean Architecture
  AutoMaster.Domain          Entities/, Enums/Enums.cs
  AutoMaster.Application     DTOs/, Interfaces/, Validators/ (FluentValidation, авто-валидация)
  AutoMaster.Infrastructure  Data/AppDbContext.cs, Data/DbSeeder.cs, Data/Migrations/, Services/
  AutoMaster.API             Controllers/, Middleware/, Filters/, Program.cs
  AutoMaster.Admin           Blazor WASM админка (отдельно, почти не трогали)
  AutoMaster.Tests           xUnit интеграционные тесты (WebApplicationFactory + PostgreSQL)
frontend/ React 19 + TS + Vite 8
  src/components/Layout/navigation.ts  ЕДИНЫЙ конфиг меню/ролей/роутов — новая страница добавляется сюда + в PAGES в App.tsx
  src/lib/useAsync.ts   хук загрузки (data/loading/error/reload), money/dateRu
  src/lib/charts.ts     регистрация Chart.js + палитра (импортировать в страницах с графиками)
  src/components/UI/States.tsx  PageHeader, Empty, ErrorBox, Loading, AiPanel, Tabs, RiskBadge
  src/services/*.service.ts      API-клиенты; features.service.ts содержит apiError()
  src/styles/theme.css  CSS макета (не править вручную), src/styles.css — совместимость/утилиты
```

## Команды
```bash
# backend
cd backend && dotnet build AutoMaster.slnx
cd backend/AutoMaster.API && dotnet run                      # :5050, Swagger /swagger (Development)
cd backend && dotnet ef migrations add <Name> --project AutoMaster.Infrastructure --startup-project AutoMaster.API --output-dir Data/Migrations
cd backend && dotnet test                                     # нужен локальный PostgreSQL (см. ниже)
# frontend
cd frontend && npm run dev      # :5173, API из VITE_API_URL (по умолчанию http://localhost:5050/api)
cd frontend && npx tsc -b && npx vite build && npx eslint src
# всё в Docker
docker compose up --build       # postgres + api + web (nginx) — см. docker-compose.yml
```

## Секреты и окружение
- Строка подключения: `backend/AutoMaster.API/appsettings.Development.json` (в .gitignore). Шаблон: `*.example.json`.
- `appsettings.json` содержит только заглушки `CHANGE_ME`; API не стартует без реальной строки и (в prod) без `Jwt__Key`.
- Для ручных тестов используй отдельную БД `automaster_test`: `ConnectionStrings__DefaultConnection="...Database=automaster_test;..."`. Рабочую `automaster` не трогать.
- Демо-учётки (сидер, только пустая БД, Development): admin@/manager@/mechanic@/accountant@/client@automaster.tj, пароли `Admin123!`, `Manager123!`, `Mechanic123!`, `Account123!`, `Client123!`.

## Известные ловушки (уже наступали)
- **EF Core 9 + C# 14:** `array.Contains(x)` в LINQ-запросе → `ReadOnlySpan` и падение. Используй `List<T>` для коллекций в запросах.
- **Npgsql:** `DateTime` в запросах должен быть `Kind=Utc` (`new DateTime(..., DateTimeKind.Utc)`, `DateTime.SpecifyKind`). Локальное время — через `TimeZoneHelper` (UTC+5) в `AnalyticsService.cs`.
- **EF GroupBy:** не проецируй в record-конструктор с последующим OrderBy — проецируй в анонимный тип, маппинг в памяти.
- **[Authorize(Roles)] класса и метода объединяются через И.** На классе — самый широкий набор ролей, ограничения — на методах.
- `ExceptionMiddleware` показывает текст только исключений, брошенных из кода `AutoMaster.*`; ошибки EF/фреймворка → 500 без деталей.
- Бизнес-ошибки: `InvalidOperationException` → 400, `KeyNotFoundException` → 404, `UnauthorizedAccessException` → 401.
- После изменения модели — новая миграция; `dotnet run --no-build` на старых бинарниках даёт `PendingModelChangesWarning`.
- Rate limit на `/auth/*` — 10/мин на IP: в тестах не логинься чаще.
- Windows: Python нет (заглушка Store) — для скриптов используй node. curl в Git Bash портит кириллицу в `-d` → передавай тело через stdin (`--data-binary @-`).
- Push в GitHub делает пользователь сам (remote: github.com/abdullo-yakubov/automaster-crm).
- Папка проекта на кириллице: docker compose не выводит имя проекта → в compose задано `name: automaster`.
- В образе `aspnet:10.0` нет curl/wget — healthcheck API только через nginx (`/health`).
- Браузерная E2E-проверка делалась puppeteer-core из временной папки (не в репозитории): логин под 5 ролями, обход всех страниц, сбор ошибок консоли/API. Перед ней запускай API на отдельной БД с `RateLimiting__AuthPermitLimit=100`.
- Docker Desktop у пользователя обычно не запущен: `docker compose config` работает без демона, сборку образов проверяет CI.

## Конвенции
- Ответы и UI на русском; код/идентификаторы — английский. Коммиты на русском, с `Co-Authored-By`.
- Деньги — `decimal(14,2)`, валюта TJS. Время в БД — UTC.
- Новые страницы frontend: `useAsync` + компоненты из `States.tsx`, классы из `theme.css` (card, stat-card, metric-row, badge-*, btn-*).
- Права проверяются на сервере; фильтр меню на frontend — только UX.
- Аудит: мутирующие запросы (POST/PUT/PATCH/DELETE) пишутся в `AuditLogs` автоматически фильтром `AuditActionFilter`.
