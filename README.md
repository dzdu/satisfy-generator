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

## Лицензия / License

[PolyForm Noncommercial 1.0.0](LICENSE.md). Код открыт: его можно читать, запускать, изменять
и распространять для **некоммерческих** целей (личные проекты, учёба, исследования, некоммерческие
организации). Коммерческое использование — только с письменного разрешения автора.

The source is available under [PolyForm Noncommercial 1.0.0](LICENSE.md): free to use, modify and share
for any **noncommercial** purpose. Commercial use requires a separate license from the author.

Required Notice: Copyright (c) 2026 dzdu (https://github.com/dzdu/satisfy-generator)
