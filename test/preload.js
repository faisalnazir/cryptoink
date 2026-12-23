// Test-only preload: fakes a TTY and replaces the network before the app loads.
// MOCK_SCENARIO points at a module whose default export is (url) => body | Response.
const { default: scenario } = await import(process.env.MOCK_SCENARIO);

process.stdin.isTTY = true;
process.stdin.setRawMode = () => process.stdin;
process.stdout.isTTY = true;
Object.defineProperty(process.stdout, 'columns', { value: Number(process.env.MOCK_COLUMNS || 160), configurable: true });
Object.defineProperty(process.stdout, 'rows', { value: Number(process.env.MOCK_ROWS || 45), configurable: true });

// Shorten the app's polling intervals so tests do not wait for real time.
const realSetInterval = globalThis.setInterval;
globalThis.setInterval = (fn, ms, ...a) => realSetInterval(fn, ms >= 5000 ? Math.max(100, ms / 25) : ms, ...a);

const realFetch = globalThis.fetch;
globalThis.fetch = async (input) => {
  const url = String(input?.url ?? input);
  if (!url.startsWith('http')) return realFetch(input);
  const out = await scenario(url);
  if (out instanceof Response) return out;
  return new Response(JSON.stringify(out ?? {}), { status: out === undefined ? 404 : 200, headers: { 'content-type': 'application/json' } });
};
