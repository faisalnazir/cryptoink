// Fixed market data shared by the test scenarios. No request leaves the machine.
export const PRICES = { BTCUSDT: 50000, ETHUSDT: 2500, SOLUSDT: 100 };

export const STOCK_PRICE = 100;

// Enough of a Yahoo quote to pass yahoo-finance2's schema validation.
export const quote = symbol => ({
  symbol, quoteType: 'EQUITY', language: 'en-US', region: 'US', typeDisp: 'Equity', triggerable: true,
  currency: 'USD', exchange: 'NMS', fullExchangeName: 'NasdaqGS', market: 'us_market', marketState: 'REGULAR',
  tradeable: false, exchangeTimezoneName: 'America/New_York', exchangeTimezoneShortName: 'EST', gmtOffSetMilliseconds: -18000000,
  esgPopulated: false, sourceInterval: 15, exchangeDataDelayedBy: 0, priceHint: 2, shortName: symbol,
  regularMarketPrice: symbol === 'GBPUSD=X' ? 1.25 : STOCK_PRICE, regularMarketChange: 2, regularMarketChangePercent: 2,
});

export default function market(url) {
  const u = new URL(url);
  if (u.hostname === 'fc.yahoo.com' || u.hostname === 'finance.yahoo.com') return new Response('', { headers: { 'set-cookie': 'A3=test; Domain=.yahoo.com; Path=/' } });
  if (u.pathname.endsWith('/getcrumb')) return new Response('testcrumb');
  if (u.pathname.endsWith('/finance/quote')) return { quoteResponse: { result: u.searchParams.get('symbols').split(',').map(quote), error: null } };
  if (u.pathname === '/api/v3/ticker/price') return Object.entries(PRICES).map(([symbol, p]) => ({ symbol, price: String(p) }));
  if (u.pathname === '/api/v3/ticker/24hr') return Object.entries(PRICES).map(([symbol, p]) => ({ symbol, lastPrice: String(p), quoteVolume: '2000000000', priceChangePercent: '1.5', count: 10 }));
  if (u.pathname === '/api/v3/klines') {
    const p = PRICES[u.searchParams.get('symbol')] ?? 10;
    const n = Math.min(Number(u.searchParams.get('limit')), 60);
    return Array.from({ length: n }, (_, i) => [i * 86400000, String(p), String(p * 1.01), String(p * 0.99), String(p)]);
  }
  if (u.hostname === 'api.alternative.me') return { data: [{ value: '55' }] };
  if (u.pathname.endsWith('/coins/markets')) return [{ symbol: 'btc', name: 'Bitcoin', current_price: 50000, market_cap: 1e12, total_volume: 1e9, price_change_percentage_24h: 1 }];
  return undefined;
}
