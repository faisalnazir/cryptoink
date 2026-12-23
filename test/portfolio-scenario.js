import market from './market.js';

// Stock quotes are unavailable; crypto and the GBP rate work
export default url => {
  const u = new URL(url);
  if (u.pathname.endsWith('/finance/quote') && !u.searchParams.get('symbols').startsWith('GBP')) return new Response('{}', { status: 500 });
  return market(url);
};
