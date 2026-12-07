// From Thanksgiving to New Year's Eve: a lit tree in the scene (floating at sea) and, left on Automatic, the coloured-lights clock.
export const name = 'christmas';
export const covers = 'Thanksgiving-to-New-Year\'s-Eve season by date, ending as the year changes: lit tree on land and at sea, coloured-lights clock, user choice wins';

const state = (page) => page.evaluate(() => ({ tree: window.__sky.s.tree.on, ocean: window.__sky.s.landscape.ocean, style: document.body.dataset.clockstyle, mode: window.__sky.glass.mode, glow: window.__sky.glass.glow }));

export async function run(t) {
  const cases = [
    { when: '2026-11-25T17:00:00Z', tree: false, style: 'glass', label: 'the day before Thanksgiving (Nov 25 2026)' },
    { when: '2026-11-26T17:00:00Z', tree: true, style: 'stained', label: 'Thanksgiving itself (Nov 26 2026)' },
    { when: '2026-12-10T17:00:00Z', tree: true, style: 'stained', label: 'December 10' },
    { when: '2026-12-25T17:00:00Z', tree: true, style: 'stained', label: 'Christmas Day' },
    { when: '2026-12-26T17:00:00Z', tree: true, style: 'stained', label: 'December 26 (the season now runs to New Year\'s Eve)' },
    { when: '2027-01-01T04:59:59Z', tree: true, style: 'stained', label: 'the last second of the year in New York (04:59:59 UTC)' },
    { when: '2027-01-01T05:00:00Z', tree: false, style: 'glass', label: 'the first second of the new year in New York (05:00:00 UTC)' },
    { when: '2026-07-04T17:00:00Z', tree: false, style: 'glass', label: 'July 4' },
  ];
  for (const c of cases) {
    const h = await t.open({ query: `t=${c.when}&speed=0` });
    const s = await state(h.page);
    t.check(`${c.label}: tree ${c.tree ? 'on' : 'off'}, clock ${c.style === 'stained' ? 'coloured lights' : 'liquid glass'}`, s.tree === c.tree && s.style === c.style, JSON.stringify(s));
    await h.close();
  }

  // the rest of the scene stands a quarter turn apart round the viewer, the nativity towards Bethlehem
  const scn = (page) => page.evaluate(() => { const e = window.__sky, t = e.s.tree; return { treeAz: Math.round(t.az), sceneAz: Math.round(t.scene.az), land: e._sceneLandN, sea: e._sceneSeaN }; });
  const nl = await t.open({ query: 't=2026-12-10T17:00:00Z&speed=0' });
  const sl = await scn(nl.page);
  t.check('New York: the nativity faces Bethlehem (about 54 degrees), the tree a quarter turn the other way, a nativity + wise men + eight sheep on land', sl.sceneAz >= 52 && sl.sceneAz <= 56 && ((sl.sceneAz - sl.treeAz + 360) % 360) === 90 && sl.land === 10, JSON.stringify(sl));
  await nl.close();
  const ns = await t.open({ query: 't=2026-12-10T17:00:00Z&speed=0&landscape=ocean' });
  const ssn = await scn(ns.page);
  t.check('at sea the same bearings carry a star and a boat of wise men (two sprites), no sheep', ssn.sea === 2 && ssn.sceneAz === sl.sceneAz, JSON.stringify(ssn));
  await ns.close();

  // the user's own choice always wins
  let h = await t.open({ query: 't=2026-12-10T17:00:00Z&speed=0', conf: { clockStyle: 'solid' } });
  let s = await state(h.page);
  t.check('December with solid ink chosen: it stays solid (the tree still stands)', s.style === 'solid' && s.tree === true, JSON.stringify(s));
  await h.close();
  h = await t.open({ query: 't=2026-12-10T17:00:00Z&speed=0', conf: { clockStyle: 'glass' } });
  s = await state(h.page);
  t.check('December with liquid glass chosen: it stays liquid glass', s.style === 'glass', JSON.stringify(s));
  await h.close();
  h = await t.open({ query: 't=2026-12-10T17:00:00Z&speed=0', conf: { holidayTree: false } });
  s = await state(h.page);
  t.check('the tree can be switched off (and the lights stay: they are a clock style, not the tree)', s.tree === false && s.style === 'stained', JSON.stringify(s));
  await h.close();
  h = await t.open({ query: 't=2026-12-10T17:00:00Z&speed=0&xmas=0' });
  t.check('?xmas=0 forces the tree off, ?xmas=1 forces it on out of season', (await state(h.page)).tree === false);
  await h.close();
  h = await t.open({ query: 't=2026-07-04T17:00:00Z&speed=0&xmas=1' });
  t.check('?xmas=1 forces the tree on in July', (await state(h.page)).tree === true);
  await h.close();

  // on land: switching the tree off changes a compact patch of the picture and nothing else (nothing else moves on a still hill)
  const land = { query: 't=2026-12-10T22:30:00Z&speed=0&az=190&pitch=8', width: 900, height: 500, conf: { clockStyle: 'solid', clockColor: 'white', landscape: 'hills' } };   // a fixed ink: the automatic ink is re-chosen from the picture, and the picture differs by the tree
  const on = await t.open(land), off = await t.open({ ...land, query: land.query + '&xmas=0' });
  for (const p of [on.page, off.page]) await p.evaluate(() => document.querySelectorAll('#settings, #homeButton, .fab').forEach((e) => { e.style.visibility = 'hidden'; }));   // the settings button fades after a few seconds: it must not be in one picture and not the other
  await on.page.waitForTimeout(500);
  const dl = await t.diff(on.page, await on.shot('christmas-land'), await off.shot('christmas-land-no-tree'), 60);
  t.check('on land the tree is drawn: it is a compact, tall patch of the picture', dl.size && dl.count > 400 && dl.core && (dl.core[3] - dl.core[1]) > (dl.core[2] - dl.core[0]) * 1.2 && dl.share < 0.05, JSON.stringify(dl));
  await on.close(); await off.close();

  // at sea the tree floats: the ocean is the landscape and the tree is drawn with its reflection (two sprites, not one)
  const count = () => { window.__tree = []; const f = WebGL2RenderingContext.prototype.drawArraysInstanced; WebGL2RenderingContext.prototype.drawArraysInstanced = function (m, a, c, n) { window.__tree.push(n); return f.call(this, m, a, c, n); }; };
  const sea = await t.open({ query: 't=2026-12-10T22:30:00Z&speed=0&landscape=ocean&az=190&pitch=8', width: 900, height: 500, conf: { clockStyle: 'solid' }, init: count });
  const ss = await state(sea.page);
  t.check('on the ocean landscape the tree is on and the sea is the landscape', ss.tree && ss.ocean, JSON.stringify(ss));
  await sea.page.waitForTimeout(1500);
  const sprites = await sea.page.evaluate(() => [...new Set(window.__tree)]);
  t.check('at sea the tree and its reflection are drawn together (an instanced draw of 2)', sprites.includes(2), JSON.stringify(sprites));
  const lnd = await t.open({ ...land, init: count });
  await lnd.page.waitForTimeout(1500);
  t.check('on land the tree alone is drawn (an instanced draw of 1, no reflection)', (await lnd.page.evaluate(() => [...new Set(window.__tree)])).includes(1), '');
  await lnd.close();
  const h2 = sea;
  t.check('no script or shader errors with the tree', h2.errors.length === 0, h2.errors.join(' | '));
  await h2.close();

  // ---- Christmas lights on the trees: in the season (when the tree is on), only once it is dark enough ----
  const lights = async (query, conf = {}) => { const k = await t.open({ fast: true, query: `${query}&lat=40.7&lon=-74&az=200&pitch=8`, conf: { clockStyle: 'solid', plants: true, hideSeconds: true, weatherMode: 'clear', ...conf }, width: 600, height: 340 }); await k.settle(2500); const v = await k.page.evaluate(() => window.__sky._xmasLights); const errs = k.errors.length; await k.close(); return { v, errs }; };
  const night = await lights('t=2026-12-10T03:30:00Z&speed=0'), noonL = await lights('t=2026-12-10T17:00:00Z&speed=0'), treeOff = await lights('t=2026-12-10T03:30:00Z&speed=0&xmas=0'), july = await lights('t=2026-07-04T03:30:00Z&speed=0'), late = await lights('t=2026-12-10T21:00:00Z&speed=0'), storm = await lights('t=2026-12-10T21:00:00Z&speed=0', { weatherMode: 'storm' });
  t.check('Christmas lights on the trees: full at night in the season', night.v === 1 && night.errs === 0, JSON.stringify(night));
  t.check('and off at noon, off when the tree is off, off outside the season', noonL.v === 0 && treeOff.v === 0 && july.v === 0, JSON.stringify({ noonL, treeOff, july }));
  t.check('a black storm brings them on earlier: at four in the afternoon, with the sun still above the horizon, they are off under a clear sky and on under a storm (people light up when it is that dark)', late.v === 0 && storm.v > 0.2, JSON.stringify({ late, storm }));
  // the lights are really drawn: the same night, with and without them, differs in the picture where the trees are
  const pic = async (xmas) => { const k = await t.open({ fast: true, query: `t=2026-12-10T03:30:00Z&speed=0&lat=40.7&lon=-74&az=200&pitch=8&biome=conifer&xmas=${xmas}`, conf: { clockStyle: 'solid', plants: true, hideSeconds: true, weatherMode: 'clear' }, width: 600, height: 340 }); await k.settle(2500); const buf = await k.shot(); const r = await t.analyze(k.page, buf, ({ at, w, h }) => { let bright = 0; for (let y = Math.floor(h * 0.3); y < Math.floor(h * 0.75); y += 2) for (let x = 0; x < w; x += 2) { const [r0, g0, b0] = at(x, y); if (Math.max(r0, g0, b0) > 170 && Math.max(r0, g0, b0) - Math.min(r0, g0, b0) > 90) bright++; } return { bright }; }); await k.close(); return r.bright; };
  const lit = await pic(1), dark = await pic(0);
  t.check('and they show: far more strongly coloured bright points among the trees with the lights than without', lit > dark + 40, `${lit} vs ${dark}`);

  // ---- the season ends as the year really changes, with the page running: the tree is lit at 23:59:57 and gone within a second of midnight ----
  const ny = await t.open({ query: 'speed=1&lat=40.7&lon=-74', load: false, conf: { clockStyle: 'auto', plants: false, weatherMode: 'clear', hideSeconds: false } });
  await ny.page.clock.install({ time: new Date('2027-01-01T04:59:56.000Z') });
  await ny.page.goto(ny.url); await ny.ready();
  const treeNow = () => ny.page.evaluate(() => ({ tree: window.__sky.s.tree.on, style: document.body.dataset.clockstyle, at: new Date().toISOString() }));
  const before = await treeNow();
  await ny.page.clock.runFor(1500);
  const still = await treeNow();
  await ny.page.clock.runFor(2000);
  const after = await treeNow();
  t.check('the new year, live: lit just before midnight (23:59:57 and 23:59:59 in New York), and gone by one second past it, the clock style back to glass with it', before.tree === true && still.tree === true && after.tree === false && after.style === 'glass' && after.at >= '2027-01-01T05:00:00' && after.at < '2027-01-01T05:00:02', JSON.stringify({ before, still, after }));
  await ny.close();
}
