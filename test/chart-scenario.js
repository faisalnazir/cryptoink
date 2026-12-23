import market from './market.js';

const series = (price, n = 60) => Array.from({ length: n }, (_, i) => [i, String(price), String(price), String(price), String(price)]);

export default async url => {
  const u = new URL(url);
  if (u.pathname === '/api/v3/klines' && u.searchParams.get('limit') === '500') {
    const symbol = u.searchParams.get('symbol');
    // ETH candles never arrive; BTC 1h candles arrive late
    if (symbol === 'ETHUSDT') return new Promise(() => {});
    if (u.searchParams.get('interval') === '1h') {
      await new Promise(r => setTimeout(r, 700));
      return series(11111);
    }
    return series(u.searchParams.get('interval') === '4h' ? 44444 : 77777);
  }
  if (u.pathname.includes('/finance/chart/')) return new Response('{}', { status: 500 });
  return market(url);
};
