import { test, expect, afterEach } from 'bun:test';
import { startApp, sleep } from './harness.js';

let app;
afterEach(async () => { await app?.stop(); app = null; });

const start = async options => { app = startApp(options); await app.waitFor('$50,000'); };
const running = async () => Promise.race([app.exited.then(() => false), sleep(300).then(() => true)]);

test('h and q can be typed when adding an asset', async () => {
  await start();
  await app.press('+', 'h', 'q', '\r');
  expect(await running()).toBe(true);
  expect(app.read('custom_assets.json').cryptos).toEqual(['HQ']);
});

test('h can be typed in search', async () => {
  await start();
  await app.press('/', 'e', 't', 'h');
  const frame = await app.waitFor('/ETH_');
  expect(frame).not.toContain('CRYPTOINK HELP');
});

test('a pasted amount with a thousands separator is not truncated', async () => {
  await start();
  await app.press('p', '1,000', '\r');
  await sleep(200);
  expect(app.read('portfolio.json').holdings[0].amount).toBe(1000);
});

test('G cycles USD, GBP, BTC in order', async () => {
  await start();
  await app.press('g');
  await app.waitFor('│ GBP');
  await app.press('g');
  await app.waitFor('│ BTC ');
  await app.press('g');
  await app.waitFor('│ USD');
});

test.each(['portfolio', 'gainers', 'correlation'])('H shows help on the %s screen', async selectedType => {
  app = startApp({ files: { 'ui_state.json': { selectedType } } });
  await app.waitFor('● Live');
  await app.press('h');
  await app.waitFor('CRYPTOINK HELP');
  await app.press('h');
  await app.waitFor(f => !f.includes('CRYPTOINK HELP'));
});

test('q still quits', async () => {
  await start();
  await app.press('q');
  expect(await app.exited).toBe(0);
});
