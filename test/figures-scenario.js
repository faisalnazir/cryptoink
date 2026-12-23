import market, { quote } from './market.js';

const coin = (symbol, change, cap, change1h = 0) => ({
  symbol, name: symbol, current_price: 1, market_cap: cap, total_volume: 1e6,
  price_change_percentage_24h: change, price_change_percentage_1h_in_currency: change1h,
});

export default url => {
  const u = new URL(url);
  // previous candle: opened 100, closed 200; current candle: now 210
  if (u.pathname === '/api/v3/klines' && u.searchParams.get('limit') === '2') {
    return [[0, '100', '200', '100', '200'], [1, '200', '210', '200', '210']];
  }
  // one year of history for the chart, rising 100 -> 300
  if (u.pathname.includes('/finance/chart/')) return undefined;
  if (u.pathname.endsWith('/api/v3/global')) return { data: { market_cap_percentage: { btc: 58.3 } } };
  if (u.pathname.endsWith('/coins/markets')) {
    // CoinGecko keeps market-cap order whatever "order" asks for
    const big = [coin('btc', 1, 2e12), coin('flat', 0, 5e11), coin('winner', 40, 4e11, -9), coin('loser', -30, 3e11, 9)];
    const fillers = Array.from({ length: 60 }, (_, i) => coin(`f${i}`, i / 100, 1e9));
    return [...big, ...fillers, coin('btc', 500, 7)];
  }
  return market(url);
};
