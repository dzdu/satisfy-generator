/* Mode: laser battle (Лазерная битва).
   Fighters bounce in the arena, each firing a fan of rotating lasers. Lasers STACK:
   (a) a fighter gains beams over the fight (wall hits / hits dealt / kills / time / pickups);
   (b) damage from every beam that touches a target adds up (optionally beams pierce through).
   Variants: free-for-all, two teams, territory painting. */
(function (Z) {
'use strict';
const { CX, CY, TAU, D, ARENA, rnd, rr, clamp, pal, palOpts, wallIn, collideAll, ball, burst, drawParts, trail, drawBall, R_, S_, C_, TRAIL } = Z;

/* ---------- colour helpers ---------- */
function hslParse(s) { const m = /hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/.exec(s); return m ? [+m[1], +m[2], +m[3]] : [0, 0, 100]; }
function hslRgb(s) {
  const [h, sa, l] = hslParse(s), S2 = sa / 100, L = l / 100, k = n => (n + h / 30) % 12, a = S2 * Math.min(L, 1 - L);
  const f = n => L - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
// hue upper bound, masculine singular, plural nominative
const NAMES = [[15, 'красный', 'красные'], [40, 'оранжевый', 'оранжевые'], [66, 'жёлтый', 'жёлтые'], [92, 'салатовый', 'салатовые'],
  [152, 'зелёный', 'зелёные'], [186, 'бирюзовый', 'бирюзовые'], [206, 'голубой', 'голубые'], [252, 'синий', 'синие'],
  [285, 'фиолетовый', 'фиолетовые'], [338, 'розовый', 'розовые'], [361, 'красный', 'красные']];
function colName(s) {
  const [h, sa] = hslParse(s); if (sa < 40) return ['белый', 'белые'];
  for (const n of NAMES) if (h < n[0]) return [n[1], n[2]]; return ['красный', 'красные'];
}
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- constants ---------- */
const PG = 128, PCELL = ARENA * 2 / PG;   // territory grid
const PK_R = 24, PK_MAX = 4;              // pickups

function beamAngle(f, k, p) {
  if (p.layout === 'even') return f.a + k * TAU / Math.max(1, f.nbF);
  if (p.layout === 'random') return f.a + f.offs[k];
  return f.a + (k - (f.nbF - 1) / 2) * p.fan * D;
}
function escal(S, p) { // damage multiplier: grows after 12 s; sudden death after 55 s
  const t = S.t; let m = 1 + p.esc * Math.max(0, t - 12) / 15;
  if (t > 55) m *= 1 + (t - 55) * .35;
  return m;
}
function addBeams(S, p, f, n) {
  const before = f.nb; f.nb = Math.min(p.cap, f.nb + n);
  for (let k = before; k < f.nb; k++) { f.offs[k] = rr(-Math.PI, Math.PI); f.lens[k] = 0; }
  if (f.nb > before) {
    f.grow = 1; S.pops.push({ x: f.x, y: f.y - f.r - 26, t: 0, txt: '+' + (f.nb - before), c: f.c });
    S.sfx(Math.min(15, 4 + f.nb % 12), .14);
  }
}
const alive = S => S.f.filter(f => f.alive);
function sides(S) { const s = new Set(); for (const f of S.f) if (f.alive) s.add(S.teams ? f.team : f.id); return s.size; }

const E = {
  params: [
    S_('mode', 'Режим', [['ffa', 'Каждый сам за себя'], ['teams', 'Две команды'], ['paint', 'Захват территории']]),
    R_('n', 'Бойцов', 2, 6, 1), R_('fR', 'Размер бойца', 16, 56, 1), R_('speed', 'Скорость', 150, 1100, 10),
    R_('beamSpin', 'Вращение лазеров', 0, 4, .05), R_('dps', 'Урон одного луча в секунду', 2, 80, 1),
    R_('beams0', 'Лучей на старте', 1, 8, 1),
    S_('stack', 'Новый луч за…', [['wall', 'Удар о стену'], ['hit', 'Попадание по врагу'], ['kill', 'Убийство (забирает лучи)'],
      ['time', 'Время'], ['pickup', 'Бонусы на арене'], ['none', 'Не добавлять']]),
    R_('every', 'Каждые N (ударов / попаданий / секунд)', 1, 8, 1), R_('cap', 'Максимум лучей', 1, 24, 1),
    S_('layout', 'Расположение лучей', [['fan', 'Веер'], ['even', 'Равномерно по кругу'], ['random', 'Случайно']]),
    R_('fan', 'Шаг веера, °', 1, 20, .5), C_('pierce', 'Лучи пробивают насквозь'),
    R_('esc', 'Нарастание урона', 0, 3, .1), R_('paintT', 'Длительность захвата, с', 10, 60, 1),
    C_('sweep', 'Шлейф луча'), S_('palette', 'Палитра', palOpts), TRAIL,
  ],
  init(S, p) {
    S.f = []; S.pops = []; S.rings = []; S.pk = []; S.pkT = 1; S.win = null; S.endT = -1; S.confT = 0;
    S.teams = p.mode === 'teams'; S.paint = p.mode === 'paint';
    const n = S.teams ? Math.max(2, p.n - p.n % 2) : p.n;
    const tc = [pal(p.palette, 0), pal(p.palette, .67)];
    for (let i = 0; i < n; i++) {
      let x, y, tries = 0;
      do { const a = rnd() * TAU, d = rr(0, ARENA - p.fR - 30); x = CX + Math.cos(a) * d; y = CY + Math.sin(a) * d; tries++; }
      while (tries < 80 && S.f.some(o => Math.hypot(o.x - x, o.y - y) < p.fR * 4));
      const team = S.teams ? i % 2 : i, col = S.teams ? tc[team] : pal(p.palette, n > 1 ? i / n : 0);
      const b = ball(x, y, p.fR, col, p.speed);
      Object.assign(b, { id: i, team, hp: 100, a: rnd() * TAU, s: rnd() < .5 ? -1 : 1, alive: true, hitT: 0, grow: 0, nb: 0, nbF: 1,
        offs: [], lens: [], touch: new Set(), trig: 0, absorbed: 0, kills: 0, lastBy: -1, name: colName(col), rgb: hslRgb(col), sparkT: 0 });
      b.nb = Math.min(p.cap, p.beams0); for (let k = 0; k < b.nb; k++) { b.offs[k] = k ? rr(-Math.PI, Math.PI) : 0; b.lens[k] = 0; }
      b.nbF = b.nb; S.f.push(b);
    }
    S.balls = S.f;
    if (S.paint) {
      S.grid = new Int8Array(PG * PG).fill(-1); S.score = new Array(n).fill(0); S.inCells = 0; S.pDirty = true; S.pStep = 0;
      for (let j = 0; j < PG; j++) for (let i = 0; i < PG; i++) {
        const dx = (i + .5) * PCELL - ARENA, dy = (j + .5) * PCELL - ARENA;
        if (dx * dx + dy * dy < ARENA * ARENA) S.inCells++; else S.grid[j * PG + i] = -2;
      }
    }
  },
  /* Beam pass: computes beam lengths and applies damage. Every beam touching an enemy deals dps*mult*h,
     so N beams on one target deal exactly N times the damage. Exposed for tests. */
  fire(S, p, h) {
    const al = alive(S), mult = escal(S, p), dmg = p.dps * mult * h;
    for (const f of al) {
      const seen = new Set();
      for (let k = 0; k < f.nb; k++) {
        const a = beamAngle(f, k, p), ux = Math.cos(a), uy = Math.sin(a), px = f.x - CX, py = f.y - CY, pu = px * ux + py * uy;
        let len = -pu + Math.sqrt(Math.max(0, pu * pu - (px * px + py * py - ARENA * ARENA))), first = null;
        const hits = [];
        for (const g of al) {
          if (g === f || (S.teams && g.team === f.team)) continue;
          const t = (g.x - f.x) * ux + (g.y - f.y) * uy; if (t <= 0 || t > len + g.r) continue;
          const qx = f.x + ux * t - g.x, qy = f.y + uy * t - g.y, q2 = qx * qx + qy * qy; if (q2 >= g.r * g.r) continue;
          const te = t - Math.sqrt(g.r * g.r - q2); // entry point
          if (p.pierce) hits.push(g); else if (!first || te < first.te) first = { g, te };
        }
        if (first) { len = Math.max(0, first.te); hits.push(first.g); }
        f.lens[k] = len;
        if (S.paint) continue;
        for (const g of hits) {
          g.hp -= dmg; g.hitT = .09; g.lastBy = f.id; seen.add(g.id);
          if (g.sparkT <= 0) { g.sparkT = .06; const ex = f.x + ux * len, ey = f.y + uy * len; burst(S, p.pierce ? g.x : ex, p.pierce ? g.y : ey, 2, f.c, 260, 7, .35); }
        }
      }
      // rising-edge hits (a new enemy got touched by this fighter's beams) for the "hit" trigger
      if (p.stack === 'hit') for (const id of seen) if (!f.touch.has(id)) { f.trig++; if (f.trig % p.every === 0) addBeams(S, p, f, 1); }
      f.touch = seen;
    }
    if (S.paint) return;
    for (const g of al) {
      if (g.hp > 0) continue;
      g.alive = false; g.hp = 0;
      burst(S, g.x, g.y, 80, g.c, 1000, 13, 1.6); burst(S, g.x, g.y, 30, '#ffffff', 700, 8, 1);
      S.rings.push({ x: g.x, y: g.y, t: 0, c: g.c }); S.sfx(13, .4);
      const k = S.f[g.lastBy];
      if (k && k.alive) { k.kills++; if (p.stack === 'kill') { k.absorbed += g.nb; addBeams(S, p, k, g.nb); } }
    }
  },
  step(S, p, h) {
    const al = alive(S), spinM = 1 + p.esc * .35 * Math.max(0, S.t - 12) / 15;
    for (const f of al) {
      f.x += f.vx * h; f.y += f.vy * h;
      if (wallIn(f, CX, CY, ARENA, 1)) {
        S.sfx(1, .05);
        if (p.stack === 'wall' && S.win === null) { f.trig++; if (f.trig % p.every === 0) addBeams(S, p, f, 1); }
      }
      const s = Math.hypot(f.vx, f.vy); if (s > 1e-6) { f.vx *= p.speed / s; f.vy *= p.speed / s; }
      f.a += f.s * p.beamSpin * spinM * h; if (f.a > 1e4 || f.a < -1e4) f.a %= TAU;
      f.hitT = Math.max(0, f.hitT - h); f.sparkT -= h; f.grow = Math.max(0, f.grow - h * 3);
      f.nbF += clamp(f.nb - f.nbF, -h * 6, h * 6);
    }
    collideAll(al, 1); for (const f of al) wallIn(f, CX, CY, ARENA, 1);
    if (p.stack === 'time' && S.win === null && Math.floor((S.t + h) / p.every) > Math.floor(S.t / p.every)) for (const f of al) { f.trig++; addBeams(S, p, f, 1); }
    if (p.stack === 'pickup' && S.win === null) {
      S.pkT -= h;
      if (S.pkT <= 0 && S.pk.length < PK_MAX) {
        S.pkT = .8 + p.every * .45; const a = rnd() * TAU, d = Math.sqrt(rnd()) * (ARENA - 60);
        S.pk.push({ x: CX + Math.cos(a) * d, y: CY + Math.sin(a) * d, t: 0 });
      }
      for (const q of S.pk) q.t += h;
      S.pk = S.pk.filter(q => {
        for (const f of al) if (Math.hypot(f.x - q.x, f.y - q.y) < f.r + PK_R) { f.trig++; addBeams(S, p, f, 1); burst(S, q.x, q.y, 18, '#fff7c0', 500, 8, .6); return false; }
        return true;
      });
    }
    if (S.win === null || sides(S) <= 1) E.fire(S, p, h); else for (const f of al) for (let k = 0; k < f.nb; k++) f.lens[k] = Math.max(0, f.lens[k] - h * 2500);
    if (S.paint && S.win === null && (++S.pStep & 1) === 0) paint(S, p);
    for (const q of S.pops) q.t += h; if (S.pops.length) S.pops = S.pops.filter(q => q.t < 1);
    for (const r of S.rings) r.t += h; if (S.rings.length) S.rings = S.rings.filter(r => r.t < .7);
    if (S.win === null) {
      if (S.paint) {
        if (S.t >= p.paintT) { let b = 0; S.score.forEach((v, i) => { if (v > S.score[b]) b = i; }); S.win = S.f[b]; S.endT = S.t; S.sfx(15, .5); }
      } else if (sides(S) <= 1) { const w = alive(S); S.win = w[0] || S.f[0]; S.endT = S.t; S.sfx(15, .5); }
      else if (S.t > 140) { const w = alive(S).sort((a, b) => b.hp - a.hp); S.win = w[0]; S.endT = S.t; }
    } else {
      S.confT -= h;
      if (S.confT <= 0 && S.parts.length < 2500) {
        S.confT = .1; const cols = [S.win.c, '#ffffff', S.win.c, ...S.f.map(f => f.c)];
        burst(S, CX + rr(-ARENA, ARENA) * .8, CY - ARENA * .75, 10, cols[Math.floor(rnd() * cols.length)], 700, 11, 1.8);
      }
    }
  },
  done: S => S.endT >= 0 && S.t - S.endT > 1.2,
  count(S, p) {
    if (S.win) {
      if (S.paint) return `${cap1(S.win.name[0])}: ${Math.round(S.score[S.win.id] / S.inCells * 100)}% арены`;
      return `Лучей у победителя: ${S.win.nb}`;
    }
    if (S.paint) return `Осталось ${Math.max(0, Math.ceil(p.paintT - S.t))} с`;
    if (S.teams) {
      const a = S.f.filter(f => f.alive && f.team === 0).length, b = S.f.filter(f => f.alive && f.team === 1).length;
      return `${cap1(S.f[0].name[1])} ${a} : ${b} ${cap1(S.f[1].name[1])}`;
    }
    const al = alive(S); return `В строю: ${al.length} · лучей: ${al.reduce((s, f) => s + f.nb, 0)}`;
  },
  winText(S) {
    const w = S.win; if (!w) return '';
    if (S.teams) return S.f[0].name[1] === S.f[1].name[1] ? `Победила команда ${w.team + 1}!` : `Победили ${w.name[1]}!`;
    return S.f.filter(f => f.name[0] === w.name[0]).length > 1 ? 'Есть победитель!' : `Победил ${w.name[0]}!`;
  },
  draw(c, S, p) {
    const L = ARENA * 2.2;
    c.save(); c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.clip();
    if (S.paint) drawPaint(c, S);
    const al = S.f.filter(f => f.alive);
    if (p.sweep && S.win === null) for (const f of al) {
      c.globalAlpha = Math.max(.04, .15 / Math.sqrt(f.nb)); c.fillStyle = f.c; c.beginPath();
      for (let k = 0; k < f.nb; k++) {
        const a = beamAngle(f, k, p), b = a - f.s * .3;
        c.moveTo(f.x, f.y); c.lineTo(f.x + Math.cos(a) * L, f.y + Math.sin(a) * L); c.lineTo(f.x + Math.cos(b) * L, f.y + Math.sin(b) * L); c.closePath();
      }
      c.fill();
    }
    c.lineCap = 'round';
    for (const f of al) {
      c.beginPath();
      for (let k = 0; k < f.nb; k++) { const a = beamAngle(f, k, p), l = f.lens[k]; c.moveTo(f.x, f.y); c.lineTo(f.x + Math.cos(a) * l, f.y + Math.sin(a) * l); }
      const w = clamp(6.5 - f.nb * .18, 2.6, 6.5);
      c.strokeStyle = f.c; c.globalAlpha = .28; c.lineWidth = w * 3.2; c.stroke();
      c.globalAlpha = 1; c.lineWidth = w; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = Math.max(1, w * .3); c.stroke();
    }
    c.restore();
    c.strokeStyle = 'rgba(255,240,200,.85)'; c.lineWidth = 6; c.beginPath(); c.arc(CX, CY, ARENA, 0, TAU); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const q of S.pk) {
      const s = PK_R * (1 + .15 * Math.sin(q.t * 8)) * Math.min(1, q.t * 4);
      c.save(); c.translate(q.x, q.y); c.rotate(q.t * 2); c.fillStyle = '#fff3a0';
      c.globalAlpha = .3; c.beginPath(); c.arc(0, 0, s * 1.7, 0, TAU); c.fill(); c.globalAlpha = 1;
      c.beginPath(); c.moveTo(0, -s); c.lineTo(s, 0); c.lineTo(0, s); c.lineTo(-s, 0); c.closePath(); c.fill();
      c.restore();
      c.fillStyle = '#3a2a00'; c.font = '800 24px Manrope, system-ui, sans-serif'; c.fillText('+', q.x, q.y + 1);
    }
    for (const r of S.rings) { const k = r.t / .7; c.globalAlpha = 1 - k; c.strokeStyle = r.c; c.lineWidth = 10 * (1 - k) + 2; c.beginPath(); c.arc(r.x, r.y, 20 + k * 220, 0, TAU); c.stroke(); }
    c.globalAlpha = 1;
    drawParts(c, S);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const f of al) {
      if (+p.trail) trail(c, f);
      const pulse = S.win === f ? 1 + .14 * Math.sin((S.t - S.endT) * 10) : 1 + f.grow * .25, r = f.r * pulse;
      drawBall(c, { x: f.x, y: f.y, r, c: f.c }, true);
      if (f.hitT > 0) { c.globalAlpha = clamp(f.hitT / .09, 0, 1) * .5; c.fillStyle = '#fff'; c.beginPath(); c.arc(f.x, f.y, r, 0, TAU); c.fill(); c.globalAlpha = 1; }
      if (!S.paint) {
        c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 5; c.beginPath(); c.arc(f.x, f.y, r + 9, 0, TAU); c.stroke();
        const hp = clamp(f.hp / 100, 0, 1); c.strokeStyle = hp > .5 ? '#ffffff' : hp > .25 ? '#ffd24a' : '#ff5a4a';
        c.beginPath(); c.arc(f.x, f.y, r + 9, -Math.PI / 2, -Math.PI / 2 + TAU * hp); c.stroke();
      }
      c.fillStyle = '#10101a'; c.font = `800 ${Math.round(clamp(r * .95, 14, 40))}px Manrope, system-ui, sans-serif`; c.fillText(String(f.nb), f.x, f.y + 1);
    }
    for (const q of S.pops) { c.globalAlpha = 1 - q.t; c.fillStyle = q.c; c.font = '800 40px Manrope, system-ui, sans-serif'; c.fillText(q.txt, q.x, q.y - q.t * 70); }
    c.globalAlpha = 1;
    if (S.win) {
      const k = clamp((S.t - S.endT) * 4, 0, 1), sc = .6 + .4 * (1 - Math.pow(1 - k, 3)) + .04 * Math.sin((S.t - S.endT) * 6), t = E.winText(S);
      c.save(); c.translate(CX, CY + ARENA + 110); c.scale(sc, sc); c.globalAlpha = k;
      c.font = `800 ${t.length > 16 ? 60 : 70}px Unbounded, system-ui, sans-serif`; c.lineWidth = 10; c.strokeStyle = 'rgba(0,0,0,.6)';
      c.strokeText(t, 0, 0); c.fillStyle = S.win.c; c.fillText(t, 0, 0); c.restore(); c.globalAlpha = 1;
    } else if (S.paint) drawBar(c, S);
  },
};

/* ---------- territory painting ---------- */
function paint(S, p) {
  const g = S.grid;
  for (const f of S.f) {
    if (!f.alive) continue;
    for (let k = 0; k < f.nb; k++) {
      const a = beamAngle(f, k, p), ux = Math.cos(a), uy = Math.sin(a), len = f.lens[k], n = Math.ceil(len / (PCELL * .7));
      for (let i = 0; i <= n; i++) {
        const d = len * i / Math.max(1, n), cx = Math.floor((f.x + ux * d - CX + ARENA) / PCELL), cy = Math.floor((f.y + uy * d - CY + ARENA) / PCELL);
        if (cx < 0 || cy < 0 || cx >= PG || cy >= PG) continue;
        const j = cy * PG + cx, o = g[j]; if (o === -2 || o === f.id) continue;
        if (o >= 0) S.score[o]--; g[j] = f.id; S.score[f.id]++; S.pDirty = true;
      }
    }
  }
}
function drawPaint(c, S) {
  if (!S.pc) {
    let cv = null;
    if (typeof document !== 'undefined' && document.createElement) { cv = document.createElement('canvas'); cv.width = PG; cv.height = PG; }
    else if (typeof OffscreenCanvas !== 'undefined') cv = new OffscreenCanvas(PG, PG);
    if (!cv) return; S.pc = cv; S.pcx = cv.getContext('2d'); if (!S.pcx) return; S.pimg = S.pcx.createImageData(PG, PG); S.pDirty = true;
  }
  if (!S.pcx) return;
  if (S.pDirty) {
    const d = S.pimg.data, g = S.grid;
    for (let i = 0; i < g.length; i++) { const o = g[i], j = i * 4; if (o < 0) { d[j + 3] = 0; continue; } const rgb = S.f[o].rgb; d[j] = rgb[0]; d[j + 1] = rgb[1]; d[j + 2] = rgb[2]; d[j + 3] = 255; }
    S.pcx.putImageData(S.pimg, 0, 0); S.pDirty = false;
  }
  c.globalAlpha = .45; c.imageSmoothingEnabled = true; c.drawImage(S.pc, CX - ARENA, CY - ARENA, ARENA * 2, ARENA * 2); c.globalAlpha = 1;
}
function drawBar(c, S) { // stacked share bar under the arena
  const x0 = CX - 400, w = 800, y = CY + ARENA + 60; let x = x0;
  c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x0, y, w, 30);
  const order = S.f.map((f, i) => i).sort((a, b) => S.score[b] - S.score[a]);
  for (const i of order) { const ww = w * S.score[i] / S.inCells; c.fillStyle = S.f[i].c; c.fillRect(x, y, ww, 30); x += ww; }
  const b = order[0], pc = Math.round(S.score[b] / S.inCells * 100);
  c.font = '700 44px Manrope, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = S.f[b].c;
  c.lineWidth = 8; c.strokeStyle = 'rgba(0,0,0,.7)'; c.strokeText(`Лидер: ${S.f[b].name[0]} — ${pc}%`, CX, y + 80);
  c.fillText(`Лидер: ${S.f[b].name[0]} — ${pc}%`, CX, y + 80);
}

/* ---------- randomize: complete, varied, watchable params for a card ---------- */
E.randomize = (card, rng) => {
  const R = (a, b, s = 1) => Math.round((a + (b - a) * rng()) / s) * s, pick = a => a[Math.floor(rng() * a.length)];
  const d = card.def, mode = d.mode, p = { ...d };
  p.n = mode === 'teams' ? pick([4, 6]) : mode === 'paint' ? R(2, 5) : R(3, 6);
  p.fR = R(22, 40); p.speed = R(300, 750, 10); p.beamSpin = R(.6, 2, .05);
  p.layout = pick(['fan', 'fan', 'even', 'random']); p.fan = R(2.5, 9, .5);
  p.pierce = rng() < .4; p.sweep = rng() < .7;
  p.palette = mode === 'teams' ? pick(['rainbow', 'ice', 'candy']) : pick(['rainbow', 'rainbow', 'candy', 'sunset', 'ice']);
  if (mode === 'paint') {
    p.stack = pick(['wall', 'time', 'pickup']); p.beams0 = R(1, 3); p.cap = R(8, 24); p.paintT = R(20, 40);
    p.every = p.stack === 'time' ? R(2, 4) : p.stack === 'wall' ? R(1, 2) : R(1, 3);
  } else {
    p.stack = card.id === 'lasersabsorb' ? 'kill' : card.id === 'lasersloot' ? 'pickup' : pick(['wall', 'wall', 'hit', 'time', 'pickup']);
    p.beams0 = p.stack === 'kill' ? R(2, 4) : R(1, 2); p.cap = R(12, 24);
    p.every = { wall: R(1, 2), hit: R(1, 3), time: R(2, 4), pickup: R(1, 3), kill: 1 }[p.stack];
    p.dps = Math.max(2, Math.round(d.dps * (p.pierce === d.pierce ? 1 : p.pierce ? .75 : 1.3) * R(.85, 1.15, .05)));
    p.esc = R(.7, 1.5, .1);
  }
  p.trail = pick(['0', '0', '10']);
  return p;
};

const base = { mode: 'ffa', n: 3, fR: 30, speed: 450, beamSpin: 1.2, dps: 7, beams0: 1, stack: 'wall', every: 1, cap: 24, layout: 'fan', fan: 4,
  pierce: false, esc: 1, paintT: 30, sweep: true, palette: 'rainbow', trail: '0' };
Z.register('lasers', E, [
  { id: 'lasers', title: 'Каждый удар о стену — новый лазер', name: 'Лазерная битва', desc: 'Шарики с вращающимися лазерами: за каждый удар о стену лучей становится больше — веер растёт. Остаётся только один.',
    def: { ...base } },
  { id: 'lasersabsorb', title: 'Победитель забирает все лучи', name: 'Лазеры: поглощение', desc: 'Шесть бойцов. Кто убил — забирает все лучи жертвы. К финалу у лидера целая звезда лазеров.',
    def: { ...base, n: 6, fR: 28, speed: 420, beams0: 2, stack: 'kill', layout: 'even', dps: 12, beamSpin: 1, esc: 1.2 } },
  { id: 'lasersteams', title: 'Красные против синих', name: 'Лазеры: команды', desc: 'Две команды по три шарика, лучи проходят сквозь своих и пробивают врагов. Бонусы на арене добавляют лучи.',
    def: { ...base, mode: 'teams', n: 6, fR: 28, speed: 420, beams0: 1, stack: 'pickup', every: 2, layout: 'fan', fan: 6, pierce: true, dps: 6, esc: 1 } },
  { id: 'laserspaint', title: 'Чей цвет захватит арену?', name: 'Лазеры: захват', desc: 'Лучи закрашивают пол арены цветом бойца. Через 30 секунд побеждает тот, у кого больше площади.',
    def: { ...base, mode: 'paint', n: 4, fR: 26, speed: 380, beams0: 2, stack: 'time', every: 3, cap: 16, layout: 'fan', fan: 5, beamSpin: 1.4, paintT: 30, sweep: false } },
  { id: 'lasersloot', title: 'Собирай лучи — стреляй больше', name: 'Лазеры: бонусы', desc: 'На арене появляются бонусы: каждый даёт бойцу ещё один луч в случайную сторону.',
    def: { ...base, n: 4, fR: 30, speed: 520, stack: 'pickup', every: 1, layout: 'random', dps: 8, beamSpin: .9 } },
]);
})(globalThis.Z);
