import { test, expect, afterEach } from 'bun:test';
import { writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { startApp, sleep } from './harness.js';

let app;
afterEach(async () => { await app?.stop(); app = null; });

// Creating or removing `<config dir>/<flag>` switches the fake network's behaviour.
const flag = (name, on = true) => {
  const file = join(app.dir, name);
  if (on) writeFileSync(file, ''); else rmSync(file);
};

test('keeps the last prices and says so when the network drops, then recovers', async () => {
  app = startApp({ scenario: 'network-scenario.js' });
  await app.waitFor('$50,000');

  flag('offline');
  const down = await app.waitFor('Offline');
  expect(down).toContain('$50,000');
  expect(down).toContain('prices from');

  flag('offline', false);
  await app.waitFor(f => f.includes('● Live') && !f.includes('Offline'));
});

test('says so when it starts without a network', async () => {
  app = startApp({ scenario: 'network-scenario.js', files: { offline: '' } });
  const frame = await app.waitFor('no prices yet');
  expect(frame).toContain('Offline');
});

test('backs off instead of crashing when rate limited', async () => {
  app = startApp({ scenario: 'network-scenario.js' });
  await app.waitFor('$50,000');

  flag('ratelimit');
  const limited = await app.waitFor('Rate limited');
  expect(limited).toContain('$50,000');

  // Retry-After is honoured: nothing calls the host during the cool-down
  await sleep(200);
  const before = app.read('binance_calls');
  await sleep(600);
  expect(app.read('binance_calls')).toBe(before);

  flag('ratelimit', false);
  await app.waitFor(f => f.includes('● Live') && !f.includes('Rate limited'), 15000);
}, 30000);

test('fundamentals screen reports an error response instead of crashing', async () => {
  app = startApp({ scenario: 'network-scenario.js', files: { 'ui_state.json': { selectedType: 'fundamentals' } } });
  const frame = await app.waitFor('unavailable');
  expect(frame).not.toContain('App error');
});

test('live mode reconnects after the socket closes', async () => {
  app = startApp({ scenario: 'network-scenario.js', args: ['live'] });
  await app.waitFor('Realtime (WS)');
  await app.waitFor('$50,000');

  flag('dropsocket');
  await app.waitFor('Reconnecting');
  flag('dropsocket', false);
  await app.waitFor(f => f.includes('Realtime (WS)') && !f.includes('Reconnecting'), 15000);
}, 30000);
