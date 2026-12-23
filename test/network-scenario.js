import { existsSync, writeFileSync } from 'fs';
import { join } from 'path';
import market, { PRICES } from './market.js';

const dir = join(process.env.HOME, '.cryptoink');
const has = name => existsSync(join(dir, name));
let binanceCalls = 0;

globalThis.WebSocket = class {
  constructor() {
    setTimeout(() => {
      this.onopen?.();
      this.timer = setInterval(() => {
        if (has('dropsocket')) return this.close();
        this.onmessage?.({ data: JSON.stringify(Object.entries(PRICES).map(([s, c]) => ({ s, c: String(c) }))) });
      }, 50);
    }, 10);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    this.onclose?.();
  }
};

export default url => {
  if (url.includes('api.binance.com')) writeFileSync(join(dir, 'binance_calls'), String(++binanceCalls));
  if (has('offline')) throw new TypeError('fetch failed');
  if (url.includes('api.binance.com') && has('ratelimit')) {
    return new Response('{"code":-1003}', { status: 429, headers: { 'retry-after': '2' } });
  }
  if (url.includes('blockchain.info')) return new Response('{"error":"nope"}', { status: 500 });
  return market(url);
};
