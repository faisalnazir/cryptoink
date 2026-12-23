import { test, expect, afterEach } from 'bun:test';
import { chmodSync, lstatSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'fs';
import { join } from 'path';
import { startApp, sleep } from './harness.js';

let app;
afterEach(async () => { await app?.stop(); app = null; });

const DAMAGED = '{"holdings":[{"symbol":"BTC","amount":1,';
const addHolding = async () => { await app.press('p', '2', '\r'); await sleep(200); };

test('keeps a copy of a damaged portfolio before writing over it, and says so', async () => {
  app = startApp({ files: { 'portfolio.json': DAMAGED } });
  await app.waitFor('portfolio.json was damaged');
  await app.waitFor('$50,000');
  await addHolding();

  const backup = app.list().find(f => f.startsWith('portfolio.json.corrupt-'));
  expect(backup).toBeDefined();
  expect(readFileSync(join(app.dir, backup), 'utf8')).toBe(DAMAGED);
  expect(app.read('portfolio.json').holdings[0].amount).toBe(2);
});

test.each([
  ['portfolio.json', {}],
  ['portfolio.json', 'null'],
  ['custom_assets.json', {}],
  ['watchlist.json', {}],
  ['alerts.json', {}],
  ['ui_state.json', { themeIdx: 99, interval: 42, selectedType: 'nope' }],
])('starts normally when %s has the wrong shape (%j)', async (name, data) => {
  app = startApp({ files: { [name]: data } });
  const frame = await app.waitFor('$50,000');
  expect(frame).not.toContain('App error');
});

test('keeps valid holdings, accepts numeric strings and backs up the rest', async () => {
  const holdings = [{ symbol: 'BTC', amount: '0.5' }, { amount: 3 }];
  app = startApp({ files: { 'portfolio.json': { holdings }, 'ui_state.json': { selectedType: 'portfolio' } } });
  const frame = await app.waitFor('PORTFOLIO');
  expect(frame).toContain('0.5000');
  expect(app.list().some(f => f.startsWith('portfolio.json.corrupt-'))).toBe(true);
});

test('saving keeps a symlinked file and its permissions', async () => {
  app = startApp();
  await app.waitFor('$50,000');
  const real = join(app.dir, 'real.json');
  writeFileSync(real, '{"holdings":[]}');
  chmodSync(real, 0o600);
  symlinkSync(real, join(app.dir, 'portfolio.json'));
  await addHolding();

  expect(lstatSync(join(app.dir, 'portfolio.json')).isSymbolicLink()).toBe(true);
  expect(statSync(real).mode & 0o777).toBe(0o600);
  expect(app.read('real.json').holdings).toHaveLength(1);
  expect(app.list().filter(f => f.endsWith('.tmp'))).toEqual([]);
});
