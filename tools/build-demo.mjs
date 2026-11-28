// Generates compositions/e-demo.html from the real recordings' marks (cursor targets, click times, glides).
//   node tools/build-demo.mjs
// Web planes: cursor is baked into the recording; the camera (zoom/pan) is driven from the recorded targets.
// POS planes: the pointer is redrawn from the recorded glides so it looks identical to the web one.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/videos/raw/demo-session.marks.json')));
const posj = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/videos/raw/pos-session.marks.json')));
const WOFF = 0.1; // web: video time = mark time + 0.1 s
const M = (n) => { const m = web.find(x => x.name === n); if (!m) throw new Error('mark ' + n); return { t: m.t / 1000 + WOFF, x: m.x, y: m.y, box: m.box }; };
const pv = (mms) => 0.988 * (mms / 1000) + 0.30; // POS: video time from mark time (ms)

// ---------- geometry ----------
const WS = 0.8, WBAR = 45, FW_L = 192, FW_T = 80;               // web frame: 1920x(45+1080) native, drawn at 0.8
const PS = 0.9, PBAR = 40, FP_L = 352, FP_T = 100;              // POS frame: 1350x(40+890) native, drawn at 0.9
const webXY = (vx, vy) => [FW_L + vx * WS, FW_T + (WBAR + vy) * WS];
const posXY = (px, py) => [FP_L + px * PS, FP_T + (PBAR + py) * PS];

// ---------- planes (src = seconds in the cut file's source recording; file = cut file) ----------
const r2 = (x) => Math.round(x * 1000) / 1000;
const SEG = [
  { id: 'w1', k: 'web', ss: 3.0, dur: 6.6, pad: 0.6, rate: 1, start: 0 },
  { id: 'w2', k: 'web', ss: 15.9, dur: 11.1, pad: 0.9, rate: 1.2, start: 6.45 },
  { id: 'w3a', k: 'web', ss: 31.5, dur: 3.3, pad: 0, rate: 1, start: 15.65 },
  { id: 'w3b', k: 'web', ss: 39.3, dur: 6.7, pad: 0, rate: 1, start: 18.95 },
  { id: 'w3c', k: 'web', ss: 49.9, dur: 2.8, pad: 1.0, rate: 1, start: 25.65 },
  { id: 'w4a', k: 'web', ss: 56.3, dur: 4.9, pad: 0, rate: 1, start: 28.4 },
  { id: 'w4b', k: 'web', ss: 61.2, dur: 8.75, pad: 0.9, rate: 1.15, start: 33.3 },
  { id: 'w5a', k: 'web', ss: 75.0, dur: 6.0, pad: 0, rate: 1, start: 41.35 },
  { id: 'w5b', k: 'web', ss: 81.7, dur: 2.5, pad: 0.5, rate: 1, start: 47.35 },
  { id: 'w6', k: 'web', ss: 87.9, dur: 6.7, pad: 1.0, rate: 1, start: 49.88 },
  { id: 'p1', k: 'pos', ss: 1.8, dur: 14.3, pad: 0, rate: 1.8, start: 56.75 },
  { id: 'p2', k: 'pos', ss: 16.1, dur: 15.9, pad: 0, rate: 1.5 },
  { id: 'p3', k: 'pos', ss: 32.0, dur: 14.5, pad: 1.0, rate: 1.4 },
];
// ---------- retime to the voice-over (audios/limpios): each module lasts as long as its narration ----------
// old module start/end -> new module start/end (scene seconds); segments keep their proportions inside a module
const WARP = {
  login: { ids: ['w1'], o0: 0, o1: 6.45, n0: 0, n1: 8.659 },
  panel: { ids: ['w2'], o0: 6.45, o1: 15.65, n0: 8.659, n1: 18.099 },
  stats: { ids: ['w3a', 'w3b', 'w3c'], o0: 15.65, o1: 28.4, n0: 18.099, n1: 29.239 },
  ventas: { ids: ['w4a', 'w4b'], o0: 28.4, o1: 41.35, n0: 29.239, n1: 40.8 },
  ordenes: { ids: ['w5a', 'w5b'], o0: 41.35, o1: 49.88, n0: 40.8, n1: 48.095 },
  prod: { ids: ['w6'], o0: 49.88, o1: 56.75, n0: 48.095, n1: 54.526 },
};
for (const g of Object.values(WARP)) {
  const k = (g.n1 - g.n0) / (g.o1 - g.o0);
  for (const id of g.ids) { const s = SEG.find(x => x.id === id); s.start = g.n0 + (s.start - g.o0) * k; s.rate = s.rate / k; }
}
{ const p1 = SEG.find(x => x.id === 'p1'); p1.start = 54.526; p1.rate = 1.667; SEG.find(x => x.id === 'p2').rate = 1.9; SEG.find(x => x.id === 'p3').rate = 1.8; }
SEG.forEach((s, i) => { s.play = (s.dur + s.pad) / s.rate; if (s.start === undefined) s.start = SEG[i - 1].start + SEG[i - 1].dur / SEG[i - 1].rate; s.end = s.start + s.play; });
const S = Object.fromEntries(SEG.map(s => [s.id, s]));
const ts = (id, src) => r2(S[id].start + (src - S[id].ss) / S[id].rate); // scene time of a source second
const DUR = r2(S.p3.start + S.p3.dur / S.p3.rate + 0.6);

// ---------- camera ----------
const moves = []; // {t,d,fx,fy,z,type,ty0,tx0}
const ZMAX = 1.55;
const cam = (id, srcT, type, vx, vy, z, dSrc, T) => { T = T || (((vx < 300 && type === 'web') || (vx < 420 && type === 'pos')) ? [740, 540] : [960, 540]); moves.push({ t: ts(id, srcT), d: r2(dSrc / S[id].rate), type, vx, vy, z: z > 1.95 ? z : Math.min(z, ZMAX), T }); };
const camAt = (t, type, vx, vy, z, d, T = [960, 540]) => { moves.push({ t: r2(t), d, type, vx, vy, z, T }); };

// -- w1 login
cam('w1', 3.35, 'web', 960, 740, 1.5, 1.3);
cam('w1', 8.15, 'web', 960, 806, 2.0, 0.95);
// -- w2 panel
{ const k1 = M('dash:kpi-ventas'), k2 = M('dash:kpi-ordenes'), k3 = M('dash:bajo-stock'), k4 = M('dash:top'), n = M('stats:nav');
  cam('w2', 16.45, 'web', 800, 330, 1.5, 1.25); cam('w2', 18.95, 'web', 760, 440, 1.5, 1.1);
  cam('w2', 21.0, 'web', 560, 740, 1.45, 1.2); cam('w2', 23.55, 'web', 1330, 330, 1.4, 1.2);
  cam('w2', 25.85, 'web', 220, 240, 1.35, 1.0); }
// -- w3a stats dates
{ const a = M('stats:date-from:click'), b = M('stats:date-to:click'); cam('w3a', 31.6, 'web', (a.x + b.x) / 2 + 40, a.y + 60, 1.5, 1.0); }
// -- w3b stats
cam('w3b', 39.45, 'web', 640, 340, 1.5, 1.1); cam('w3b', 41.9, 'web', 700, 610, 1.4, 1.2); cam('w3b', 44.55, 'web', 560, 500, 1.5, 0.95);
// -- w3c mermas + nav
cam('w3c', 50.05, 'web', 900, 620, 1.2, 1.2); cam('w3c', 51.55, 'web', 230, 320, 1.4, 1.0);
// -- w4a ventas date
{ const d = M('ventas:date:click'); cam('w4a', 56.35, 'web', d.x + 120, d.y + 60, 1.6, 1.0); cam('w4a', 58.6, 'web', 1000, 560, 1.2, 1.5); }
// -- w4b ventas detail
cam('w4b', 61.25, 'web', 1250, 580, 1.45, 1.0); cam('w4b', 62.7, 'web', 960, 520, 1.45, 1.0);
cam('w4b', 66.9, 'web', 1250, 160, 1.7, 0.9); cam('w4b', 68.95, 'web', 230, 360, 1.4, 0.9);
// -- w5a ordenes
cam('w5a', 75.05, 'web', 800, 420, 1.5, 1.0); cam('w5a', 76.9, 'web', 960, 520, 1.4, 1.0);
// -- w5b
cam('w5b', 81.75, 'web', 1250, 260, 1.7, 0.7); cam('w5b', 82.95, 'web', 230, 250, 1.4, 0.95);
// -- w6 productos
cam('w6', 87.95, 'web', 1100, 320, 1.6, 1.0); cam('w6', 90.6, 'web', 960, 620, 1.15, 1.2);
// -- POS (coordinates are POS native px)
cam('p1', 2.2, 'pos', 675, 450, 1.5, 1.0); cam('p1', 2.95, 'pos', 675, 450, 1.15, 0.7);
cam('p1', 7.3, 'pos', 675, 450, 1.55, 1.0); cam('p1', 9.1, 'pos', 560, 450, 1.35, 1.0);
cam('p2', 16.5, 'pos', 675, 450, 1.0, 0.6); cam('p2', 18.4, 'pos', 300, 120, 1.7, 1.0);
cam('p2', 22.8, 'pos', 560, 430, 1.3, 1.0); cam('p2', 29.0, 'pos', 200, 440, 1.6, 1.0);
cam('p3', 32.05, 'pos', 130, 300, 1.5, 0.7); cam('p3', 36.0, 'pos', 600, 300, 1.15, 1.2);
cam('p3', 38.5, 'pos', 520, 230, 1.4, 1.0); cam('p3', 41.4, 'pos', 1150, 330, 1.5, 1.0); cam('p3', 46.5, 'pos', 700, 420, 1.1, 1.2);

// ---------- transition times (scene seconds), derived from the planes ----------
const tT1 = ts('w1', M('login:submit:click').t);
const tT2 = ts('w2', M('stats:nav').t) + 0.1;
const tT3 = S.w4a.start;
const tT4 = ts('w4b', M('ordenes:nav').t) + 0.12;
const tT5 = ts('w5b', M('productos:nav').t) + 0.08;
const tT6 = r2(S.w6.start + S.w6.dur / S.w6.rate - 0.25);
// ---------- ground / modules ----------
const NIGHT = '#0B1F2A';
const MOD = [
  { id: 'login', t0: 0.5, t1: tT1 + 0.2, ground: '#F26B3A', chip: '01 · Acceso', cap: 'Inicio de sesión con usuario y contraseña', k: 'web' },
  { id: 'panel', t0: tT1 + 0.7, t1: tT2, ground: '#2EC4B6', chip: '02 · Panel', cap: 'Resumen operativo: ventas del día, órdenes y bajo stock', k: 'web' },
  { id: 'stats', t0: tT2 + 0.5, t1: tT3 + 0.1, ground: '#7A4FD6', chip: '03 · Estadísticas', cap: 'Ventas y mermas por rango de fechas', k: 'web' },
  { id: 'ventas', t0: tT3 + 0.6, t1: tT4, ground: '#F5B642', chip: '04 · Ventas', cap: 'Historial por fecha y detalle de cada venta', k: 'web' },
  { id: 'ordenes', t0: tT4 + 0.9, t1: tT5, ground: '#8EC9D6', chip: '05 · Órdenes', cap: 'Encargos con estado y detalle', k: 'web' },
  { id: 'prod', t0: tT5 + 0.6, t1: tT6, ground: '#D6F26B', chip: '06 · Productos', cap: 'Catálogo con stock y precio, con búsqueda', k: 'web' },
  { id: 'pos1', t0: S.p1.start + 0.7, t1: S.p2.start, ground: NIGHT, chip: '07 · Punto de venta', cap: 'Aplicación de escritorio: acceso con usuario y PIN', k: 'pos' },
  { id: 'pos2', t0: S.p2.start + 0.2, t1: S.p3.start, ground: NIGHT, chip: '07 · Punto de venta', cap: 'Catálogo táctil con categorías y stock', k: 'pos' },
  { id: 'pos3', t0: S.p3.start + 0.2, t1: DUR - 0.5, ground: NIGHT, chip: '07 · Punto de venta', cap: 'Historial de ventas del día, sincronizadas', k: 'pos' },
].map(m => ({ ...m, t0: r2(m.t0), t1: r2(m.t1) }));
const floods = [
  [tT1 - 0.0, 0.6, '#F26B3A', '#2EC4B6'], [tT2, 0.45, '#2EC4B6', '#7A4FD6'], [tT3, 0.6, '#7A4FD6', '#F5B642'],
  [tT4, 0.55, '#F5B642', '#8EC9D6'], [tT5, 0.5, '#8EC9D6', '#D6F26B'], [tT6, 0.7, '#D6F26B', NIGHT],
].map(f => [r2(f[0]), f[1], f[2], f[3]]);

// ---------- POS pointer from recorded glides ----------
const G = posj.glides; const CLICKS = posj.marks.filter(m => m.name.endsWith(':click')).map(m => m.t);
['pos:chip-reposteria', 'pos:chip-pan-simple', 'hist:row3', 'hist:row1b'].forEach(n => { const m = posj.marks.find(x => x.name === n); if (m) CLICKS.push(m.t + 40); });
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const ptr = (m) => { // pointer position (POS px) at mark-time m (ms)
  let cur = [720, 450];
  for (const g of G) {
    if (m < g.t) break;
    if (m >= g.t + g.dur) { cur = [g.x1, g.y1]; continue; }
    const e = ease((m - g.t) / g.dur), dx = g.x1 - g.x0, dy = g.y1 - g.y0, dist = Math.hypot(dx, dy) || 1, u = 1 - e;
    const bx = g.x0 + dx / 2 - (dy / dist) * dist * 0.07 * g.flip, by = g.y0 + dy / 2 + (dx / dist) * dist * 0.07 * g.flip;
    return [u * u * g.x0 + 2 * u * e * bx + e * e * g.x1, u * u * g.y0 + 2 * u * e * by + e * e * g.y1];
  }
  return cur;
};
const sceneToMark = (tt) => { // scene time -> POS mark time in ms
  let v;
  if (tt < S.p2.start) v = S.p1.ss + (tt - S.p1.start) * S.p1.rate;
  else if (tt < S.p3.start) v = S.p2.ss + (tt - S.p2.start) * S.p2.rate;
  else v = S.p3.ss + (tt - S.p3.start) * S.p3.rate;
  return ((v - 0.30) / 0.988) * 1000;
};
const clickScene = (mms) => { const v = pv(mms); for (const id of ['p1', 'p2', 'p3']) { const s = S[id]; if (v >= s.ss && v < s.ss + s.dur) return s.start + (v - s.ss) / s.rate; } return null; };

// ---------- HTML ----------
const vid = (s) => `<div class="seg" id="e-sg-${s.id}"><video id="e-v-${s.id}" class="clip" src="assets/videos/seg/${s.id}.mp4" data-start="${r2(s.start)}" data-duration="${r2(s.play)}" data-media-start="0"${s.rate !== 1 ? ` data-playback-rate="${s.rate}"` : ''} muted playsinline></video></div>`;
const html = `<template>
  <style>
    #root { --night:#0B1F2A; --cream:#FFF3DF; --coral:#F26B3A; --gold:#F5B642; --aqua:#2EC4B6; --violet:#7A4FD6; --sky:#8EC9D6; --lime:#D6F26B;
      position:absolute; inset:0; overflow:hidden; background:#0B1F2A; font-family:"Inter",sans-serif; color:var(--cream); }
    #e-ground { position:absolute; inset:0; background:#0B1F2A; overflow:hidden; }
    #e-dots { position:absolute; inset:0; background-image:radial-gradient(rgba(255,255,255,0.22) 2.2px, transparent 2.4px); background-size:44px 44px; opacity:0.55; }
    .e-blob { position:absolute; border-radius:50%; }
    #e-b1 { left:1180px; top:-380px; width:1100px; height:1100px; background:rgba(255,255,255,0.13); }
    #e-b2 { left:-420px; top:560px; width:900px; height:900px; background:rgba(11,31,42,0.14); }
    #e-b3 { left:1500px; top:760px; width:560px; height:560px; border:34px solid rgba(255,255,255,0.18); }
    #e-cam { position:absolute; inset:0; }
    .frame { position:absolute; left:0; top:0; border-radius:26px; overflow:hidden; background:var(--cream); box-shadow:0 50px 90px rgba(11,31,42,0.45), 0 12px 24px rgba(11,31,42,0.3); transform-origin:0 0; }
    #e-fw { left:${FW_L}px; top:${FW_T}px; width:${1920 * WS}px; height:${(WBAR + 1080) * WS}px; }
    #e-fp { left:${FP_L}px; top:${FP_T}px; width:${1350 * PS}px; height:${(PBAR + 890) * PS}px; opacity:0; }
    .scaler { position:absolute; left:0; top:0; transform-origin:0 0; }
    #e-fw .scaler { width:1920px; height:${WBAR + 1080}px; transform:scale(${WS}); }
    #e-fp .scaler { width:1350px; height:${PBAR + 890}px; transform:scale(${PS}); }
    .bar { position:absolute; left:0; top:0; right:0; background:#F6EBD8; display:flex; align-items:center; gap:14px; padding:0 22px; box-sizing:border-box; }
    #e-fw .bar { height:${WBAR}px; } #e-fp .bar { height:${PBAR}px; background:#16303C; color:var(--cream); }
    .dot { width:15px; height:15px; border-radius:50%; } .d1 { background:#F26B3A; } .d2 { background:#F5B642; } .d3 { background:#2EC4B6; }
    .url { margin-left:20px; flex:0 0 auto; padding:5px 20px; border-radius:20px; background:rgba(11,31,42,0.08); font-size:20px; font-weight:500; color:#3A4B57; }
    #e-fp .url { background:rgba(255,255,255,0.1); color:var(--cream); }
    .screen { position:absolute; left:0; overflow:hidden; background:#fff; }
    #e-fw .screen { top:${WBAR}px; width:1920px; height:1080px; } #e-fp .screen { top:${PBAR}px; width:1350px; height:890px; background:#D5822D; }
    .seg { position:absolute; left:0; top:0; width:100%; height:100%; }
    .seg video { position:absolute; left:0; top:0; width:100%; height:100%; object-fit:fill; }
    #e-zoom { position:absolute; left:0; top:0; width:1920px; height:1080px; background:#009865; opacity:0; }
    #e-pcur { position:absolute; left:0; top:0; z-index:20; opacity:0; filter:drop-shadow(0 5px 9px rgba(11,31,42,0.45)); }
    #e-ui { position:absolute; inset:0; pointer-events:none; }
    .chip { position:absolute; left:${FW_L}px; top:24px; height:44px; padding:0 22px 0 18px; border-radius:22px; background:rgba(11,31,42,0.9); color:var(--cream); font-family:"Outfit",sans-serif; font-weight:700; font-size:24px; letter-spacing:0.08em; text-transform:uppercase; display:flex; align-items:center; gap:12px; opacity:0; }
    .chip i { width:14px; height:14px; border-radius:50%; display:block; }
    .cap { position:absolute; left:${FW_L}px; top:${FW_T + (WBAR + 1080) * WS + 14}px; font-family:"Outfit",sans-serif; font-weight:700; font-size:33px; letter-spacing:-0.005em; opacity:0; white-space:nowrap; background:rgba(11,31,42,0.92); color:var(--cream); padding:11px 30px 13px; border-radius:30px; box-shadow:0 10px 24px rgba(11,31,42,0.35); }
    .cap.pos, .chip.pos { left:${FP_L}px; }
    .cap.pos { top:${FP_T + (PBAR + 890) * PS + 16}px; }
    .cap .w { display:inline-block; }
    #e-note { position:absolute; right:60px; top:34px; font-size:20px; font-weight:600; letter-spacing:0.04em; opacity:0; color:var(--night); background:rgba(255,243,223,0.92); padding:8px 18px; border-radius:20px; }
    #e-dip { position:absolute; inset:0; background:#0B1F2A; opacity:0; pointer-events:none; z-index:30; }
  </style>
  <div id="root" data-composition-id="e" data-width="1920" data-height="1080">
    <div id="e-world" style="position:absolute; inset:0;">
      <div id="e-ground"><div id="e-dots"></div><div class="e-blob" id="e-b1"></div><div class="e-blob" id="e-b2"></div><div class="e-blob" id="e-b3"></div></div>
      <div id="e-cam" data-layout-allow-overflow>
        <div class="frame" id="e-fw" data-layout-allow-overflow><div class="scaler">
          <div class="bar"><span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span><span class="url">panaderia-el-dorado.netlify.app</span></div>
          <div class="screen">
            ${SEG.filter(s => s.k === 'web').map(vid).join('\n            ')}
          </div>
        </div></div>
        <div class="frame" id="e-fp" data-layout-allow-overflow><div class="scaler">
          <div class="bar"><span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span><span class="url">Orion POS · aplicación de escritorio</span></div>
          <div class="screen">
            ${SEG.filter(s => s.k === 'pos').map(vid).join('\n            ')}
            <div id="e-pcur"><svg width="40" height="48" viewBox="0 0 34 42"><path d="M2 2 L2 34 L8.5 27.5 L12.5 38.5 L17 36.5 L13.5 26 L21.5 26 Z" fill="#FFF6E9" stroke="#0B1F2A" stroke-width="2" stroke-linejoin="round"/></svg></div>
          </div>
        </div></div>
        <div id="e-zoom"></div>
      </div>
      <div id="e-ui">
        ${MOD.map(m => `<div class="chip ${m.k === 'pos' ? 'pos' : ''}" id="e-chip-${m.id}" data-layout-allow-overlap><i style="background:${m.ground === NIGHT ? '#F5B642' : m.ground}"></i>${m.chip}</div>
        <div class="cap ${m.k === 'pos' ? 'pos' : ''}" id="e-cap-${m.id}" data-layout-allow-overlap>${m.cap.split(' ').map(w => `<span class="w">${w}</span>`).join(' ')}</div>`).join('\n        ')}
        <div id="e-note-w" class="chip" data-layout-allow-overlap style="left:auto; right:${FW_L}px; background:rgba(255,243,223,0.94); color:#0B1F2A; font-size:19px; letter-spacing:0.04em; text-transform:none; font-family:'Inter',sans-serif; font-weight:600">Grabación real del sistema desplegado · datos de prueba</div>
        <div id="e-note-p" class="chip" data-layout-allow-overlap style="left:auto; right:${FP_L}px; background:rgba(255,243,223,0.94); color:#0B1F2A; font-size:19px; letter-spacing:0.04em; text-transform:none; font-family:'Inter',sans-serif; font-weight:600">Grabación real de la aplicación de escritorio</div>
      </div>
      <div id="e-dip"></div>
    </div>
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    const ST = { x: 0, y: 0, z: 1 };            // camera state
    tl.set("#e-cam", { transformOrigin: "960px 540px" }, 0);
    const camTo = (t, x, y, z, d, ease) => { tl.fromTo("#e-cam", { x: ST.x, y: ST.y, scale: ST.z }, { x, y, scale: z, duration: d, ease: ease || "power2.inOut", immediateRender: false }, t); ST.x = x; ST.y = y; ST.z = z; };
    const MOVES = ${JSON.stringify(moves.sort((a, b) => a.t - b.t))};
    const WEB = (vx, vy) => [${FW_L} + vx * ${WS}, ${FW_T} + (${WBAR} + vy) * ${WS}];
    const POS = (px, py) => [${FP_L} + px * ${PS}, ${FP_T} + (${PBAR} + py) * ${PS}];
    let lastEnd = 0;
    MOVES.forEach(m => {
      const [X, Y] = (m.type === "web" ? WEB : POS)(m.vx, m.vy);
      const x = m.T[0] - (960 + (X - 960) * m.z), y = m.T[1] - (540 + (Y - 540) * m.z);
      const t = Math.max(m.t, lastEnd + 0.02);
      camTo(t, x, y, m.z, m.d);
      lastEnd = t + m.d;
    });

    // ---- ground colour floods ----
    tl.fromTo("#e-ground", { backgroundColor: "#0B1F2A" }, { backgroundColor: "#F26B3A", duration: 0.7, ease: "power2.inOut" }, 0.05);
    ${floods.map(([t, d, a, b]) => `tl.fromTo("#e-ground", { backgroundColor: "${a}" }, { backgroundColor: "${b}", duration: ${d}, ease: "power2.inOut", immediateRender: false }, ${t});`).join('\n    ')}
    // decorative shapes drift slowly and jump a little at every flood (energy without noise)
    tl.fromTo("#e-b1", { x: 0, y: 0 }, { x: -140, y: 90, duration: ${DUR}, ease: "none" }, 0);
    tl.fromTo("#e-b2", { x: 0, y: 0 }, { x: 160, y: -70, duration: ${DUR}, ease: "none" }, 0);
    tl.fromTo("#e-b3", { rotation: 0 }, { rotation: 90, duration: ${DUR}, ease: "none", transformOrigin: "50% 50%" }, 0);
    ${floods.map(([t, d], i) => `tl.fromTo("#e-b${(i % 3) + 1}", { scale: 1 }, { scale: ${1.12 + (i % 2) * 0.1}, duration: ${d}, ease: "power2.inOut", yoyo: true, repeat: 1, immediateRender: false, transformOrigin: "50% 50%" }, ${t});`).join('\n    ')}

    // ---- opening: the frame rises into place ----
    tl.fromTo("#e-fw", { y: 160, opacity: 0, scale: 0.94, rotation: 2.5 }, { y: 0, opacity: 1, scale: 1, rotation: 0, duration: 1.0, ease: "power3.out" }, 0.1);

    // ---- T1 login -> panel: the camera lands on the button, the button's green becomes the next frame ----
    { const b = ${JSON.stringify(M('login:submit-btn').box)}; const [L, T] = WEB(b.x, b.y); const R = ${1920} - (L + b.w * ${WS}), B = ${1080} - (T + b.h * ${WS});
      const tc = ${r2(tT1)};
      tl.fromTo("#e-zoom", { opacity: 1, clipPath: "inset(" + T + "px " + R + "px " + B + "px " + L + "px round 6px)" }, { opacity: 1, clipPath: "inset(0px 0px 0px 0px round 0px)", duration: 0.55, ease: "power3.in", immediateRender: false }, tc + 0.02);
      tl.fromTo("#e-zoom", { opacity: 1 }, { opacity: 0, duration: 0.55, ease: "power2.out", immediateRender: false }, tc + 0.62);
      tl.set("#e-zoom", { opacity: 0 }, 0); }

    // ---- T2 panel -> estadísticas: whip ----
    { const tc = ${r2(tT2)};
      tl.fromTo("#e-fw", { x: 0, filter: "blur(0px)" }, { x: -1700, filter: "blur(18px)", duration: 0.36, ease: "power3.in", immediateRender: false }, tc);
      tl.fromTo("#e-fw", { x: 1700, filter: "blur(18px)" }, { x: 0, filter: "blur(0px)", duration: 0.5, ease: "power3.out", immediateRender: false }, tc + 0.4); }

    // ---- T3 estadísticas -> ventas: iris from the click on the sidebar ----
    { const n = ${JSON.stringify({ x: M('ventas:nav').x, y: M('ventas:nav').y })};
      tl.fromTo("#e-sg-w4a", { clipPath: "circle(0px at " + n.x + "px " + n.y + "px)" }, { clipPath: "circle(2600px at " + n.x + "px " + n.y + "px)", duration: 0.85, ease: "power2.inOut", immediateRender: false }, ${S.w4a.start}); }

    // ---- T4 ventas -> órdenes: the frame is carried off and a new one arrives ----
    { const tc = ${r2(tT4)};
      tl.fromTo("#e-fw", { x: 0, y: 0, rotation: 0, filter: "blur(0px)" }, { x: -1650, y: 140, rotation: -9, filter: "blur(10px)", duration: 0.5, ease: "power3.in", immediateRender: false }, tc);
      tl.fromTo("#e-fw", { x: 1650, y: -120, rotation: 9, filter: "blur(10px)" }, { x: 0, y: 0, rotation: 0, filter: "blur(0px)", duration: 0.75, ease: "power3.out", immediateRender: false }, tc + 0.5); }

    // ---- T5 órdenes -> productos: blur swap on the same stage ----
    { const tc = ${r2(tT5)};
      tl.fromTo("#e-fw", { opacity: 1, filter: "blur(0px)" }, { opacity: 0, filter: "blur(10px)", duration: 0.18, ease: "power2.in", immediateRender: false }, tc);
      tl.fromTo("#e-fw", { opacity: 0, filter: "blur(10px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.2, ease: "power2.out", immediateRender: false }, tc + 0.2); }

    // ---- T6 web -> desktop POS ----
    { const tc = ${tT6};
      tl.fromTo("#e-fw", { y: 0, x: 0, scale: 1, rotation: 0, opacity: 1, filter: "blur(0px)" }, { y: -1250, scale: 0.7, rotation: 6, duration: 0.75, ease: "power3.in", immediateRender: false }, tc);
      tl.fromTo("#e-fp", { y: 1250, scale: 0.8, rotation: -5, opacity: 1 }, { y: 0, scale: 1, rotation: 0, opacity: 1, duration: 0.95, ease: "power3.out", immediateRender: false }, tc + 0.3);
      tl.set("#e-fp", { opacity: 0 }, 0); tl.set("#e-fp", { opacity: 1 }, tc + 0.29); }
    // closing: the desktop window settles back before the next scene
    tl.fromTo("#e-fp", { scale: 1, opacity: 1 }, { scale: 0.94, opacity: 0, duration: 0.55, ease: "power2.in", immediateRender: false }, ${r2(DUR - 0.6)});

    // ---- dip cuts (the outgoing plane darkens just before the cut) ----
    ${[S.w3b.start, S.w3c.start, S.w5b.start].map(t => `tl.fromTo("#e-dip", { opacity: 0 }, { opacity: 0.5, duration: 0.1, ease: "power1.in", immediateRender: false }, ${r2(t - 0.1)}); tl.fromTo("#e-dip", { opacity: 0.5 }, { opacity: 0, duration: 0.16, ease: "power1.out", immediateRender: false }, ${r2(t)});`).join('\n    ')}

    // ---- chips and captions: blur in per word, hold, blur out ----
    ${MOD.map(m => `{ const w = "#e-cap-${m.id} .w";
      tl.fromTo("#e-chip-${m.id}", { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.45, ease: "power3.out" }, ${m.t0});
      tl.fromTo("#e-cap-${m.id}", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }, ${m.t0 + 0.15});
      tl.fromTo(w, { opacity: 0, filter: "blur(8px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.32, ease: "power2.out", stagger: 0.06 }, ${m.t0 + 0.25});
      tl.to("#e-cap-${m.id}", { opacity: 0, duration: 0.25, ease: "power2.in" }, ${r2(m.t1 - 0.3)});
      tl.to("#e-chip-${m.id}", { opacity: 0, duration: 0.25, ease: "power2.in" }, ${r2(m.t1 - 0.25)}); }`).join('\n    ')}
        tl.fromTo("#e-note-w", { opacity: 0 }, { opacity: 1, duration: 0.5 }, 1.2); tl.to("#e-note-w", { opacity: 0, duration: 0.4 }, 6.2);
    tl.fromTo("#e-note-p", { opacity: 0 }, { opacity: 1, duration: 0.5 }, ${r2(S.p1.start + 1.2)}); tl.to("#e-note-p", { opacity: 0, duration: 0.4 }, ${r2(S.p1.start + 6.8)});

    // ---- POS pointer redrawn from the recorded glides ----
    { const t0 = ${r2(S.p1.start)}, t1 = ${r2(S.p3.start + S.p3.dur / S.p3.rate)};
      const P = ${JSON.stringify((() => { const out = []; const a = S.p1.start, b = S.p3.start + S.p3.dur / S.p3.rate; for (let t = a; t <= b + 1e-6; t += 1 / 30) { const p = ptr(sceneToMark(t)); const [X, Y] = [p[0], p[1]]; out.push([Math.round(X), Math.round(Y)]); } return out; })())};
      tl.set("#e-pcur", { x: P[0][0] - 2, y: P[0][1] - 2, opacity: 0 }, 0);
      tl.set("#e-pcur", { opacity: 1 }, t0 + 0.9);
      for (let i = 1; i < P.length; i++) tl.fromTo("#e-pcur", { x: P[i - 1][0] - 2, y: P[i - 1][1] - 2 }, { x: P[i][0] - 2, y: P[i][1] - 2, duration: 1 / 30, ease: "none", immediateRender: false }, t0 + (i - 1) / 30);
      ${CLICKS.map(c => clickScene(c)).filter(x => x !== null).map(t => `tl.fromTo("#e-pcur svg", { scale: 1, transformOrigin: "3px 3px" }, { scale: 0.8, duration: 0.08, ease: "power1.out", yoyo: true, repeat: 1, immediateRender: false }, ${r2(t)});`).join('\n      ')}
      tl.to("#e-pcur", { opacity: 0, duration: 0.4 }, ${r2(DUR - 0.9)}); }
    window.__timelines["e"] = tl;
  </script>
</template>
`;
fs.writeFileSync(path.join(ROOT, 'compositions/e-demo.html'), html);
console.log('e-demo.html written; DUR =', DUR, '; segments:', SEG.map(s => `${s.id}@${r2(s.start)}+${r2(s.play)}`).join(' '));
