import { test, expect, afterEach } from 'bun:test';
import { startApp, sleep } from './harness.js';

let app;
afterEach(async () => { await app?.stop(); app = null; });

const holdings = [
  { symbol: 'BTC', amount: 1, buyPrice: 40000, isStock: false },
  { symbol: 'MSTR', amount: 10, buyPrice: 100, isStock: true },
];
const start = (ui, scenario = 'portfolio-scenario.js') => {
  app = startApp({ scenario, files: { 'portfolio.json': { holdings }, 'ui_state.json': ui } });
};

test('a holding with no price is not shown as a total loss', async () => {
  start({ selectedType: 'portfolio' });
  const frame = await app.waitFor('excludes 1 unpriced');
  expect(frame).not.toContain('-100.0%');
  expect(frame).toContain('Total: $50,000');
});

test('an incomplete total is not recorded in the value history', async () => {
  start({ selectedType: 'portfolio' });
  await app.waitFor('$50,000');
  await sleep(500);
  expect(app.read('portfolio_history.json')).toBeUndefined();
});

test('a complete total is recorded', async () => {
  start({ selectedType: 'portfolio' }, 'market.js');
  await app.waitFor('Total: $51,000');
  await sleep(300);
  expect(app.read('portfolio_history.json').map(p => p.v)).toEqual([51000]);
});

test('value and profit follow the selected currency', async () => {
  start({ selectedType: 'portfolio', currency: 'GBP' }, 'market.js');
  const frame = await app.waitFor('£40,000'); // BTC value at 0.8 GBP per USD
  expect(frame).toContain('+£8,000');
  expect(frame).not.toContain('$');
});
