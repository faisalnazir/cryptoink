import { test, expect, afterEach } from 'bun:test';
import { startApp, sleep } from './harness.js';

let app;
afterEach(async () => { await app?.stop(); app = null; });

// Mocked prices: BTC 50000, ETH 2500
const start = alerts => { app = startApp({ files: { 'alerts.json': alerts } }); };

test('alerts that fire together are all reported and all removed', async () => {
  start([
    { symbol: 'BTC', target: 45000, startPrice: 40000 },
    { symbol: 'ETH', target: 3000, startPrice: 3500 },
    { symbol: 'SOL', target: 500, startPrice: 90 },
  ]);
  const frame = await app.waitFor('🔔');
  expect(frame).toContain('BTC rose to $50,000');
  expect(frame).toContain('ETH fell to $2,500');
  await sleep(500);
  expect(app.read('alerts.json')).toEqual([{ symbol: 'SOL', target: 500, startPrice: 90 }]);
});

test('an alert set before the price loaded does not fire at once', async () => {
  start([{ symbol: 'BTC', target: 45000, startPrice: 0 }]);
  await app.waitFor('$50,000');
  await sleep(500);
  expect(app.frame()).not.toContain('🔔');
  expect(app.read('alerts.json')).toEqual([{ symbol: 'BTC', target: 45000, startPrice: 50000 }]);
});

test('an alert at the current price fires', async () => {
  start([{ symbol: 'BTC', target: 50000, startPrice: 50000 }]);
  await app.waitFor('🔔');
});

test('a fired alert stays through other notices until dismissed', async () => {
  start([{ symbol: 'BTC', target: 45000, startPrice: 40000 }]);
  await app.waitFor('🔔');
  await app.press('+', 'z', '\r'); // shows a 2 second "Added" notice
  await sleep(2500);
  expect(app.frame()).toContain('🔔');
  await app.press('\x1b');
  await app.waitFor(f => !f.includes('🔔'));
});
