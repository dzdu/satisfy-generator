/* grow: rendering. */
import { CX, CY, H, TAU, W, clamp, drawParts, pal, trail } from '../../core/index.js';
import { colOf } from './balls.js';

export default {
  draw(c, S, p) {
    const box = S.box,
      ph = S.phase,
      t = S.t,
      jam = ph === 'jam' ? clamp(S.pt / p.jamT, 0, 1) : 0;
    const prog = ph === 'grow' ? clamp(S.phi / S.phiT, 0, 1) : 1;
    // container
    const showBox = !(ph === 'out' && p.collapse !== 'fall') && S.k > 0.01;
    let tx = 0,
      ty = 0;
    if (jam > 0) {
      const a = 1.5 + 7 * jam * jam;
      tx = Math.sin(t * 61) * a;
      ty = Math.cos(t * 47) * a;
    }
    if (showBox) {
      const wob = p.collapse === 'pop' ? (ph === 'jam' ? 5 + 22 * jam : ph === 'col' ? 34 : 2 + 4 * prog) : 0;
      const path = () => {
        c.beginPath();
        for (let i = 0; i < box.N; i++) {
          let x = box.pts[i * 2],
            y = box.pts[i * 2 + 1];
          if (wob) {
            const a = (i / box.N) * TAU,
              m = 1 + (wob / box.maxR) * (Math.sin(a * 5 + t * 7) * 0.6 + Math.sin(a * 3 - t * 5) * 0.4);
            x *= m;
            y *= m;
          }
          if (i) c.lineTo(x, y);
          else c.moveTo(x, y);
        }
        c.closePath();
      };
      const halves =
        p.collapse === 'fall' && (ph === 'out' || ph === 'col')
          ? [
              [-1, -W, CX],
              [1, CX, 2 * W],
            ]
          : [[0]];
      for (const hv of halves) {
        c.save();
        if (hv[0]) {
          c.beginPath();
          c.rect(hv[1], -H, hv[2] - hv[1], 3 * H);
          c.clip();
          const px = CX + hv[0] * box.maxR * 0.78,
            py = CY - box.maxR * 0.72; // doors hinged at the top corners swing open
          c.translate(px + hv[0] * S.split * 0.15, py);
          c.rotate(-hv[0] * Math.min(1.9, S.split / 700));
          c.translate(-px, -py);
        }
        c.translate(CX + tx, CY + ty);
        c.scale(S.k, S.k);
        path();
        c.fillStyle = `rgba(255,255,255,${0.035 + 0.05 * jam})`;
        c.fill();
        c.lineJoin = 'round';
        const hot = jam > 0 ? 0.5 + 0.5 * S.pulse : S.pulse * 0.4;
        c.strokeStyle = '#ffffff';
        c.globalAlpha = 0.1 + 0.12 * hot;
        c.lineWidth = 26;
        c.stroke();
        c.globalAlpha = 0.55 + 0.4 * hot;
        c.lineWidth = 5 + 3 * hot;
        c.stroke();
        c.globalAlpha = 1;
        if (p.ring && (ph === 'grow' || ph === 'jam')) {
          const L = box.per * (wob ? 1.03 : 1);
          c.setLineDash([L * prog + 0.01, L * 3]);
          c.lineDashOffset = 0;
          c.lineCap = 'round';
          c.strokeStyle = pal(p.palette, 0.15 + 0.7 * prog);
          c.lineWidth = 10 + 4 * hot;
          c.stroke();
          c.setLineDash([]);
        }
        c.restore();
      }
      if (ph === 'col' && p.collapse === 'shatter') {
        // cracks spreading from the centre
        c.strokeStyle = '#ffffff';
        c.lineWidth = 3;
        c.globalAlpha = 0.9;
        c.beginPath();
        const n = 9,
          u = clamp(S.pt / 0.18, 0, 1);
        for (let i = 0; i < n; i++) {
          const a = (i * TAU) / n + 0.3,
            R = box.maxR * u;
          c.moveTo(CX, CY);
          c.lineTo(CX + Math.cos(a + 0.15) * R * 0.5, CY + Math.sin(a + 0.15) * R * 0.5);
          c.lineTo(CX + Math.cos(a) * R, CY + Math.sin(a) * R);
        }
        c.stroke();
        c.globalAlpha = 1;
      }
      if (ph === 'col' && p.collapse === 'fall') {
        c.globalAlpha = 1 - S.pt / 0.22;
        c.fillStyle = '#fff';
        c.fillRect(CX - 3, CY - box.maxR - 40, 6, box.maxR * 2 + 80);
        c.globalAlpha = 1;
      }
    }
    // glass shards
    if (S.shards.length) {
      c.strokeStyle = '#e8f6ff';
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.lineWidth = 7;
      for (const s of S.shards) {
        c.save();
        c.translate(s.x, s.y);
        c.rotate(s.a);
        c.globalAlpha = clamp(s.l, 0, 1);
        c.beginPath();
        for (let k = 0; k < s.pts.length; k += 2) {
          if (k) c.lineTo(s.pts[k], s.pts[k + 1]);
          else c.moveTo(s.pts[k], s.pts[k + 1]);
        }
        c.stroke();
        c.restore();
      }
      c.globalAlpha = 1;
    }
    // balls
    const B = S.balls;
    if (ph === 'out' && +p.trail)
      for (const b of B) {
        b.tc = colOf(S, p, b);
        trail(c, b);
      }
    const wob = jam > 0 ? 0.015 + 0.055 * jam * jam : 0,
      squeeze = ph === 'col' && p.collapse !== 'implode' ? 0.04 : 0;
    for (const b of B) {
      let r = b.r;
      if (wob) r *= 1 + wob * Math.sin(t * 38 + b.ph * 3);
      if (squeeze) r *= 1 + squeeze;
      r = Math.max(1, r - 1.2);
      c.fillStyle = colOf(S, p, b);
      c.beginPath();
      c.arc(b.x, b.y, r, 0, TAU);
      c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,.42)';
    c.beginPath();
    for (const b of B) {
      const r = b.r * 0.3;
      if (r < 1.2) continue;
      const x = b.x - b.r * 0.32,
        y = b.y - b.r * 0.32;
      c.moveTo(x + r, y);
      c.arc(x, y, r, 0, TAU);
    }
    c.fill();
    if (jam > 0) {
      // pressure sheen on the pack, pulsing with the heartbeat
      c.globalAlpha = 0.2 * jam * S.pulse;
      c.fillStyle = '#fff';
      c.beginPath();
      for (const b of B) {
        c.moveTo(b.x + b.r, b.y);
        c.arc(b.x, b.y, b.r, 0, TAU);
      }
      c.fill();
      c.globalAlpha = 1;
    }
    drawParts(c, S);
    for (const q of S.rings) {
      if (q.t < 0) continue;
      const k = q.t / 1.1;
      c.globalAlpha = (1 - k) * 0.85;
      c.strokeStyle = q.c;
      c.lineWidth = 30 * (1 - k) + 2;
      c.beginPath();
      c.arc(q.x, q.y, 30 + q.t * q.sp, 0, TAU);
      c.stroke();
    }
    c.globalAlpha = 1;
    if (S.flash > 0) {
      c.globalAlpha = S.flash * 0.28;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, W, H);
      c.globalAlpha = 1;
    }
  },
};
