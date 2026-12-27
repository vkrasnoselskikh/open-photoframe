# Photo Frame UX Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Браузерный прототип двух интерфейсов – фоторамки и кабинета – для отладки UX без сервера.

**Architecture:** Одно состояние `AppState` из трёх частей: `frame` (всё, что хранит рамка), `portal` (аккаунт, привязки, ждущие изменения), `world` (имитируемая среда: сеть, время, LLM-сервис, содержимое облака). Чистый редьюсер меняет его, store сохраняет в localStorage и рассылает вкладкам через BroadcastChannel; файлы лежат в IndexedDB. Внешнее спрятано за интерфейсами в `src/services`.

**Tech Stack:** Vite, React, TypeScript (strict), react-router-dom, idb, exifr, Vitest + Testing Library + fake-indexeddb, Playwright (уже установлен, свою версию не ставить).

**Spec:** `docs/superpowers/specs/2026-12-27-photoframe-ux-prototype-design.md`

## Global Constraints

- Прототип не делает сетевых запросов: ни шрифтов, ни картинок, ни API. Свои фото не покидают браузер.
- Весь текст интерфейса – в `src/text/ru.ts`; разбор фраз – только в `src/domain/query-ru.ts`.
- Имитации помечены словом «демо» в кабинете и панели, но не на экране рамки.
- Рамка никогда не требует входа; поверх фото нет сообщений об ошибке.
- Видео не запускается само.
- Бездействие 60 с → показ, кроме видео и идущей загрузки. Долгое нажатие на шестерёнку – 2000 мс. Код рамки – 6 цифр, живёт 10 минут. Предупреждение о месте – меньше 10% свободно.
- На рамке: зоны касания от 64 px, основной текст от 24 px (при ширине 1280). Жесты дублируются кнопками.
- «Сейчас» брать только из `world.now`, не из `Date.now()`.

## Review Focus

1. На флешке HEIC, документы или битые файлы → остальное копируется, в итоге «Пропущено: N», пустых плиток нет. (Task 4)
2. Ту же флешку вставили снова → дубликатов нет. (Task 4)
3. В браузере кончилось место посреди копирования → скопированное остаётся, рамка говорит, сколько поместилось. (Task 4)
4. «покажи МИШУ летом», «с Мишей», «Алена»/«Алёна» → находит человека в любом падеже и регистре. (Task 2)
5. Неверный или истёкший код рамки → понятная фраза и возможность ввести новый, без потери входа. (Task 7)

## Файлы

```
src/domain/   types.ts reducer.ts selectors.ts query-ru.ts search.ts
src/store/    store.ts blobs.ts
src/services/ types.ts cloud.ts auth.ts speech.ts model.ts importer.ts
src/demo/     people.ts photos.ts art.tsx
src/text/     ru.ts
src/frame/    FrameApp.tsx Slideshow.tsx Library.tsx Viewer.tsx Ask.tsx AddPhotos.tsx Greeting.tsx Settings.tsx useIdle.ts
src/portal/   PortalApp.tsx Login.tsx Bind.tsx Sources.tsx People.tsx FramePage.tsx SendGreeting.tsx
src/send/     SendPage.tsx
src/debug/    Workbench.tsx DebugPanel.tsx
e2e/          scenarios.spec.ts
```

---

### Task 1: Каркас, типы, состояние и синхронизация вкладок

**Files:** Create: конфиги Vite/TS/Vitest, `src/domain/types.ts`, `src/domain/reducer.ts`, `src/store/store.ts`, `src/store/blobs.ts`. Test: `src/domain/reducer.test.ts`, `src/store/store.test.ts`.

**Interfaces – Produces:**

```ts
type Id = string;
type LlmService = 'ok' | 'slow' | 'down';
interface Media { id: Id; kind: 'photo'|'video'; src: {type:'demo'; art: string}|{type:'blob'; key: string};
  takenAt: string|null; addedAt: string; place?: string; topics: string[]; personIds: Id[];
  source: Id; folder?: string; hash: string; bytes: number }
interface Person { id: Id; name: string|null }            // null = «Кто это?»
interface Album { id: Id; name: string; mediaIds: Id[]; origin: 'folder'|'ask' }
interface Greeting { id: Id; mediaId: Id; from: string; showOn: string|null; status: 'new'|'later'|'seen' }
interface FrameSettings { personId: Id|null; folders: string[]; secondsPerPhoto: number;
  night: {on: boolean; from: string; to: string}; pin: string|null; name: string }
interface FrameState { onboarded: boolean; media: Media[]; people: Person[]; albums: Album[]; greetings: Greeting[];
  settings: FrameSettings; settingsChangedAt: Partial<Record<keyof FrameSettings,string>>;
  drive: {connected: boolean; lastSyncAt: string|null}; bindCode: {code: string; expiresAt: string}|null;
  boundTo: Id|null; capacityBytes: number }
interface PendingChange { patch: Partial<FrameSettings>; at: string }
interface PortalState { account: {id: Id; name: string; via: 'google'|'facebook'}|null;
  frameBound: boolean; pending: PendingChange[]; pendingGreetings: Greeting[] }
interface World { now: string; online: boolean; llm: LlmService; screen: 7|10|15; cloud: Media[] }
interface AppState { frame: FrameState; portal: PortalState; world: World }

type Action =
 | {type:'reset'} | {type:'setWorld'; patch: Partial<World>} | {type:'finishOnboarding'}
 | {type:'addMedia'; media: Media[]; people?: Person[]} | {type:'addCloudMedia'; media: Media[]}
 | {type:'namePerson'; id: Id; name: string} | {type:'tagPerson'; mediaId: Id; personId: Id}
 | {type:'saveAlbum'; album: Album}
 | {type:'changeSettings'; from: 'frame'|'portal'; patch: Partial<FrameSettings>}
 | {type:'newBindCode'; code: string} | {type:'bind'; code: string} | {type:'unbind'}
 | {type:'signIn'; via: 'google'|'facebook'} | {type:'signOut'}
 | {type:'connectDrive'} | {type:'sync'}
 | {type:'sendGreeting'; greeting: Greeting; media: Media} | {type:'setGreeting'; id: Id; status: Greeting['status']}

reducer(state: AppState, action: Action): AppState
initialState(): AppState
createStore(channelName: string): {get(): AppState; dispatch(a: Action): void; subscribe(f: () => void): () => void}
useApp<T>(select: (s: AppState) => T): T;  useDispatch(): (a: Action) => void
putBlob(key: string, b: Blob): Promise<void>; getBlob(key: string): Promise<Blob|undefined>; clearBlobs(): Promise<void>
```

Правила редьюсера: `sync` выполняется только при `online`; он переносит `cloud` в `media` (по `hash`, без дублей), применяет ждущие изменения и поздравления. `setWorld` с `online: true` сам делает `sync`. Мультивкладочность – передаём действия, а не всё состояние; новая вкладка читает localStorage. Прототип рассчитан на одну рамку в данных; кабинет показывает список из неё одной и кнопку «Добавить ещё» с пометкой «скоро».

- [ ] **Step 1: Тесты редьюсера** (каждая строка – отдельный тест)

```ts
// addMedia: два файла с одним hash дают одну запись
// сеть есть: changeSettings from portal меняет frame.settings сразу
// сети нет: то же действие оставляет frame.settings и добавляет portal.pending; после online:true применено, pending пуст
// конфликт: portal изменил personId в 10:00 офлайн, рамка в 10:05 → после online остаётся значение рамки
// конфликт разных полей: portal меняет personId, рамка secondsPerPhoto → применяются оба
// bind с верным кодом ставит boundTo; с неверным или по истечении 10 минут состояние не меняется
// unbind: media.length не меняется; удаление файла из world.cloud и sync: media.length не меняется
```
- [ ] **Step 2: Тест store**: два store на одном канале; `dispatch` в первом виден во втором; третий, созданный позже, читает то же состояние.
- [ ] **Step 3:** `npx vitest run` → FAIL, модулей нет.
- [ ] **Step 4:** Реализовать файлы выше.
- [ ] **Step 5:** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 6:** Commit `feat: state model and cross-tab store`.

### Task 2: Подбор фото и поиск по фразе

**Files:** Create: `src/domain/selectors.ts`, `src/domain/query-ru.ts`, `src/domain/search.ts`. Test: рядом, `*.test.ts`.

**Interfaces – Produces:**

```ts
interface Filter { personIds: Id[]; from?: string; to?: string; places: string[]; topics: string[]; albumIds: Id[] }
parseQuery(text: string, ctx: {people: Person[]; places: string[]; topics: string[]; albums: Album[]; now: string}): Filter|null
applyFilter(media: Media[], albums: Album[], f: Filter): Media[]      // новые первыми, без даты – в конце
suggestQueries(ctx): string[]                                         // ровно 3, каждая что-то находит
showPlaylist(f: FrameState): Media[]                                  // человек из настроек или все фото; если у человека пусто – все
visibleGreeting(f: FrameState, now: string): Greeting|null            // status 'new' и showOn <= сегодня
visibleVideos(f: FrameState, now: string): Media[]                    // без ещё не наступивших поздравлений
storage(f: FrameState): {used: number; free: number; low: boolean}
relativeDay(iso: string, now: string): string                         // «сегодня», «вчера», «5 декабря»
```

Имена сравнивать так: нижний регистр, ё→е, слово из фразы и имя совпадают после отбрасывания русских падежных окончаний; основа не короче 3 букв. Времена года, «прошлым летом», «в 2024», месяцы, «на Новый год» (30.12–08.01) превращаются в интервал. Условия разных видов сочетаются через И, внутри вида – через ИЛИ.

- [ ] **Step 1: Тесты**

```ts
it.each(['покажи МИШУ','с Мишей','Мишины фото','фото миши'])('%s → Миша', q => expect(parse(q)!.personIds).toEqual(['misha']));
it('ё', () => expect(parse('Алена')!.personIds).toEqual(['alyona']));             // в данных «Алёна»
it('коротко', () => expect(parse('мир')?.personIds ?? []).toEqual([]));
it('лето', () => expect(parse('Миша прошлым летом')).toMatchObject({personIds:['misha'], from:'2025-06-01', to:'2025-08-31'})); // now 2026-05-10
it('непонятно', () => expect(parse('абракадабра')).toBeNull());
it('тема', () => expect(parse('собери нашу свадьбу')!.topics).toEqual(['свадьба']));
// showPlaylist: у выбранного человека нет фото → все фото, не пусто
// visibleGreeting: showOn '2026-12-31', now 30.12 → null, 31.12 → поздравление; в visibleVideos до даты его нет
// storage: свободно 9% → low true; 10% → low false
```
- [ ] **Step 2:** `npx vitest run src/domain` → FAIL. **Step 3:** Реализовать. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat: playlist and Russian phrase search`.

### Task 3: Демо-набор и показ на рамке

**Files:** Create: `src/demo/*`, `src/text/ru.ts`, `src/frame/FrameApp.tsx`, `Slideshow.tsx`, `useIdle.ts`, `src/debug/Workbench.tsx`, маршруты в `src/main.tsx`. Test: `src/demo/photos.test.ts`, `src/frame/Slideshow.test.tsx`.

**Interfaces – Produces:** `demoPhotos: Media[]` (40), `demoPeople: Person[]` (Миша, Алёна, Аня, дедушка Витя; в рамку попадают с `name: null`), `DemoArt({art}: {art: string})`, `MediaImage({media}: {media: Media})` (умеет demo и blob, при ошибке вызывает `onError`), `useIdle(ms: number, active: boolean, onIdle: () => void)`, `type Screen = 'show'|'library'|'ask'|'add'|'settings'`.

Картинки – SVG-сцены из параметров (место, сезон, люди), узнаваемо разные. Темы: свадьба, день рождения, Новый год, море, дача, школа. Подсказка пустой рамки – тот же экран первого включения.

- [ ] **Step 1: Тесты**

```ts
// demo: 40 штук, id и hash уникальны, у каждой темы ≥3 фото, у Миши ≥8, есть фото за последние 14 дней
// Slideshow: через secondsPerPhoto следующий кадр; касание показывает кнопки; «Пауза» останавливает
// Slideshow: офлайн нет текста об ошибке; отметка «обновлено вчера» видна только вместе с кнопками
// Slideshow: кадр не загрузился → сразу следующий
// без единого фото – «Добавьте фото», есть «Пропустить»
// бездействие 60 с на экране library → show; при активной загрузке не уходит
```
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать; ночной режим гасит экран в интервале, касание будит. **Step 4:** PASS.
- [ ] **Step 5:** Снять скриншот 1280×800, проверить читаемость подписи на светлом и тёмном кадре. Commit `feat: demo set and slideshow`.

### Task 4: Загрузка без интернета

**Files:** Create: `src/services/importer.ts`, `src/frame/AddPhotos.tsx`, `src/send/SendPage.tsx`. Test: `src/services/importer.test.ts`, `src/frame/AddPhotos.test.tsx`.

**Interfaces – Produces:**
```ts
importFiles(files: File[], opts: {source: Id; now: string; known: Set<string>; decode?: (f: File) => Promise<boolean>;
  put?: typeof putBlob; onProgress?: (done: number, total: number) => void}):
  Promise<{media: Media[]; skipped: number; duplicates: number; full: boolean}>
```
Hash – SHA-256 содержимого. Дата: EXIF `DateTimeOriginal`, иначе `lastModified`. Папка – предпоследняя часть `webkitRelativePath`, из неё создаётся альбом.

- [ ] **Step 1: Тесты**

```ts
// 3 фото + .docx + файл, который decode отверг → media 3, skipped 2
// known содержит hash → duplicates 1, media 0; одинаковые файлы внутри одной пачки → одна запись
// put на третьем файле бросает QuotaExceededError → media 2, full true, исключения нет
// 'Флешка/Свадьба/1.jpg' → folder 'Свадьба'
// AddPhotos: четыре способа; AirDrop недоступен и помечен «эксперимент»; у Bluetooth подпись «только Android»
```
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать: своя флешка (`webkitdirectory`), демо-флешка, «С телефона» (QR-картинка и ссылка на `/send` в новой вкладке). `/send` передаёт фото через тот же store и IndexedDB. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: offline import`.

### Task 5: Альбомы, просмотр, поздравления

**Files:** Create: `src/frame/Library.tsx`, `Viewer.tsx`, `Greeting.tsx`. Test: рядом.

- [ ] **Step 1: Тесты**

```ts
// Library: разделы «Люди», «Альбомы», «Видео»; безымянный человек подписан «Кто это?»
// Viewer: кнопки и свайп листают; в начале и конце кнопка неактивна; «Отметить человека» вызывает tagPerson
// Greeting: «Вам поздравление от Ани», до нажатия «Смотреть» нет элемента видео
// «Позже» → status 'later', в «Видео» стоит «новое»; после просмотра 'seen'
```
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать; демо-видео – анимированная сцена с кнопкой паузы. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: albums, viewer, greetings`.

### Task 6: «Попросить подборку»

**Files:** Create: `src/services/types.ts`, `speech.ts`, `model.ts`, `src/frame/Ask.tsx`. Test: `src/services/model.test.ts`, `src/frame/Ask.test.tsx`.

**Interfaces – Produces:**
```ts
interface Speech { listen(): Promise<string> }         // демо: ждёт фразу из панели отладки
interface Llm { toFilter(text: string, ctx: QueryContext, signal: AbortSignal): Promise<Filter|null> }
demoLlm(s: AppState): Llm|null   // null без сети, без привязки или при 'down'; задержка: ok 1500 мс, slow 6000 мс
const LLM_TIMEOUT_MS = 8000
```
Демо-модель понимает то, что не берёт простой поиск: «где мы купались» → море, «когда Миша был маленький» → первые два года его фото, «как мы гуляли на даче».

- [ ] **Step 1: Тесты**

```ts
// «собери нашу свадьбу»: результат сразу, пометка «уточняю…», после ответа модели список обновлён
// открытое фото не закрывается, когда модель ответила
// новая фраза отменяет прежний запрос: поздний ответ первого не меняет результат второго
// нет сети, нет привязки или сервис недоступен: пометки «уточняю» нет, простой результат остаётся
// LLM не ответила за 8 с или ответила ошибкой: пометка исчезает, результат остаётся, ошибки нет
// в запросе к LLM только фраза и названия, без фото и id файлов
// ничего не нашлось: фраза об этом и ровно 3 подсказки; пока модель думает, «не нашлось» не показывать
// «Сохранить как альбом» → альбом в Library, имя можно изменить
```
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать. **Step 4:** PASS. **Step 5:** Commit `feat: ask for a selection`.

### Task 7: Кабинет

**Files:** Create: `src/services/auth.ts`, `cloud.ts`, `src/portal/*`. Test: `src/portal/PortalApp.test.tsx`.

- [ ] **Step 1: Тесты**

```ts
// вход: только «Войти через Google» и «Войти через Facebook», полей пароля нет, есть «демо»
// вход через Facebook → Drive всё равно просит отдельное согласие Google
// неверный код → «Такого кода нет. Проверьте цифры на рамке»; истёкший → «Код устарел. Возьмите новый на рамке»; вход сохранён
// после Drive: «рамка разбирает фото» → лица без имён → назвать «Миша» → «Кого показывать» → settings.personId
// рамка не в сети: изменение помечено «Применится, когда рамка будет в сети»
// остальные облака неактивны, «скоро»
// отвязка: подтверждение говорит, что фото останутся на рамке
```
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать, вёрстка от 360 px. **Step 4:** PASS. **Step 5:** Commit `feat: portal`.

### Task 8: Настройки рамки

**Files:** Create: `src/frame/Settings.tsx`. Test: рядом.

- [ ] **Step 1: Тесты**

```ts
// удержание 1900 мс не открывает, 2000 мс открывает; короткое касание показывает «Удерживайте 2 секунды»
// с PIN: неверный не пускает, верный пускает; без PIN открывается сразу
// всё без аккаунта: человек, скорость, ночь, имена людей
// «Умные подборки: работают» / «нужен интернет» / «нужно привязать рамку» / «временно недоступны»
// low → «Осталось мало места»; код привязки обновляется после 10 минут
```
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать. **Step 4:** PASS. **Step 5:** Commit `feat: frame settings`.

### Task 9: Панель отладки, сквозные сценарии, README

**Files:** Create: `src/debug/DebugPanel.tsx`, `e2e/scenarios.spec.ts`, `README.md`, `LICENSE` (Apache-2.0). Modify: `src/debug/Workbench.tsx`.

Панель: интернет, флешка своя/демо, сказать фразу, новые фото, поздравление (с датой), дата, LLM-сервис, экран 7/10/15, сброс.

- [ ] **Step 1:** Шесть e2e-тестов, по одному на каждый пункт «Как проверяем» спеки, шаги дословно оттуда; плюс тест «за весь сценарий 1 нет запросов к чужим хостам».
- [ ] **Step 2:** `npx playwright test --trace off` → FAIL. **Step 3:** Реализовать панель. **Step 4:** → 7 passed.
- [ ] **Step 5:** Скриншоты рамки (7", 10", 15") и кабинета (360, 1280): ничего не обрезано, нет горизонтальной прокрутки.
- [ ] **Step 6:** README: что это, запуск, что настоящее и что демо, путь к прошивке, открытые вопросы из спеки.
- [ ] **Step 7:** `npm run build && npx vitest run && npx playwright test --trace off` → всё зелёное. Commit `feat: workbench, scenarios, readme`.
