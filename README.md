# Satisfying Animation Generator

[![Satisfying Animation Generator](web/og.png)](https://www.satisfy-gen.online)

[Try it out](https://www.satisfy-gen.online)

Physics-based, highly satisfying animations for Shorts / Reels / TikTok: choose a scene, tweak the parameters (or hit **Random**), and record a vertical 1080×1920 video with sound.

**Modes (42 scenes):** Rings · Cascade · Traps · Multipliers · Glass · Shaft · Smash · Lasers · Grow. The UI is in English, with a Russian switch (EN / RU).

- **Deterministic physics:** fixed 1/240 s timestep and seed. The same seed produces the same trajectory (**Replay**).
- **Real-time audio generation:** sound is generated on the fly using WebAudio and included in the recording.
- **Browser-based recording:** recorded directly in the browser using MediaRecorder (1080×1920 canvas, 60 fps).
- **Shareable presets:** share a preset as a link: `/?s=<encoded preset>#<scene>` on static hosting, or `/?p=<id>#<scene>` when the Go server is running.

## Architecture

    main.go             Go server (stdlib only): static files + API
    web/                Frontend, embedded into the binary via go:embed
      index.html
      style.css
      core.js           shared physics, collisions, rendering, simulation loop
      engines/*.js      one file per mode
      i18n.js           translation helper (English is the source language)
      i18n-ru.js        Russian translations
      app.js            UI, recording, presets
    tests/              headless tests (Node) + browser screenshots (Playwright)

Tests: `node tests/smoke.test.js`, `node tests/i18n.test.js`, `node tests/<mode>.test.js`.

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

## License

[Apache License 2.0](LICENSE). Free to use, modify, and distribute, including for commercial purposes, provided copyright notices are retained (see [NOTICE](NOTICE)).

Copyright 2026 dzdu

# ru

Физические «залипательные» анимации для Shorts / Reels / TikTok: выбираешь сцену,
крутишь параметры (или жмёшь «Рандом») и записываешь вертикальное видео 1080×1920 со звуком.

**Сцены:** Побег из колец · Неоновые кольца · Каскад-множитель · Ловушки-размножители ·
Шахта с шипами · Разбивашка · Лазерная битва.

- Детерминированная физика: фиксированный шаг 1/240 с и сид. Тот же сид даёт ту же траекторию («Повтор»).
- Звук генерируется на лету через WebAudio и попадает в запись.
- Запись идёт прямо в браузере (MediaRecorder, canvas 1080×1920, 60 fps).
- Пресеты можно сохранить и поделиться ссылкой `/?p=<id>#<сцена>`.

## Устройство

```
main.go        Go-сервер (только stdlib): статика + API
web/           фронтенд, вшивается в бинарник через go:embed
  index.html
  style.css
  app.js       движок физики, сцены, UI, запись
```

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

## Лицензия / License

[Apache License 2.0](LICENSE). Можно свободно использовать, изменять и распространять, в том числе
в коммерческих целях, сохраняя уведомления об авторстве (см. [NOTICE](NOTICE)).

Free to use, modify and distribute, including commercially, under the [Apache License 2.0](LICENSE);
keep the copyright and [NOTICE](NOTICE).

Copyright 2026 dzdu
