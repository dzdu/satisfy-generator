# Satisfying Animation Generator

[![Satisfying Animation Generator](web/og.png)](https://www.satisfy-gen.online)

[Try it out](https://www.satisfy-gen.online)

Physics-based, highly satisfying animations for Shorts / Reels / TikTok: choose a scene, tweak the parameters (or hit **Random**), and record a vertical 1080×1920 video with sound.

**62 scenes in 15 modes:** Rings · Cascade · Traps · Multipliers · Glass · Shaft · Smash · Lasers · Grow · Sand · Dominoes · Pendulums · Maze · String art · Marble race. The UI is in English, with a Russian switch (EN / RU).

- **Deterministic physics:** fixed 1/240 s timestep and seed. The same seed produces the same trajectory (**Replay**).
- **Real-time audio generation:** sound is generated on the fly using WebAudio and included in the recording.
- **Browser-based recording:** recorded directly in the browser using MediaRecorder (1080×1920 canvas, 60 fps).
- **Marble race with your own media:** after a 3-2-1 countdown in the start ring, the balls fall through a run of mixed, moving obstacle sections (bumpers, diamonds, teeth, sticks, a bowl, plinko, spinners, gates, and 28 silhouette traps such as a water wheel, a funnel or a windmill) to the finish; a rotation-speed slider sets how fast everything turns, and the "Death traps" box adds deadly ones (bear trap, flytrap, magnet …) that catch the balls that touch them while the camera follows the leader; chance picks the winner, and the track grows with the clip length (up to 2 minutes). Give each ball its own name, image (drawn inside it) and sound (only the leader's plays). Files stay in the browser and are not part of shared presets.
- **Shareable presets:** share a preset as a link: `/?s=<encoded preset>#<scene>` on static hosting, or `/?p=<id>#<scene>` when the Go server is running.

## Architecture

    main.go                 entry point: config, graceful shutdown
    internal/
      config/               environment variables
      httpserver/           routes, handlers, middleware (security headers, rate limits)
      presets/              shareable presets on disk (os.Root, path-confined)
      convert/              WebM -> MP4 via ffmpeg
      ratelimit/            per-client token bucket
    web/                    frontend (plain ES modules, no build step), embedded via go:embed
      index.html, style.css
      src/core/             math, seeded RNG, physics, particles, drawing, fixed-step simulation loop
      src/engines/<mode>/   one folder per mode: params, setup, step, draw, randomize, helpers
      src/i18n/             translation helper (English is the source) + Russian dictionaries
      src/app/              UI, player, audio, recording, presets, sharing; main.js is the entry point
    tests/                  headless physics tests (Node), golden fingerprints, browser e2e (Playwright)

## Development

    npm ci
    npm run lint            # ESLint + Prettier
    npm test                # all tests/*.test.js (invariants per mode, i18n, golden fingerprints)
    node tests/e2e.js       # browser check (npx playwright install chromium)
    go test ./internal/... . && golangci-lint run

`tests/golden/scenes.json` fingerprints every scene. If you change physics on purpose, refresh it with
`node tests/golden.test.js write` and mention it in the PR.

CI (`.github/workflows/ci.yml`) runs on every pull request; the single required check **CI passed** is green only
when all jobs pass:

| Job | What it checks |
|---|---|
| JS lint + tests | ESLint, Prettier, physics invariants per mode, i18n, golden fingerprints |
| Browser e2e | real Chromium: scenes render, buttons work, EN/RU switch |
| Go | gofmt, vet, tests with the race detector, golangci-lint |
| CodeQL | static security analysis of Go, JavaScript and the workflows; errors and high-severity findings fail |
| Trivy (repository) | vulnerabilities, secrets, misconfigurations |
| Checkov | Dockerfile and GitHub Actions policies |
| Hadolint | Dockerfile best practices |
| Container image | build; Trivy image scan (fixable HIGH/CRITICAL fail); runs as uid 10001, no setuid files; healthy in a read-only container without capabilities; API smoke test incl. path traversal |

### Releases

Every merge to `main` that passes CI is released automatically: tag `vX.Y.Z`, a GitHub release with notes and the
image `ghcr.io/dzdu/satisfy-generator:X.Y.Z` (plus `latest`). `VERSION` holds the current line: the first release
uses it as is (0.1.0), later ones bump the patch (0.1.1, 0.1.2, ...). Edit `VERSION` to start a new line (0.2.0).
The running version is shown in `/api/health`.

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Returns `{"ok":true,"ffmpeg":true}` |
| POST | `/api/presets` | Saves `{scene, params, global, seed}` and returns `{"id":"…"}` |
| GET | `/api/presets/{id}` | Retrieves a preset |
| POST | `/api/convert` | Accepts a recording (WebM/MP4) and returns an MP4 (H.264 + AAC, faststart) |

The server works without ffmpeg. In that case, the conversion endpoint returns 501, and the MP4 button is hidden.

## Getting Started

    go run .                     # http://localhost:8080
    # or
    docker compose up -d --build

Environment variables: `ADDR` (`:8080`), `DATA_DIR` (`./data`), `MAX_UPLOAD_MB` (300), `CONVERT_CONCURRENCY` (2), `FFMPEG` (path to ffmpeg), `TRUST_PROXY=1` (use the client IP from `X-Real-IP` when running behind nginx).

Configure nginx/Caddy to proxy all requests to `:8080`. For video conversion, increase the request body size limit:

    client_max_body_size 300m;

## Vercel (Static Hosting Only)

All processing happens in the browser, so the website can be deployed as a static site. Set the output directory to `web` in `vercel.json`. No build step is required.

Without the Go server, preset links encode parameters directly in the URL (`?s=…`), and the **Export to MP4** button is hidden. Chrome, Edge, and Safari can record MP4 directly, while Firefox records WebM.

To deploy via vercel.com/new:

Import repository → Framework Preset: **Other** → Deploy (settings are read from `vercel.json`).

Alternatively, deploy from the command line:

    npx vercel --prod

## Privacy

The production site (`satisfy-gen.online` only) sends anonymous error and performance stats to Grafana Cloud Frontend Observability via the vendored [Faro Web SDK](web/vendor/faro/). The setup is deliberately minimal (`web/src/app/telemetry.js`):

- **Collected:** JavaScript errors (including caught scene crashes), Web Vitals (LCP, CLS, INP…), the standard browser context Faro attaches (user agent, browser language, viewport size), the page path with the scene `#hash`, and a few UI events (scene opened, randomize, record started/saved, share link copied).
- **Not collected:** no cookies, no localStorage/sessionStorage writes, no user IDs, no console logs, no tracing. The collector requires a session ID, so each page load gets a random one kept only in memory: it is never stored and changes on every reload, so visits cannot be linked. Query strings (such as `?s=` share presets) are stripped before sending.
- **Opt-out:** browsers with Do Not Track or Global Privacy Control enabled send nothing. Local development and forks on other domains send nothing.

The site itself sets no cookies. It keeps only your own settings in `localStorage`, so they survive a reload: `zlp3` (open scene, per-scene parameters, global settings) and `zlp-lang` (interface language). Nothing in them is sent anywhere or identifies you; clearing site data resets them.

The e2e test checks that telemetry writes no cookies or storage and leaks no query strings.

## License

[Apache License 2.0](LICENSE). Free to use, modify, and distribute, including for commercial purposes, provided copyright notices are retained (see [NOTICE](NOTICE)).

Copyright 2026 dzdu

# ru

Физические «залипательные» анимации для Shorts / Reels / TikTok: выбираешь сцену,
крутишь параметры (или жмёшь «Рандом») и записываешь вертикальное видео 1080×1920 со звуком.

**62 сцены в 15 режимах:** Кольца · Каскад · Ловушки · Множители · Стекло · Шахта · Разбивашка · Лазеры ·
Рост · Песок · Домино · Маятники · Лабиринт · Нитяная графика · Гонка шариков.

- Детерминированная физика: фиксированный шаг 1/240 с и сид. Тот же сид даёт ту же траекторию («Повтор»).
- Звук генерируется на лету через WebAudio и попадает в запись.
- Запись идёт прямо в браузере (MediaRecorder, canvas 1080×1920, 60 fps).
- Гонка шариков со своими файлами: после отсчёта 3-2-1 в стартовом кольце шарики падают сквозь череду разных движущихся секций (отбойники, ромбы, зубья, палки, чаша, плинко, вертушки, ворота и 28 ловушек-силуэтов: колесо с ковшами, воронка, мельница…) к финишу; скорость вращения настраивается, а галочка «Смертельные ловушки» добавляет опасные (капкан, мухоловка, магнит…), которые ловят шарики, камера следит за лидером; победителя выбирает случай, а длина трассы растёт с длиной клипа (до 2 минут). Каждому шарику можно дать имя, картинку (рисуется внутри) и звук (играет только звук лидера). Файлы остаются в браузере и в пресеты не попадают.
- Пресеты можно сохранить и поделиться ссылкой `/?p=<id>#<сцена>`.

## Устройство

```
main.go                точка входа: конфиг, корректная остановка
internal/              Go-пакеты: config, httpserver, presets, convert, ratelimit
web/                   фронтенд (ES-модули без сборки), вшивается в бинарник через go:embed
  src/core/            математика, RNG с сидом, физика, отрисовка, цикл симуляции
  src/engines/<режим>/ папка на режим: params, setup, step, draw, randomize, helpers
  src/i18n/            переводы (исходный язык английский) + русские словари
  src/app/             интерфейс, плеер, звук, запись, пресеты; точка входа main.js
tests/                 тесты физики (Node), эталонные отпечатки, e2e в браузере
```

Проверки: `npm run lint`, `npm test`, `node tests/e2e.js`, `go test ./internal/... .`, `golangci-lint run`.
CI гоняет их на каждый pull request вместе с Trivy, Checkov и сборкой Docker-образа.

API:

| Метод | Путь | Что делает |
|---|---|---|
| GET  | `/api/health` | `{"ok":true,"ffmpeg":true}` |
| POST | `/api/presets` | сохраняет `{scene, params, global, seed}`, отвечает `{"id":"…"}` |
| GET  | `/api/presets/{id}` | отдаёт пресет |
| POST | `/api/convert` | тело запроса — запись (webm/mp4), ответ — MP4 (H.264 + AAC, faststart) |

Без ffmpeg сервер работает, просто конвертация отвечает 501, а кнопка MP4 скрыта.

## Запуск

```bash
go run .                     # http://localhost:8080
# или
docker compose up -d --build
```

Переменные окружения: `ADDR` (`:8080`), `DATA_DIR` (`./data`), `MAX_UPLOAD_MB` (300),
`CONVERT_CONCURRENCY` (2), `FFMPEG` (путь к ffmpeg), `TRUST_PROXY=1` (брать IP из `X-Real-IP` за nginx).

За nginx/Caddy проксируйте всё на `:8080`. Для конвертации поднимите лимит тела запроса
(`client_max_body_size 300m;`).

## Vercel (только статика)

Всё считается в браузере, поэтому сайт можно раздать как статику: в `vercel.json` выходная папка `web`,
сборки нет. Без Go-сервера ссылка на пресет кодирует параметры прямо в URL (`?s=…`), а кнопка
«в MP4» скрыта. Chrome/Edge/Safari и так пишут MP4 напрямую, Firefox пишет WebM.

На vercel.com/new: Import репозитория → Framework Preset «Other» → Deploy (настройки берутся из `vercel.json`).
Или из консоли: `npx vercel --prod`.

## Приватность

Только продакшен-сайт (`satisfy-gen.online`) отправляет анонимную статистику ошибок и производительности
в Grafana Cloud через Faro Web SDK (`web/src/app/telemetry.js`). Собираются ошибки JS (включая пойманные
падения сцен), Web Vitals, стандартный контекст браузера от Faro (user agent, язык, размер окна), путь
страницы с `#сценой` и несколько событий UI. Нет cookies, записей в localStorage/sessionStorage,
ID пользователя, логов консоли и трейсинга. Коллектору нужен ID сессии, поэтому каждая загрузка страницы
получает случайный ID только в памяти: он не сохраняется и меняется при перезагрузке, визиты не связать; query-строки (`?s=`) вырезаются. При включённых
Do Not Track или Global Privacy Control ничего не отправляется.

Сам сайт cookies не ставит. В `localStorage` хранятся только ваши настройки, чтобы они пережили перезагрузку:
`zlp3` (открытая сцена, параметры сцен, общие настройки) и `zlp-lang` (язык интерфейса). Никуда не отправляются
и не идентифицируют пользователя; очистка данных сайта их сбрасывает.

## Лицензия / License

[Apache License 2.0](LICENSE). Можно свободно использовать, изменять и распространять, в том числе
в коммерческих целях, сохраняя уведомления об авторстве (см. [NOTICE](NOTICE)).

Free to use, modify and distribute, including commercially, under the [Apache License 2.0](LICENSE);
keep the copyright and [NOTICE](NOTICE).

Copyright 2026 dzdu
