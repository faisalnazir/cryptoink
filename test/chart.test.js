import { test, expect, afterEach } from 'bun:test';
import { startApp, sleep } from './harness.js';

let app;
afterEach(async () => { await app?.stop(); app = null; });

test('another symbol\'s candles are not shown while the new ones load', async () => {
  app = startApp({ scenario: 'chart-scenario.js' });
  await app.waitFor('High: $77,777');
  await app.press('\x1b[B'); // down: ETH
  const frame = await app.waitFor('ETH/USDT');
  expect(frame).not.toContain('77,777');
  expect(frame).toContain('Loading chart');
});

test('a late reply for an old timeframe does not replace the current chart', async () => {
  app = startApp({ scenario: 'chart-scenario.js', files: { 'ui_state.json': { interval: 0 } } });
  await app.waitFor('BTC/USDT');
  await app.press('\x1b[C'); // right: 4H, while the 1H request is still pending
  await app.waitFor('High: $50,000');
  await app.waitFor('44,444');
  await sleep(1000);
  expect(app.frame()).toContain('44,444');
  expect(app.frame()).not.toContain('11,111');
});

test('says when a stock has no chart data', async () => {
  app = startApp({ scenario: 'chart-scenario.js', files: { 'ui_state.json': { selectedType: 'stock', selected: 'MSTR' } } });
  await app.waitFor('No chart data for MSTR');
});
