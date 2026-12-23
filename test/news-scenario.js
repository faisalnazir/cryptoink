import market from './market.js';

export default url => {
  if (url.includes('cryptocompare.com')) {
    return { Data: [{ title: 'Headline one', source: 'test', published_on: 1700000000, url: process.env.MOCK_NEWS_URL, body: 'x' }] };
  }
  return market(url);
};
