# Веб-киоск, этап 1: план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** рамка ставится с сайта, хранит фото у себя и работает без сети.

**Architecture:** `/` – настоящая рамка: фото и их список в бакете, настройки в localStorage, приложение в кеше service worker. Прежний прототип с имитациями целиком переезжает на `/debug/*` со своим хранилищем. Экраны общие; чем рамка отличается от прототипа, говорит `store.kiosk`.

**Tech Stack:** без новых библиотек; service worker и список его файлов – свои.

**Spec:** `docs/superpowers/specs/2026-12-27-web-kiosk-design.md`

## Global Constraints

- Рамка не обращается к чужим хостам. Все тексты в `src/text/ru.ts`.
- На настоящей рамке нет ни имитаций, ни кнопок того, чего пока нет: облако, код кабинета, отправка по QR, микрофон, «умные подборки».
- Данные прототипа и рамки не пересекаются: сброс в отладке не трогает фото рамки.
- Сайт может лежать в подпапке: адреса строятся от `import.meta.env.BASE_URL`.

## Review Focus

- Питание пропало посреди копирования: уже скопированное на месте, повтор докопирует остальное.
- Обновление скачалось наполовину: работает старая версия.
- Обновление во время копирования, видео или пока человек листает: ничего не перезагружается.
- «Поделиться» несколькими фото, когда рамка закрыта: фото не теряются, повторно не добавляются.
- Браузер без Storage Buckets, Wake Lock или service worker: рамка всё равно показывает фото.

### Task 1: Хранилище

**Files:** `src/store/blobs.ts` (заменить внутренности), создать `src/store/kiosk.ts`, изменить `src/store/store.ts`, `src/services/importer.ts`, `src/domain/reducer.ts`; тесты рядом.

**Interfaces – Produces:**
- `useBucket(name: string): void` – какой бакет использовать; `putBlob/getBlob/clearBlobs` прежние; `putBlob` бросает `QuotaExceededError`, если останется меньше 50 МБ.
- `space(): Promise<{ usage: number; quota: number; persisted: boolean } | null>`, `keepForever(): Promise<void>`
- `Store.kiosk: boolean`, `Store.saved(): Promise<void>` (отклоняется, если запись не удалась)
- `createStore(name, kiosk?: { initial: AppState; save(prev, next): Promise<void> })`, `openKiosk(): Promise<Store>`
- `importFiles(..., { save?: (m: Media[]) => Promise<number> })` – пишет пачками по 20; `saveMedia(store, media): Promise<number>`
- `initialState(now, cloud = [])`

- [ ] Тесты, увидеть падение: рамка после повторного открытия помнит фото, альбомы, людей и настройки; настройки лежат в localStorage, а фото – нет; испорченные настройки не теряют фото; две рамки-бакета не видят файлов друг друга; импорт на 45 файлов, оборванный после 40-го, оставляет 40.
- [ ] Реализация, все тесты зелёные, commit.

### Task 2: Рамка без имитаций

**Files:** `src/main.tsx`, создать `src/debug/main.tsx`; изменить `AddPhotos`, `Ask`, `Settings`, `Library`, `BindCode`, `Workbench`, `DebugPanel`, `ru.ts`, `src/test/render.tsx` (`renderApp(ui, { kiosk: true })`), `e2e/scenarios.spec.ts` (адреса `/debug`).

- [ ] Тесты, увидеть падение: способы «Флешка», «Выбрать файлы», «Поделиться» и никаких других; нет микрофона и «Уточняю…»; в настройках нет кабинета и умных подборок, есть место и «хранилище постоянное / может быть очищено».
- [ ] Реализация, commit.

### Task 3: Установка, офлайн, обновления, «Поделиться», экран

**Files:** создать `src/sw.js`, `src/kiosk/updates.ts`, `src/kiosk/wakeLock.ts`, `src/kiosk/inbox.ts`, `public/manifest.webmanifest`, `public/icon-*.png`; изменить `vite.config.ts`, `index.html`, `FrameApp`; `e2e/kiosk.spec.ts` со своим сервером на каждый тест.

**Interfaces – Produces:** `useUpdates(quiet: boolean)`, `useWakeLock()`, `takeInbox(): Promise<{ files: Picked[]; done(): Promise<void> } | null>`.

- [ ] e2e, увидеть падение: (1) загрузили фото, остановили сервер, открыли заново – показ идёт; (2) новая версия ставится через минуту покоя, но не пока открыт экран добавления; (3) версия с пропавшим файлом не ставится; (4) `POST /share` с двумя фото – оба на рамке, перезагрузка не дублирует; (5) нет запросов к чужим хостам.
- [ ] Реализация, commit.

### Task 4: Как поставить

- [ ] README: установка на планшет, киоск, что работает; `.github/workflows/pages.yml` только с ручным запуском. Снимки экрана. Полный прогон, commit.
