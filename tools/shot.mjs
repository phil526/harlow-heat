// usage: node tools/shot.mjs out.png [script-steps-json]
import { createRequire } from 'module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import path from 'path';
const out = process.argv[2] || '/tmp/claude-0/shot.png';
const steps = process.argv[3] ? JSON.parse(process.argv[3]) : [];
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
p.on('request', (r) => { if (process.env.REQ && r.url().includes(process.env.REQ)) console.log('REQ', r.url().split('/').slice(-2).join('/')); }); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto((process.env.URL || 'file://' + path.resolve('dist/harlow-heat.html')) + '?test');
await p.waitForFunction(() => window.__hh && window.__hh.scene !== 'loading', null, { timeout: 20000 });
for (const s of steps) {
  if (s.eval) await p.evaluate(s.eval);
  if (s.wait) await p.waitForTimeout(s.wait);
  if (s.shot) await p.screenshot({ path: s.shot });
  if (s.log) console.log(JSON.stringify(await p.evaluate(s.log)));
}
await p.screenshot({ path: out });
console.log('errors:', errs.slice(0, 10));
await b.close();
