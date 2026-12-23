// Runs install.sh and update.sh in a throwaway HOME. The GitHub URL is redirected
// to a local repository and `bun` is a stand-in, so nothing touches the network.
import { test, expect, beforeEach, afterEach } from 'bun:test';
import { spawn, spawnSync } from 'child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const root = join(import.meta.dir, '..');
let dir, home, source, tools;

const sh = (cmd, args, options = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...options });
const git = (...args) => {
  const r = sh('git', ['-C', source, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args]);
  if (r.status !== 0) throw new Error(r.stderr);
};
// System directories only, so that shell shims on the developer's PATH are not picked up
const which = name => sh('bash', ['-c', `command -v ${name}`], { env: { PATH: '/usr/local/bin:/usr/bin:/bin' } }).stdout.trim();

// A PATH holding only the named system tools
const useTools = names => {
  tools = join(dir, `tools-${names.length}`);
  mkdirSync(tools);
  for (const n of names) symlinkSync(which(n), join(tools, n));
};
const fakeBun = () => {
  writeFileSync(join(tools, 'bun'), `#!/bin/bash
if [ "$1" = build ]; then [ -z "$FAIL_BUILD" ] || exit 1; cp "${which('sleep')}" cryptoink; fi
`);
  chmodSync(join(tools, 'bun'), 0o755);
};
const run = (script, env = {}) => sh(which('bash'), [join(root, script)], { env: { HOME: home, PATH: tools, ...env }, cwd: home });
const binary = () => join(home, '.local', 'bin', 'cryptoink');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cryptoink-install-'));
  home = join(dir, 'home');
  source = join(dir, 'source');
  mkdirSync(home);
  mkdirSync(source);
  for (const f of ['install.sh', 'update.sh', 'package.json', 'bun.lock']) copyFileSync(join(root, f), join(source, f));
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  writeFileSync(join(home, '.gitconfig'), `[url "${source}"]\n\tinsteadOf = https://github.com/faisalnazir/cryptoink.git\n`);
  useTools(['bash', 'git', 'cp', 'mv', 'rm', 'mkdir', 'chmod', 'dirname', 'date']);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('installs on a fresh machine', () => {
  fakeBun();
  const r = run('install.sh');
  expect(r.status).toBe(0);
  expect(existsSync(binary())).toBe(true);
});

test('updates while CryptoInk is running', async () => {
  fakeBun();
  expect(run('install.sh').status).toBe(0);
  const running = spawn(binary(), ['20']);
  await new Promise(r => running.on('spawn', r));
  try {
    const r = run('update.sh');
    expect(r.stderr).not.toContain('Text file busy');
    expect(r.status).toBe(0);
    expect(readdirSync(join(home, '.local', 'bin'))).toEqual(['cryptoink']);
  } finally {
    running.kill();
  }
});

test('updates even if the lockfile was rewritten locally and the bin folder is gone', () => {
  fakeBun();
  expect(run('install.sh').status).toBe(0);
  writeFileSync(join(home, '.cryptoink', 'repo', 'bun.lock'), 'changed locally');
  writeFileSync(join(source, 'bun.lock'), 'changed upstream');
  git('commit', '-qam', 'bump');
  rmSync(join(home, '.local'), { recursive: true });

  expect(run('update.sh').status).toBe(0);
  expect(existsSync(binary())).toBe(true);
});

test('recovers from an interrupted download', () => {
  fakeBun();
  mkdirSync(join(home, '.cryptoink', 'repo'), { recursive: true });
  writeFileSync(join(home, '.cryptoink', 'repo', 'partial'), '');
  expect(run('install.sh').status).toBe(0);
  expect(existsSync(binary())).toBe(true);
});

test('a failed build leaves the installed version alone', () => {
  fakeBun();
  expect(run('install.sh').status).toBe(0);
  const r = run('update.sh', { FAIL_BUILD: '1' });
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('installed version is unchanged');
  expect(existsSync(binary())).toBe(true);
});

test('names a missing prerequisite before installing anything', () => {
  // no bun, curl or unzip on this PATH
  const r = run('install.sh');
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain("'curl' is required");
  expect(existsSync(join(home, '.cryptoink'))).toBe(false);
});

test('a partially downloaded installer does nothing', () => {
  fakeBun();
  const script = sh('bash', ['-c', `head -n -3 "${join(root, 'install.sh')}"`]).stdout;
  sh(which('bash'), [], { input: script, env: { HOME: home, PATH: tools }, cwd: home });
  expect(existsSync(join(home, '.cryptoink'))).toBe(false);
});
