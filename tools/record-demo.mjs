// Records ONE continuous, real session of the deployed admin panel (read-only: no forms are submitted).
//   DEMO_USER=... DEMO_PASS=... node tools/record-demo.mjs
// Output: assets/videos/raw/demo-session.webm + demo-session.marks.json (times in ms from page creation).
// The cursor is injected in the page (smooth bezier glide, press feedback) and survives navigations.
// Personal names are masked in the DOM continuously (MutationObserver) before they reach a frame.
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets/videos/raw');
const BASE = 'https://panaderia-el-dorado.netlify.app';
const API = 'https://orion-backend-fork.onrender.com/api';
const USER = process.env.DEMO_USER, PASS = process.env.DEMO_PASS;
if (!USER || !PASS) throw new Error('Set DEMO_USER and DEMO_PASS');
fs.mkdirSync(OUT, { recursive: true });

// --- personal names (read-only GETs) to mask ---
const names = new Set(process.env.MASK_NAMES ? process.env.MASK_NAMES.split('|') : []);
for (const [p, ks] of [['/Clients', ['name']], ['/Workers', ['name']], ['/Orders/all-orders', ['cliente_nombre', 'worker_name', 'last_modified_by']], ['/Sales', ['workerName', 'lastModifiedBy']]]) {
  try {
    const d = await (await fetch(API + p)).json();
    for (const x of d) for (const k of ks) if (x[k] && typeof x[k] === 'string') names.add(x[k].trim());
  } catch (e) { console.warn('names fetch failed', p, e.message); }
}
const nameList = [...names].filter(n => n.length > 2 && !n.startsWith('DEMO'));

const initScript = (names) => `(() => {
  const NAMES = ${JSON.stringify(names)};
  const boot = () => {
    if (window.__cTo) return;
    const c = document.createElement('div');
    c.id = 'hfcursor';
    c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform;filter:drop-shadow(0 5px 9px rgba(11,31,42,0.45));';
    c.innerHTML = '<svg width="40" height="48" viewBox="0 0 34 42"><g id="curscale" style="transform-origin:3px 3px;transition:transform 110ms ease-out"><path d="M2 2 L2 34 L8.5 27.5 L12.5 38.5 L17 36.5 L13.5 26 L21.5 26 Z" fill="#FFF6E9" stroke="#0B1F2A" stroke-width="2" stroke-linejoin="round"/></g></svg>';
    document.documentElement.appendChild(c);
    let saved = null; try { saved = JSON.parse(sessionStorage.getItem('hf_cur')); } catch (e) {}
    let cx = saved ? saved.x : -200, cy = saved ? saved.y : -200, flip = 1;
    const place = () => { c.style.transform = 'translate(' + (cx - 2) + 'px,' + (cy - 2) + 'px)'; };
    place();
    const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    window.__cTo = (x, y, dur = 800) => new Promise(res => {
      const x0 = cx, y0 = cy, dx = x - x0, dy = y - y0, dist = Math.hypot(dx, dy) || 1;
      flip = -flip;
      const bx = x0 + dx / 2 - (dy / dist) * dist * 0.07 * flip, by = y0 + dy / 2 + (dx / dist) * dist * 0.07 * flip;
      const t0 = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur), e = ease(t), u = 1 - e;
        cx = u * u * x0 + 2 * u * e * bx + e * e * x; cy = u * u * y0 + 2 * u * e * by + e * e * y;
        place();
        if (t < 1) requestAnimationFrame(step); else { try { sessionStorage.setItem('hf_cur', JSON.stringify({ x: cx, y: cy })); } catch (e) {} res(); }
      };
      requestAnimationFrame(step);
    });
    window.__cPress = () => { const s = c.querySelector('#curscale'); s.style.transform = 'scale(0.8)'; setTimeout(() => s.style.transform = 'scale(1)', 150); };
    const mask = () => {
      document.querySelectorAll('*').forEach(el => {
        if (el.children.length === 0 && el.textContent && el.textContent.includes('Vincula tu cuenta de Google')) {
          let n = el; for (let i = 0; i < 4 && n.parentElement && n.parentElement !== document.body; i++) n = n.parentElement;
          n.style.display = 'none';
        }
      });
    };
    const swap = (node) => {
      let t = node.textContent, ch = false;
      for (const x of NAMES) if (t.includes(x)) { t = t.split(x).join(x.includes(' ') ? 'Nombre oculto' : 'Oculto'); ch = true; }
      if (ch) node.textContent = t;
    };
    const walk = (root) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const ns = []; while (w.nextNode()) ns.push(w.currentNode); ns.forEach(swap); };
    walk(document.body); mask();
    new MutationObserver(muts => {
      for (const m of muts) { m.addedNodes.forEach(n => { if (n.nodeType === 3) swap(n); else if (n.querySelectorAll) walk(n); }); if (m.type === 'characterData') swap(m.target); }
      mask();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  if (document.readyState === 'loading' || !document.documentElement || !document.body) document.addEventListener('DOMContentLoaded', boot); else boot();
})();`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } } });
await ctx.addInitScript({ content: initScript(nameList) });
const tStart = Date.now();
const page = await ctx.newPage();
const video = page.video();
const marks = [];
const mark = (name, extra = {}) => { const m = { name, t: Date.now() - tStart, ...extra }; marks.push(m); console.log(m.t, name); return m; };

const glide = async (x, y, dur = 800) => { await page.evaluate(([x, y, d]) => window.__cTo(x, y, d), [x, y, dur]); await page.mouse.move(x, y); };
const target = async (sel, name, dur = 850, dx = 0.5, dy = 0.5) => {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: 'visible', timeout: 60000 });
  const b = await loc.boundingBox();
  const x = b.x + b.width * dx, y = b.y + b.height * dy;
  await glide(x, y, dur);
  mark(name, { x: Math.round(x), y: Math.round(y), box: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } });
  return { x, y, b };
};
const press = async () => { await page.evaluate(() => window.__cPress()); await page.waitForTimeout(90); };
const clickAt = async (x, y, name) => { mark(name + ':click', { x: Math.round(x), y: Math.round(y) }); await press(); await page.mouse.click(x, y); };
const wait = (ms) => page.waitForTimeout(ms);
const goPage = async (href, urlGlob, name) => {
  const t = await target(`aside a[href="${href}"], nav a[href="${href}"]`, name + ':nav', 900);
  await clickAt(t.x, t.y, name);
  await page.waitForURL(urlGlob, { timeout: 60000 });
};

try {
  // 1 · LOGIN (real)
  await page.goto(BASE + '/login/', { waitUntil: 'networkidle' });
  await wait(1700); mark('login:ready');
  let t = await target('#login-username', 'login:user-field', 900);
  await clickAt(t.x, t.y, 'login:user'); await wait(250);
  await page.keyboard.type(USER, { delay: 110 }); mark('login:user-typed'); await wait(450);
  t = await target('#login-password', 'login:pass-field', 700);
  await clickAt(t.x, t.y, 'login:pass'); await wait(250);
  await page.keyboard.type(PASS, { delay: 150 }); mark('login:pass-typed'); await wait(650);
  t = await target('#login-submit', 'login:submit-btn', 800);
  await clickAt(t.x, t.y, 'login:submit');
  await page.waitForURL('**/admin/**', { timeout: 60000 });

  // 2 · PANEL
  await page.locator('text=/Ventas de hoy/i').first().waitFor({ timeout: 60000 }); await wait(2800); mark('dash:loaded');
  await target('text=/Ventas de hoy/i', 'dash:kpi-ventas', 1000); await wait(1300);
  await target('text=/Órdenes activas/i', 'dash:kpi-ordenes', 800); await wait(1100);
  await target('text=/Bajo Stock/i', 'dash:bajo-stock', 900); await wait(1500);
  await target('text=/Top productos/i', 'dash:top', 800); await wait(1300);

  // 3 · ESTADÍSTICAS
  await goPage('/admin/stats', '**/admin/stats/**', 'stats');
  await page.locator('input[placeholder="dd/mm/aaaa"]').first().waitFor({ timeout: 60000 }); await wait(2400); mark('stats:loaded');
  const d = page.locator('input[placeholder="dd/mm/aaaa"]');
  for (const [i, v, nm] of [[0, '01/06/2026', 'stats:date-from'], [1, '30/06/2026', 'stats:date-to']]) {
    const b = await d.nth(i).boundingBox();
    await glide(b.x + b.width * 0.5, b.y + b.height / 2, 800);
    await clickAt(b.x + b.width * 0.5, b.y + b.height / 2, nm);
    await d.nth(i).fill(v); await page.keyboard.press('Enter'); mark(nm + ':set'); await wait(700);
  }
  await page.locator('text=/57/').first().waitFor({ timeout: 60000 }).catch(() => {}); await wait(4200); mark('stats:charts');
  await target('text=/Total vendido/i', 'stats:kpi-row', 900, 0.4, 0.5); await wait(1300);
  await target('text=/Tendencia Diaria/i', 'stats:trend', 900); await wait(1700);
  t = await target('button:has-text("Mermas")', 'stats:tab-mermas', 800);
  await clickAt(t.x, t.y, 'stats:mermas'); await wait(4600); mark('stats:mermas-loaded'); await wait(1400);

  // 4 · VENTAS
  await goPage('/admin/sales', '**/admin/sales/**', 'ventas');
  await page.locator('button:has-text("Venta #")').first().waitFor({ timeout: 60000 }).catch(() => {}); await wait(2200); mark('ventas:loaded');
  const sd = page.locator('input[placeholder="dd/mm/aaaa"]').first();
  { const b = await sd.boundingBox(); await glide(b.x + b.width / 2, b.y + b.height / 2, 800);
    await clickAt(b.x + b.width / 2, b.y + b.height / 2, 'ventas:date'); await sd.fill('19/06/2026'); await page.keyboard.press('Enter'); mark('ventas:date:set'); }
  await wait(3600); mark('ventas:filtered');
  t = await target('button:has-text("Venta #")', 'ventas:row', 900);
  await wait(500); await clickAt(t.x, t.y, 'ventas:row'); await wait(2800); mark('ventas:detail'); await wait(1600);
  t = await target('.close-btn', 'ventas:close-btn', 800);
  await clickAt(t.x, t.y, 'ventas:close'); await wait(900);

  // 5 · ÓRDENES
  await goPage('/admin/orders', '**/admin/orders/**', 'ordenes');
  await page.locator('text=/Orden #\\d+/').first().waitFor({ timeout: 60000 }); await wait(2600); mark('ordenes:loaded');
  t = await target('text=/Orden #\\d+/', 'ordenes:row', 950);
  await wait(500); await clickAt(t.x, t.y, 'ordenes:row'); await wait(2800); mark('ordenes:detail'); await wait(1700);
  t = await target('.close-btn', 'ordenes:close-btn', 800);
  await clickAt(t.x, t.y, 'ordenes:close'); await wait(900);

  // 6 · PRODUCTOS
  await goPage('/admin/products', '**/admin/products/**', 'productos');
  await page.locator('input[type=search]').first().waitFor({ timeout: 60000 }); await wait(2800); mark('productos:loaded');
  t = await target('input[type=search]', 'productos:search-field', 900);
  await clickAt(t.x, t.y, 'productos:search'); await wait(200);
  await page.keyboard.type('pan', { delay: 170 }); mark('productos:typed'); await wait(2200);
  await glide(1250, 760, 800); await page.mouse.wheel(0, 520); await wait(1500); mark('productos:scrolled');
  await glide(1450, 640, 800); await wait(1200); mark('end');
} catch (e) {
  console.error('FAILED', e.message);
  await page.screenshot({ path: path.join(OUT, 'failed.png') });
  mark('FAILED', { err: e.message });
}
await ctx.close();
const vp = await video.path();
fs.renameSync(vp, path.join(OUT, 'demo-session.webm'));
fs.writeFileSync(path.join(OUT, 'demo-session.marks.json'), JSON.stringify(marks, null, 1));
await browser.close();
console.log('DONE', marks.length, 'marks');
