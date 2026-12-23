import { test, expect, afterEach } from 'bun:test';
import { startApp } from './harness.js';

let app;
afterEach(async () => { await app?.stop(); app = null; });

test('starts, shows mocked crypto and stock prices, and quits cleanly', async () => {
  app = startApp();
  const frame = await app.waitFor(/MSTR\s+\$100/);
  expect(frame).toContain('$50,000');
  await app.press('q');
  expect(await app.exited).toBe(0);
});
