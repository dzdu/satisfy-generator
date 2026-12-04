/* glass: drawing helpers for coins and the glass sheet. */
import { CX, CY, TAU, clamp } from '../../core/index.js';
import { AR, COIN, COINC } from './helpers.js';

/* ---------- drawing ---------- */
export function drawCoin(c, cn) {
  const R = COIN * (1 + cn.f * 0.28);
  c.globalAlpha = 0.3 + cn.f * 0.4;
  c.fillStyle = '#ffe36a';
  c.beginPath();
  c.arc(cn.x, cn.y, R + 9, 0, TAU);
  c.fill();
  c.globalAlpha = 1;
  c.fillStyle = COINC[cn.m] || '#eee';
  c.beginPath();
  c.arc(cn.x, cn.y, R, 0, TAU);
  c.fill();
  c.strokeStyle = '#e9c13f';
  c.lineWidth = 5;
  c.stroke();
  c.strokeStyle = 'rgba(255,248,200,.8)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(cn.x, cn.y, R - 5, 0, TAU);
  c.stroke();
  c.fillStyle = '#23222b';
  c.font = `800 ${Math.round(R * 0.78)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('x' + cn.m, cn.x, cn.y + 1);
}
export function strokeLines(g, lines) {
  g.beginPath();
  for (const L of lines) {
    g.moveTo(L[0][0], L[0][1]);
    for (let i = 1; i < L.length; i++) g.lineTo(L[i][0], L[i][1]);
  }
  g.stroke();
}
export function polyPath(g, P) {
  g.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) g.lineTo(P[i][0], P[i][1]);
  g.closePath();
}
export function baseGlass(g, S) {
  g.save();
  g.beginPath();
  g.arc(CX, CY, AR, 0, TAU);
  g.clip();
  g.beginPath();
  for (const P of S.gpolys) polyPath(g, P);
  const gr = g.createLinearGradient(CX - AR, CY - AR, CX + AR, CY + AR);
  gr.addColorStop(0, 'rgba(66,128,200,.7)');
  gr.addColorStop(0.5, 'rgba(50,108,178,.66)');
  gr.addColorStop(1, 'rgba(60,120,192,.7)');
  g.fillStyle = gr;
  g.fill('evenodd');
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = 'rgba(235,248,255,.9)';
  g.lineWidth = 2.5;
  g.lineJoin = 'miter';
  g.beginPath();
  for (const P of S.gpolys) polyPath(g, P);
  g.stroke();
  g.restore();
}
export function applyOp(g, o) {
  g.save();
  g.beginPath();
  g.arc(CX, CY, AR, 0, TAU);
  g.clip();
  if (o.t === 'chunk') {
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    polyPath(g, o.poly);
    g.fill();
    g.globalCompositeOperation = 'source-atop'; // the new fracture edge, only where glass remains
    g.strokeStyle = 'rgba(235,248,255,.95)';
    g.lineWidth = 3;
    g.lineJoin = 'miter';
    g.beginPath();
    polyPath(g, o.poly);
    g.stroke();
  }
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = 'rgba(235,248,255,.5)';
  g.lineWidth = 1.1;
  strokeLines(g, o.cr);
  g.restore();
}
export function drawGlass(c, S) {
  if (S.gcv === undefined) {
    // offscreen cache, updated only when the glass changes (guarded for Node)
    S.gcv = null;
    try {
      if (typeof document !== 'undefined' && document.createElement) {
        S.gcv = document.createElement('canvas');
        S.gcv.width = AR * 2 + 8;
        S.gcv.height = AR * 2 + 8;
      } else if (typeof OffscreenCanvas !== 'undefined') S.gcv = new OffscreenCanvas(AR * 2 + 8, AR * 2 + 8);
      S.gcx = S.gcv && S.gcv.getContext('2d');
    } catch (e) {
      S.gcv = null;
    }
    if (!S.gcx) {
      S.gcv = null;
      return;
    }
    S.gcx.translate(-(CX - AR - 4), -(CY - AR - 4));
    baseGlass(S.gcx, S);
    S.gdone = 0;
  }
  if (!S.gcv) return;
  while (S.gdone < S.gops.length) applyOp(S.gcx, S.gops[S.gdone++]);
  const a = S.fin ? clamp(1 - (S.t - S.fin) / 0.15, 0, 1) : 1;
  if (a > 0) {
    c.globalAlpha = a;
    c.drawImage(S.gcv, CX - AR - 4, CY - AR - 4);
    c.globalAlpha = 1;
  }
}
