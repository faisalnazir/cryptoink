import YahooFinance from 'yahoo-finance2';

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

async function test() {
  console.log('Testing yahoo-finance2...');
  
  try {
    console.log('\n1. Fetching single stock (AAPL)...');
    const quote = await yahooFinance.quote('AAPL');
    console.log('Result:', {
      symbol: quote.symbol,
      price: quote.regularMarketPrice,
      change: quote.regularMarketChange,
      marketState: quote.marketState
    });
  } catch (e) {
    console.error('ERROR fetching AAPL:', e.message);
  }

  try {
    console.log('\n2. Fetching multiple stocks...');
    const symbols = ['AAPL', 'MSFT', 'GOOGL', 'TSLA'];
    const quotes = await yahooFinance.quote(symbols);
    const arr = Array.isArray(quotes) ? quotes : [quotes];
    console.log(`Got ${arr.length} quotes`);
    arr.forEach(q => {
      console.log(`  ${q.symbol}: ${q.regularMarketPrice} (${q.marketState})`);
    });
  } catch (e) {
    console.error('ERROR fetching multiple:', e.message);
  }

  try {
    console.log('\n3. Fetching with no-cache...');
    const quote = await yahooFinance.quote('AAPL', { validateSymbol: true, httpOptions: { headers: { 'Cache-Control': 'no-cache' } } });
    console.log('AAPL price:', quote.regularMarketPrice);
  } catch (e) {
    console.error('ERROR with no-cache:', e.message);
  }
}

test();
