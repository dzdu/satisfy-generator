/* Tiny i18n: English by default, Russian on demand.
   Source strings are written in Russian; Z.I18N_EN maps each Russian string to English.
   Placeholders: t('Готово: {mb} МБ.', { mb: 3 }). Missing translations fall back to the Russian source. */
(function (Z) {
'use strict';
let lang = 'en';
try { const v = localStorage.getItem('zlp-lang'); if (v === 'ru' || v === 'en') lang = v; } catch (e) { }
Z.I18N_EN = Z.I18N_EN || {};
const fill = (s, v) => v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s;
Z.t = (s, v) => fill(lang === 'ru' ? s : (Z.I18N_EN[s] ?? s), v);
Z.getLang = () => lang;
Z.setLang = l => { lang = l === 'ru' ? 'ru' : 'en'; try { localStorage.setItem('zlp-lang', lang); } catch (e) { } };
// Static page text: elements with data-i18n (text) / data-i18n-title / data-i18n-aria / data-i18n-content.
Z.applyStatic = (root = document) => {
  document.documentElement.lang = lang;
  for (const el of root.querySelectorAll('[data-i18n]')) { if (!el.dataset.ru) el.dataset.ru = el.textContent.trim(); el.textContent = Z.t(el.dataset.ru); }
  for (const [attr, key] of [['title', 'i18nTitle'], ['aria-label', 'i18nAria'], ['content', 'i18nContent']])
    for (const el of root.querySelectorAll(`[data-${key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}]`)) el.setAttribute(attr, Z.t(el.dataset[key]));
  document.title = Z.t('Генератор залипалок');
};
Object.assign(Z.I18N_EN, {
  'Генератор залипалок': 'Satisfying Animation Generator',
  'Физические «залипательные» анимации для Shorts, Reels и TikTok: выбери сцену, покрути параметры, запиши вертикальное видео 9:16.': 'Satisfying physics animations for Shorts, Reels and TikTok: pick a scene, tweak the parameters, record a vertical 9:16 video.',
  'Физические анимации для шортсов. Выбери сцену, покрути ползунки или нажми «Рандом» и запиши вертикальный ролик 9:16 со звуком.': 'Physics animations for shorts. Pick a scene, tweak the sliders or hit “Random”, and record a vertical 9:16 clip with sound.',
  'Режимы': 'Modes', 'Сцены': 'Scenes', 'Превью': 'Preview', 'Язык': 'Language',
  'Случайные параметры и траектория': 'Random parameters and trajectory', 'Рандом': 'Random', 'По умолчанию': 'Defaults',
  'Общие настройки': 'General settings', 'Тот же сид — та же траектория': 'Same seed, same trajectory', 'Повтор': 'Replay',
  'Новый сид': 'New seed', 'Новый запуск': 'New run', 'Пауза': 'Pause', 'Дальше': 'Resume',
  'Длина ролика': 'Clip length', '15 с': '15 s', '30 с': '30 s', '60 с': '60 s', 'До остановки': 'Until stopped',
  '● Записать': '● Record', '■ Стоп': '■ Stop', 'Ссылка на пресет': 'Preset link', 'Скачать': 'Download', 'Скачать .{ext}': 'Download .{ext}',
  'Сконвертировать в MP4': 'Convert to MP4',
  'Всё считается в браузере: физика, звук и запись. Сервер нужен только для ссылок на пресеты и конвертации в MP4.': 'Everything runs in your browser: physics, sound and recording. The server is only used for preset links and MP4 conversion.',
  'Все': 'All', 'Кольца': 'Rings', 'Каскад': 'Cascade', 'Ловушки': 'Traps', 'Множители': 'Multipliers', 'Стекло': 'Glass',
  'Шахта': 'Shaft', 'Разбивашка': 'Smash', 'Лазеры': 'Lasers', 'Рост': 'Grow',
  'сид {seed}': 'seed {seed}',
  'Ошибка в сцене: {msg}': 'Scene error: {msg}', 'Ошибка в сцене: {msg}. Нажмите «Новый запуск».': 'Scene error: {msg}. Press “New run”.',
  'Этот браузер не умеет записывать видео с canvas. Попробуйте Chrome, Edge или Firefox.': 'This browser cannot record canvas video. Try Chrome, Edge or Firefox.',
  'Не удалось начать запись: {msg}': 'Could not start recording: {msg}', 'Готово: {mb} МБ.': 'Done: {mb} MB.',
  'Запись… {s} с': 'Recording… {s} s', ' из {len}': ' of {len}',
  'Ссылка скопирована: {url}': 'Link copied: {url}', 'Ссылка: {url}': 'Link: {url}', 'Не удалось сохранить пресет: {msg}': 'Could not save the preset: {msg}',
  'Конвертирую в MP4…': 'Converting to MP4…', 'MP4 готов: {mb} МБ.': 'MP4 ready: {mb} MB.', 'Конвертация не удалась: {msg}': 'Conversion failed: {msg}',
  'Лицензия:': 'License:',
  'Пресет загружен.': 'Preset loaded.', 'Пресет не найден.': 'Preset not found.',
  'Скорость симуляции': 'Simulation speed', 'Свой заголовок (по умолчанию без надписей)': 'Custom title (no text by default)',
  'Счётчик внизу': 'Counter at the bottom', 'Звук': 'Sound', 'Автоперезапуск': 'Auto-restart', 'Фон': 'Background',
  'Тёмный': 'Dark', 'Чёрный': 'Black', 'Фиолетовая дымка': 'Violet haze', 'Морская дымка': 'Sea haze',
  'Закат': 'Sunset', 'Радуга': 'Rainbow', 'Лайм': 'Lime', 'Лёд': 'Ice', 'Конфета': 'Candy', 'Белый': 'White',
  'След шарика': 'Ball trail', 'Нет': 'None', 'Короткий': 'Short', 'Длинный': 'Long',
});
})(globalThis.Z = globalThis.Z || {});
