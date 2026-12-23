import { test, expect, afterEach } from 'bun:test';
import { startApp } from './harness.js';

let app;
afterEach(async () => { await app?.stop(); app = null; });

const start = ui => { app = startApp({ scenario: 'figures-scenario.js', files: ui ? { 'ui_state.json': ui } : {} }); };
const gainers = () => start({ selectedType: 'gainers' });
const order = (frame, ...names) => names.map(n => frame.indexOf(n));

test('the list shows change since the previous close', async () => {
  start();
  // (210 - 200) / 200, not (210 - 100) / 100
  const frame = await app.waitFor(/BTC .*▲5\.00%/);
  expect(frame).not.toContain('110.00%');
});

test('BTC dominance comes from total market cap, not one exchange\'s volume', async () => {
  start();
  await app.waitFor('BTC.D: 58.3%');
});

test('market cap belongs to the largest coin with that ticker', async () => {
  start();
  await app.waitFor(/BTC .*2\.0T/);
});

test('gainers are ranked by change and losers are listed', async () => {
  gainers();
  const frame = await app.waitFor('WINNER  ');
  expect(frame).toContain('LOSER  ');
  const [winner, flat, loser] = order(frame, 'WINNER  ', 'FLAT', 'LOSER  ');
  expect(winner).toBeLessThan(loser);
  expect(flat === -1 || flat > winner).toBe(true);
});

test('D re-ranks by the chosen timeframe', async () => {
  gainers();
  await app.waitFor('WINNER  ');
  await app.press('d', 'd'); // 24h -> 7d -> 1h
  await app.waitFor(f => f.includes('D:1H') && f.indexOf('LOSER  ') >= 0 && f.indexOf('LOSER  ') < f.indexOf('WINNER  '));
});

test('a selected stock row shows the same day change as the others', async () => {
  start({ selectedType: 'stock', selected: 'MSTR' });
  await app.waitFor(/▶●MSTR\s+\$100\s+▲2\.00%/);
});
