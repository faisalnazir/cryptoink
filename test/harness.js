// Runs the real app in a child process with mocked network and a fake TTY.
import { spawn } from 'child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const root = join(import.meta.dir, '..');
const FRAME_BREAK = /(?:\x1b\[2K(?:\x1b\[1A)?)+\x1b\[G|\x1b\[2J\x1b\[3J\x1b\[H/;
const ANSI = /\x1b\[[0-9;?]*[a-zA-Z]/g;

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function startApp({ scenario = 'market.js', files = {}, columns = 160, rows = 45, args = [], env = {} } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'cryptoink-test-'));
  const dir = join(home, '.cryptoink');
  mkdirSync(dir);
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));
  const childEnv = { ...process.env, HOME: home, MOCK_SCENARIO: join(root, 'test', scenario), MOCK_COLUMNS: String(columns), MOCK_ROWS: String(rows), FORCE_COLOR: '0', ...env };
  delete childEnv.CI;
  delete childEnv.XDG_CONFIG_HOME;
  const child = spawn(process.execPath, ['--preload', join(root, 'test', 'preload.js'), join(root, 'src', 'cli.jsx'), ...args], { cwd: root, env: childEnv });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  const exited = new Promise(r => child.on('exit', r));

  const frame = () => out.split(FRAME_BREAK).map(s => s.replace(ANSI, '')).filter(s => s.trim()).pop() || '';

  return {
    dir,
    exited,
    frame,
    output: () => out.replace(ANSI, ''),
    async waitFor(match, timeout = 8000) {
      const test = typeof match === 'function' ? match : f => (match instanceof RegExp ? match.test(f) : f.includes(match));
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        if (test(frame())) return frame();
        await sleep(25);
      }
      throw new Error(`Timed out waiting for ${match}. Last frame:\n${frame()}`);
    },
    async press(...keys) {
      for (const k of keys) { child.stdin.write(k); await sleep(80); }
    },
    read: name => (existsSync(join(dir, name)) ? JSON.parse(readFileSync(join(dir, name), 'utf8')) : undefined),
    list: () => readdirSync(dir),
    async stop() {
      child.kill('SIGKILL');
      await exited;
      rmSync(home, { recursive: true, force: true });
    },
  };
}
