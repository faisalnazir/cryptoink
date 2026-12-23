// HTTP helper for the public market APIs: times out, rejects error statuses, and
// stops calling a host that has said we are over its rate limit.
export class HttpError extends Error {
  constructor(status, retryAfterMs) {
    super(`HTTP ${status}`);
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

const blockedUntil = new Map();
const DEFAULT_COOLDOWN_MS = 60000;

export async function fetchJson(url, { timeoutMs = 10000 } = {}) {
  const { host } = new URL(url);
  const wait = (blockedUntil.get(host) || 0) - Date.now();
  if (wait > 0) throw new HttpError(429, wait);

  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (res.status === 429 || res.status === 418) {
    const seconds = Number(res.headers.get('retry-after'));
    const cooldown = seconds > 0 ? seconds * 1000 : DEFAULT_COOLDOWN_MS;
    blockedUntil.set(host, Date.now() + cooldown);
    throw new HttpError(res.status, cooldown);
  }
  if (!res.ok) throw new HttpError(res.status);
  return res.json();
}

export function describeError(e) {
  if (e?.status === 429 || e?.status === 418) return 'Rate limited';
  if (e?.status) return `API error ${e.status}`;
  return 'Offline';
}
