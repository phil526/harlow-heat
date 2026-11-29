// usage: URL=http://localhost:8765/harlow-heat.html [STAGE=2] node tools/bot.mjs [hero] [diff 0-2] [runs] [side room 0/1]
// Plays Stage 1 with a bot in fast-forward (no rendering) and prints time, damage, lives, continues and score per room.
// The bot fights with the game's own CPU-partner brain, walks to each wave trigger, then takes the main-route exit.
import { createRequire } from 'module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const [hero = 'kat', diff = '1', runs = '3', base = '0'] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.addInitScript((d) => { try { localStorage.setItem('hh_settings', JSON.stringify({ diff: +d, hints: false, music: 0, sfx: 0, voice: 0 })); } catch { /* */ } }, diff);
await p.goto((process.env.URL || 'http://localhost:8765/harlow-heat.html') + '?test');
await p.waitForFunction(() => window.__hh && window.__hh.scene !== 'loading', null, { timeout: 20000 });
for (let r = 0; r < +runs; r++) {
  const res = await p.evaluate(async ({ hero, base, partner, stage2, stageN }) => {
    const g = window.__hh.start(partner ? [{ hero, device: 'bot' }, { hero: hero === 'kat' ? 'brick' : 'kat', device: 'cpu' }] : [{ hero, device: 'bot' }]); window.__hh.scene = 'bot';   // main loop idles; we step the game ourselves
    const route = { street: base ? 'basement' : 'alley', basement: 'street', alley: 'roof', roof: 'cinema', quay: 'warehouse', warehouse: base ? 'coldstore' : 'stacks', coldstore: 'warehouse', stacks: 'crane', crane: 'ship', palace: 'lobby', lobby: 'rink', overpass: 'clubhouse', clubhouse: 'workshop', ticket: 'platform', platform: 'depot', plaza: 'atrium', atrium: 'site', penthouse: 'helipad' };
    if (stage2) stageN = 2;
    if (stageN > 1) { await window.__hh.needStage(stageN); g.stage = stageN; g.visited.clear(); g.enterRoom(window.__hh.starts[stageN], null); }
    const seen = new Set(); const log = []; let roomT = 0, roomHp = 0, last = g.room.id, stuck = 0, lx = 0, ly = 0;
    const h = g.heroes[0]; const dt = 1 / 60; let t = 0;
    const lost = () => (h.lives * 1000 + h.hp);
    let mark = lost(); let tw = 0, lastW = -1, wl = false; const waves = []; let timeOver = 0;
    while (t < 1500 && !g.result) {
      t += dt; roomT += dt;
      if (g.waveLive && t - tw > 50 && Math.round((t - tw) * 60) % 600 === 0) waves.push('STUCK h=' + Math.round(h.x) + ',' + Math.round(h.y) + ',' + h.state + ' e=' + g.enemies.map((e) => e.def.id + '@' + Math.round(e.x) + ',' + Math.round(e.y) + ',' + e.state + ',' + e.hp).join('|') + ' pend=' + g.pending.length);
      if (g.banner === 'TIME OVER' && g.bannerT > 1.99) timeOver++;
      if (g.waveLive !== wl || g.waveI !== lastW) { waves.push(g.room.id[0] + g.waveI + (wl ? 'F' : 'W') + ':' + Math.round(t - tw)); tw = t; wl = g.waveLive; lastW = g.waveI; }
      if (g.room.id !== last) { if (log.length > 40) break; log.push({ room: last, t: Math.round(roomT), dmg: mark - lost() }); last = g.room.id; roomT = 0; mark = lost(); if (last === 'street') seen.add('basement'); if (last === 'warehouse' && g.room.id === 'stacks') seen.add('coldstore'); if (last === 'coldstore') seen.add('coldstore'); }
      if (h.out && h.continueT > 0) { g.continueHero(h); mark = lost(); }
      // where to go when nothing needs hitting
      const R = g.room; let goal = null, exit = null;
      if (g.waveI < R.waves.length && !g.waveLive) {
        const w = R.waves[g.waveI].trigger; goal = { x: Math.min(Math.max(h.x, w.x0 + 80), w.x1 - 40), y: Math.min(Math.max(h.y, w.y0 + 10), w.y1 - 10) };
        if (R.id === 'street' && g.waveI === 0) goal.x = w.x0 + 80;
      } else if (!g.waveLive) {
        let to = route[R.id]; if (to === 'basement' && seen.has('basement')) to = 'alley'; if (to === 'coldstore' && seen.has('coldstore')) to = 'stacks';
        if (R.id === 'basement' || R.id === 'coldstore' || R.id === 'stacks') { const wall = g.props.find((q) => q.type === 'wall' && !q.gone && q.hp > 0); if (wall) goal = { x: wall.x + 70, y: wall.y + 4 }; }
        if (!goal) exit = R.exits.find((e) => e.to === to);
        if (!goal && exit) goal = { x: (exit.r.x0 + exit.r.x1) / 2, y: (exit.r.y0 + exit.r.y1) / 2 };
        if (!goal || g.items.some((i) => i.type === '1up' || i.type === 'gold')) { const it = g.items.find((i) => ['1up', 'gold', 'cash'].includes(i.type)); if (it) goal = { x: it.x, y: it.y }; }
      }
      g.autoGoal = goal;
      const pad = g.cpuPad(h, dt);
      if (exit && exit.r.x0 <= h.x && h.x <= exit.r.x1 && exit.r.y0 <= h.y && h.y <= exit.r.y1) { pad.upP = true; pad.downP = true; pad.y = -1; }
      if ((R.id === 'basement' || R.id === 'coldstore' || R.id === 'stacks') && goal && !exit) { const wall = g.props.find((q) => q.type === 'wall' && q.hp > 0); if (wall && Math.abs(h.x - goal.x) < 20 && Math.abs(h.y - goal.y) < 12) { h.face = -1; pad.attackP = Math.random() < 0.3; } }
      // unstick: if not moving for 4 s with nothing to fight, jump
      if (Math.hypot(h.x - lx, h.y - ly) < 2 && !g.waveLive) { stuck += dt; if (stuck > 4) { pad.jumpP = true; pad.x = Math.random() < 0.5 ? -1 : 1; stuck = 0; } } else stuck = 0; lx = h.x; ly = h.y;
      const keepCpu = h.cpu; h.cpu = false; const save = g.cpuPad; h.pad = pad; g.update(dt); g.cpuPad = save; h.cpu = keepCpu;
    }
    log.push({ room: last, t: Math.round(roomT), dmg: mark - lost() });
    return { result: g.result || 'timeout@' + g.room.id + ' wave ' + g.waveI + ' live ' + g.waveLive + ' at ' + Math.round(h.x) + ',' + Math.round(h.y), time: Math.round(t), score: h.score, lives: h.lives, cont: g.continues, dmgTaken: g.dmgTaken, kos: g.stats.kos, secrets: g.stats.secrets, comboBest: h.comboBest, pscore: g.heroes[1] ? g.heroes[1].score + '/' + g.heroes[1].lives : '-', timeOver, log, waves: waves.join(' ') };
  }, { hero, base: +base, partner: !!process.env.PARTNER, stage2: false, stageN: +(process.env.STAGE || 1) });
  console.log(JSON.stringify(res));
}
console.log('errors:', errs.slice(0, 5));
await b.close();
