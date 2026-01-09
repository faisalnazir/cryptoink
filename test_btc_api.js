
const fetch = require('node-fetch'); // Bun has built-in fetch, but just in case. Actually Bun runs JS directly.

async function test() {
  try {
    const res = await fetch('https://api.blockchain.info/stats');
    const data = await res.json();
    console.log('Stats:', JSON.stringify(data, null, 2));

    const chartRes = await fetch('https://api.blockchain.info/charts/hash-rate?timespan=30days&format=json');
    const chartData = await chartRes.json();
    console.log('Chart Pts:', chartData.values.length);
    console.log('Sample:', chartData.values[0]);
  } catch (e) {
    console.error(e);
  }
}
test();
