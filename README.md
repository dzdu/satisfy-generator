# Генератор залипалок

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
