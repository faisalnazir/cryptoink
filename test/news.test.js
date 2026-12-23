import { test, expect, afterEach } from 'bun:test';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { startApp, sleep } from './harness.js';

let app, bin;
afterEach(async () => {
  await app?.stop();
  if (bin) rmSync(bin, { recursive: true, force: true });
  app = bin = null;
});

// Puts stand-in browser openers on PATH that record the arguments they receive
const openNews = async url => {
  bin = mkdtempSync(join(tmpdir(), 'cryptoink-open-'));
  for (const name of ['open', 'xdg-open']) {
    writeFileSync(join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$@" >> "${bin}/opened"\n`);
    chmodSync(join(bin, name), 0o755);
  }
  app = startApp({
    scenario: 'news-scenario.js',
    files: { 'ui_state.json': { selectedType: 'news' } },
    env: { PATH: `${bin}:${process.env.PATH}`, MOCK_NEWS_URL: url },
  });
  await app.waitFor('Headline one');
  await app.press('\r');
  await sleep(500);
  return existsSync(join(bin, 'opened')) ? readFileSync(join(bin, 'opened'), 'utf8') : null;
};

test('hands the link to the browser exactly as written, without shell expansion', async () => {
  const url = 'https://example.invalid/a?ref=$HOME';
  expect(await openNews(url)).toBe(`${url}\n`);
});

test('refuses links that are not web addresses', async () => {
  expect(await openNews('file:///etc/hostname')).toBeNull();
  await app.waitFor('Refused to open');
});
