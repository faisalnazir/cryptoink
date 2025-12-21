#!/usr/bin/env bun
import React, { useState, useEffect } from 'react';
import { render, Text, Box, useInput, Newline } from 'ink';
import Gradient from 'ink-gradient';
import BigText from 'ink-big-text';
import Spinner from 'ink-spinner';
import YahooFinance from 'yahoo-finance2';
const yahooFinance = new YahooFinance();

const TOP_50 = [
  'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'SOLUSDT', 'ADAUSDT', 'DOGEUSDT', 'TRXUSDT', 'AVAXUSDT', 'LINKUSDT',
  'DOTUSDT', 'MATICUSDT', 'SHIBUSDT', 'LTCUSDT', 'BCHUSDT', 'ATOMUSDT', 'UNIUSDT', 'XLMUSDT', 'ETCUSDT', 'NEARUSDT',
  'ICPUSDT', 'APTUSDT', 'FILUSDT', 'ARBUSDT', 'OPUSDT', 'VETUSDT', 'HBARUSDT', 'MKRUSDT', 'GRTUSDT', 'INJUSDT',
  'AAVEUSDT', 'ALGOUSDT', 'FTMUSDT', 'SANDUSDT', 'MANAUSDT', 'AXSUSDT', 'THETAUSDT', 'EGLDUSDT', 'XTZUSDT', 'EOSUSDT',
  'FLOWUSDT', 'NEOUSDT', 'CHZUSDT', 'APEUSDT', 'LDOUSDT', 'SNXUSDT', 'RUNEUSDT', 'CRVUSDT', 'KAVAUSDT', 'ZILUSDT'
];

const DAT_STOCKS = ['MSTR', 'COIN', 'MARA', 'RIOT', 'CLSK', 'HUT', 'BITF', 'HIVE', 'CIFR', 'BTBT', 'SMLR', 'BTDR', 'XXI'];

const INTERVALS = [
  { key: '1h', label: '1H', api: '1h', limit: 200 },
  { key: '4h', label: '4H', api: '4h', limit: 200 },
  { key: '1d', label: '1D', api: '1d', limit: 200 },
  { key: '1w', label: '1W', api: '1w', limit: 200 },
  { key: '1M', label: '1M', api: '1M', limit: 100 },
];

const THEMES = {
  cyber: { primary: '#00ffff', secondary: '#ff00ff', accent: '#ffff00', bull: '#00ff88', bear: '#ff3366', bg: '#0a0a1a' },
  matrix: { primary: '#00ff00', secondary: '#003300', accent: '#88ff88', bull: '#00ff00', bear: '#ff0000', bg: '#000000' },
  sunset: { primary: '#ff6b6b', secondary: '#feca57', accent: '#ff9ff3', bull: '#1dd1a1', bear: '#ee5a24', bg: '#2d3436' },
  ocean: { primary: '#74b9ff', secondary: '#0984e3', accent: '#81ecec', bull: '#00cec9', bear: '#d63031', bg: '#2d3436' },
};

function LineChart({ data, height = 12, logScale = false, theme }) {
  if (data.length < 2) return <Text color={theme.secondary}><Spinner type="dots" /> Loading chart...</Text>;
  const { columns = 80 } = process.stdout;
  const axisWidth = 12;
  const availableWidth = Math.max(20, columns - axisWidth - 6);
  const width = Math.min(data.length, Math.floor(availableWidth * 2));
  const samples = data.slice(-width);
  
  const transform = v => logScale ? Math.log10(v) : v;
  const invTransform = v => logScale ? Math.pow(10, v) : v;
  
  const transformed = samples.map(transform);
  const min = Math.min(...transformed);
  const max = Math.max(...transformed);
  const range = max - min || 1;
  
  const braille = (dots) => String.fromCharCode(0x2800 + dots);
  const cols = [];
  for (let i = 0; i < samples.length - 1; i += 2) {
    const col = [];
    for (let row = 0; row < height; row++) {
      let dots = 0;
      for (let dx = 0; dx < 2; dx++) {
        const idx = i + dx;
        if (idx >= samples.length) continue;
        const y = Math.floor(((transformed[idx] - min) / range) * (height * 4 - 1));
        const targetRow = height - 1 - Math.floor(y / 4);
        const dotY = 3 - (y % 4);
        if (targetRow === row) {
          dots |= dx === 0 ? (1 << [0,1,2,6][dotY]) : (1 << [3,4,5,7][dotY]);
        }
      }
      col.push(dots);
    }
    cols.push(col);
  }
  
  const trend = samples[samples.length - 1] >= samples[0];
  const trendColor = trend ? theme.bull : theme.bear;
  const formatPrice = v => v >= 1000 ? `$${(v/1000).toFixed(1)}k` : v >= 1 ? `$${v.toFixed(1)}` : `$${v.toFixed(4)}`;
  
  const lines = [];
  for (let row = 0; row < height; row++) {
    const yVal = invTransform(max - (row / (height - 1)) * range);
    const label = formatPrice(yVal).padStart(axisWidth);
    const chartLine = cols.map(col => braille(col[row])).join('');
    lines.push({ label, chartLine });
  }
  
  const realMin = invTransform(min), realMax = invTransform(max);
  return (
    <Box flexDirection="column">
      {lines.map((line, i) => (
        <Text key={i}><Text color={theme.secondary}>{line.label}</Text><Text color={theme.primary}>│</Text><Text color={trendColor}>{line.chartLine}</Text></Text>
      ))}
      <Text color={theme.secondary}>{' '.repeat(axisWidth)}<Text color={theme.primary}>└{'─'.repeat(Math.min(cols.length, availableWidth))}</Text></Text>
      <Text color={theme.accent}>  ▸ Low: ${realMin.toLocaleString()} │ High: ${realMax.toLocaleString()} │ {samples.length} pts {logScale ? '◉ LOG' : '○ LIN'}</Text>
    </Box>
  );
}

function CandlestickChart({ candles, height = 12, logScale = false, theme }) {
  if (!candles.length) return <Text color={theme.secondary}><Spinner type="dots" /> Loading chart...</Text>;
  const { columns = 80 } = process.stdout;
  const axisWidth = 12;
  const availableWidth = Math.max(20, columns - axisWidth - 6);
  const width = Math.min(candles.length, availableWidth);
  const data = candles.slice(-width);
  
  const transform = v => logScale ? Math.log10(v) : v;
  const invTransform = v => logScale ? Math.pow(10, v) : v;
  
  const allPrices = data.flatMap(c => [transform(c.h), transform(c.l)]);
  const min = Math.min(...allPrices);
  const max = Math.max(...allPrices);
  const range = max - min || 1;
  
  const scale = v => Math.floor(((transform(v) - min) / range) * (height - 1));
  const lines = Array(height).fill('').map(() => []);
  
  for (const candle of data) {
    const oPos = scale(candle.o), cPos = scale(candle.c);
    const hPos = scale(candle.h), lPos = scale(candle.l);
    const bull = candle.c >= candle.o;
    const bodyTop = Math.max(oPos, cPos), bodyBot = Math.min(oPos, cPos);
    
    for (let row = 0; row < height; row++) {
      let char = ' ';
      if (row >= bodyBot && row <= bodyTop) char = bull ? '█' : '▓';
      else if (row >= lPos && row <= hPos) char = '│';
      lines[row].push({ char, bull });
    }
  }
  
  const formatPrice = v => v >= 1000 ? `$${(v/1000).toFixed(1)}k` : v >= 1 ? `$${v.toFixed(1)}` : `$${v.toFixed(4)}`;
  const realMin = invTransform(min), realMax = invTransform(max);
  
  return (
    <Box flexDirection="column">
      {lines.reverse().map((row, i) => {
        const yVal = invTransform(max - (i / (height - 1)) * range);
        const label = formatPrice(yVal).padStart(axisWidth);
        return (
          <Text key={i}>
            <Text color={theme.secondary}>{label}</Text><Text color={theme.primary}>│</Text>
            {row.map((cell, j) => (
              <Text key={j} color={cell.char !== ' ' ? (cell.bull ? theme.bull : theme.bear) : undefined}>{cell.char}</Text>
            ))}
          </Text>
        );
      })}
      <Text color={theme.secondary}>{' '.repeat(axisWidth)}<Text color={theme.primary}>└{'─'.repeat(Math.min(data.length, availableWidth))}</Text></Text>
      <Text color={theme.accent}>  ▸ Low: ${realMin.toLocaleString()} │ High: ${realMax.toLocaleString()} │ {data.length} candles {logScale ? '◉ LOG' : '○ LIN'}</Text>
    </Box>
  );
}

function StockRow({ symbol, data, theme, selected }) {
  if (!data) return <Text color={theme.secondary}>{selected ? '▶ ' : '  '}○ {symbol.padEnd(5)} {'---'.padStart(9)}  {'---'.padStart(7)}</Text>;
  const { price, changePercent, marketState } = data;
  const color = changePercent >= 0 ? theme.bull : theme.bear;
  const arrow = changePercent >= 0 ? '▲' : '▼';
  const stateIcon = marketState === 'REGULAR' ? '●' : marketState === 'PRE' ? '◐' : marketState === 'POST' ? '◑' : '○';
  const stateColor = marketState === 'REGULAR' ? theme.bull : theme.accent;
  
  return (
    <Box>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{selected ? '▶ ' : '  '}</Text>
      <Text color={stateColor}>{stateIcon} </Text>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{symbol.padEnd(5)}</Text>
      <Text color="white">{('$' + price.toFixed(2)).padStart(9)}</Text>
      <Text color={color}> {arrow}{Math.abs(changePercent).toFixed(2).padStart(5)}%</Text>
    </Box>
  );
}

function PriceRow({ symbol, price, selected, theme, change }) {
  const name = symbol.replace('USDT', '');
  const pctChange = change || 0;
  const arrow = pctChange >= 0 ? '▲' : '▼';
  const color = pctChange >= 0 ? theme.bull : theme.bear;
  const priceStr = price < 0.01 ? price.toFixed(6) : price < 1 ? price.toFixed(4) : price.toFixed(2);
  
  return (
    <Box>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{selected ? '▶ ' : '  '}</Text>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{name.padEnd(5)}</Text>
      <Text color="white" dimColor={!selected}>{('$' + priceStr).padStart(11)}</Text>
      <Text color={color}> {arrow}{Math.abs(pctChange).toFixed(2).padStart(5)}%</Text>
    </Box>
  );
}

function StatusBar({ theme, loading }) {
  const time = new Date().toLocaleTimeString();
  return (
    <Box justifyContent="space-between" paddingX={1} width="100%">
      <Text color={theme.secondary}>
        {loading ? <><Spinner type="dots" /> Updating</> : <Text color={theme.bull}>● Live</Text>}
      </Text>
      <Text color={theme.secondary}>
        ↑↓ Nav  ←→ Time  <Text color={theme.accent}>Tab</Text> Crypto/Stock  <Text color={theme.accent}>C</Text> Chart  <Text color={theme.accent}>L</Text> Log  <Text color={theme.accent}>T</Text> Theme  <Text color={theme.accent}>Q</Text> Quit
      </Text>
      <Text color={theme.secondary}>⏱ {time}</Text>
    </Box>
  );
}

function App() {
  const [prices, setPrices] = useState({});
  const [prevPrices, setPrevPrices] = useState({});
  const [selected, setSelected] = useState('BTCUSDT');
  const [selectedType, setSelectedType] = useState('crypto'); // 'crypto' or 'stock'
  const [interval, setIntervalIdx] = useState(2);
  const [chartType, setChartType] = useState('candle');
  const [candles, setCandles] = useState([]);
  const [allCandles, setAllCandles] = useState({});
  const [stockCandles, setStockCandles] = useState([]);
  const [logScale, setLogScale] = useState(false);
  const [themeIdx, setThemeIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [stocks, setStocks] = useState({});
  const [error, setError] = useState(null);

  const themeNames = Object.keys(THEMES);
  const theme = THEMES[themeNames[themeIdx]];

  useInput((input, key) => {
    if (key.tab) {
      setSelectedType(t => t === 'crypto' ? 'stock' : 'crypto');
      if (selectedType === 'crypto') setSelected(DAT_STOCKS[0]);
      else setSelected('BTCUSDT');
    }
    if (selectedType === 'crypto') {
      const sorted = TOP_50.filter(s => prices[s]);
      const idx = sorted.indexOf(selected);
      if (key.upArrow && idx > 0) setSelected(sorted[idx - 1]);
      if (key.downArrow && idx < sorted.length - 1) setSelected(sorted[idx + 1]);
    } else {
      const idx = DAT_STOCKS.indexOf(selected);
      if (key.upArrow && idx > 0) setSelected(DAT_STOCKS[idx - 1]);
      if (key.downArrow && idx < DAT_STOCKS.length - 1) setSelected(DAT_STOCKS[idx + 1]);
    }
    if (key.leftArrow) setIntervalIdx(i => Math.max(0, i - 1));
    if (key.rightArrow) setIntervalIdx(i => Math.min(INTERVALS.length - 1, i + 1));
    if (input === 'c') setChartType(t => t === 'candle' ? 'line' : 'candle');
    if (input === 'l') setLogScale(s => !s);
    if (input === 't') setThemeIdx(i => (i + 1) % themeNames.length);
    if (input === 'q') process.exit(0);
  });

  useEffect(() => {
    const fetchPrices = async () => {
      try {
        const res = await fetch('https://api.binance.com/api/v3/ticker/price');
        const data = await res.json();
        const filtered = Object.fromEntries(
          data.filter(t => TOP_50.includes(t.symbol)).map(t => [t.symbol, parseFloat(t.price)])
        );
        setPrevPrices(prices);
        setPrices(filtered);
        setLoading(false);
      } catch (e) { setError(e.message); }
    };
    fetchPrices();
    const id = setInterval(fetchPrices, 3000);
    return () => clearInterval(id);
  }, [prices]);

  useEffect(() => {
    const fetchStocks = async () => {
      try {
        const results = await Promise.all(
          DAT_STOCKS.map(async (symbol) => {
            try {
              const quote = await yahooFinance.quote(symbol);
              if (quote) {
                return [symbol, {
                  price: quote.regularMarketPrice || quote.preMarketPrice || quote.postMarketPrice || 0,
                  change: quote.regularMarketChange || 0,
                  changePercent: quote.regularMarketChangePercent || 0,
                  marketState: quote.marketState || 'CLOSED'
                }];
              }
            } catch {}
            return null;
          })
        );
        const stockData = Object.fromEntries(results.filter(Boolean));
        if (Object.keys(stockData).length > 0) setStocks(stockData);
      } catch {}
    };
    fetchStocks();
    const id = setInterval(fetchStocks, 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const fetchCandles = async () => {
      if (selectedType !== 'crypto') return;
      try {
        const { api, limit } = INTERVALS[interval];
        const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=${selected}&interval=${api}&limit=${limit}`);
        const data = await res.json();
        const parsed = data.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4] }));
        setCandles(parsed);
      } catch (e) { setError(e.message); }
    };
    fetchCandles();
    const id = setInterval(fetchCandles, 10000);
    return () => clearInterval(id);
  }, [selected, interval, selectedType]);

  useEffect(() => {
    const fetchStockCandles = async () => {
      if (selectedType !== 'stock') return;
      try {
        const intervals = ['1h', '1h', '1d', '1wk', '1mo'];
        const now = new Date();
        const periods = [
          new Date(now - 2 * 24 * 60 * 60 * 1000),
          new Date(now - 7 * 24 * 60 * 60 * 1000),
          new Date(now - 365 * 24 * 60 * 60 * 1000),
          new Date(now - 5 * 365 * 24 * 60 * 60 * 1000),
          new Date(now - 10 * 365 * 24 * 60 * 60 * 1000),
        ];
        const result = await yahooFinance.chart(selected, {
          interval: intervals[interval],
          period1: periods[interval],
        });
        if (result?.quotes?.length) {
          const parsed = result.quotes.map(q => ({ 
            o: q.open, h: q.high, l: q.low, c: q.close 
          })).filter(q => q.o && q.c);
          setStockCandles(parsed);
        }
      } catch (e) { console.error(e); }
    };
    fetchStockCandles();
    const id = setInterval(fetchStockCandles, 60000);
    return () => clearInterval(id);
  }, [selected, interval, selectedType]);

  useEffect(() => {
    const fetchAllCandles = async () => {
      try {
        const { api } = INTERVALS[interval];
        const results = {};
        await Promise.all(TOP_50.map(async (symbol) => {
          try {
            const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${api}&limit=2`);
            const data = await res.json();
            if (data.length >= 2) {
              const open = +data[0][1];
              const close = +data[data.length - 1][4];
              results[symbol] = ((close - open) / open) * 100;
            }
          } catch {}
        }));
        setAllCandles(results);
      } catch {}
    };
    fetchAllCandles();
    const id = setInterval(fetchAllCandles, 30000);
    return () => clearInterval(id);
  }, [interval]);

  if (error) return <Text color="red">⚠ Error: {error}</Text>;

  const sorted = TOP_50.filter(s => prices[s]);
  const col1 = sorted.slice(0, 17);
  const col2 = sorted.slice(17, 34);
  const col3 = sorted.slice(34, 50);
  const currentPrice = selectedType === 'crypto' ? prices[selected] : stocks[selected]?.price;
  const chartData = selectedType === 'crypto' ? candles : stockCandles;
  const priceChange = chartData.length > 1 ? ((chartData[chartData.length-1].c - chartData[0].o) / chartData[0].o * 100) : 0;
  const displaySymbol = selectedType === 'crypto' ? selected.replace('USDT', '') + '/USDT' : selected;

  return (
    <Box flexDirection="column" width="100%">
      {/* Header */}
      <Box borderStyle="bold" borderColor={theme.primary} paddingX={1} justifyContent="center" width="100%">
        <Gradient name="rainbow">
          <BigText text="CryptoInk" font="chrome" />
        </Gradient>
      </Box>

      {/* Main Content */}
      <Box flexGrow={1} width="100%">
        {/* Price List */}
        <Box flexDirection="column" borderStyle="round" borderColor={theme.primary} paddingX={1} marginRight={1} flexGrow={1}>
          <Box justifyContent="center" marginBottom={1}>
            <Text color={theme.accent} bold>━━━ TOP 50 CRYPTOCURRENCIES ━━━</Text>
          </Box>
          <Box>
            <Box flexDirection="column" marginRight={1}>
              {col1.map(sym => <PriceRow key={sym} symbol={sym} price={prices[sym]} selected={selected === sym} theme={theme} change={allCandles[sym]} />)}
            </Box>
            <Box flexDirection="column" marginRight={1}>
              {col2.map(sym => <PriceRow key={sym} symbol={sym} price={prices[sym]} selected={selected === sym} theme={theme} change={allCandles[sym]} />)}
            </Box>
            <Box flexDirection="column">
              {col3.map(sym => <PriceRow key={sym} symbol={sym} price={prices[sym]} selected={selected === sym} theme={theme} change={allCandles[sym]} />)}
            </Box>
          </Box>
        </Box>

        {/* DAT Stocks */}
        <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1} width={32}>
          <Box justifyContent="center" marginBottom={1}>
            <Text color={theme.accent} bold>━━ DAT STOCKS ━━</Text>
          </Box>
          <Text dimColor>● Live ◐ Pre ◑ Post ○ Closed</Text>
          {DAT_STOCKS.map(sym => <StockRow key={sym} symbol={sym} data={stocks[sym]} theme={theme} selected={selectedType === 'stock' && selected === sym} />)}
        </Box>
      </Box>

      {/* Chart Section */}
      <Box flexDirection="column" borderStyle="round" borderColor={theme.secondary} paddingX={1} flexGrow={1} width="100%">
        <Box justifyContent="space-between" marginBottom={1}>
          <Box>
            <Text color={theme.accent} bold> {chartType === 'candle' ? '📊' : '📈'} </Text>
            <Text color={theme.primary} bold>{displaySymbol}</Text>
            <Text color={theme.secondary}> </Text>
            {currentPrice && <Text color="white" bold>${currentPrice.toLocaleString()} </Text>}
            <Text color={priceChange >= 0 ? theme.bull : theme.bear} bold>
              {priceChange >= 0 ? '▲' : '▼'} {Math.abs(priceChange).toFixed(2)}%
            </Text>
          </Box>
          <Box>
            {INTERVALS.map((int, i) => (
              <Text key={int.key}>
                <Text color={i === interval ? theme.accent : theme.secondary} bold={i === interval} inverse={i === interval}> {int.label} </Text>
              </Text>
            ))}
          </Box>
          <Text color={theme.secondary}>
            Theme: <Text color={theme.accent} bold>{themeNames[themeIdx].toUpperCase()}</Text>
          </Text>
        </Box>
        {chartType === 'candle' 
          ? <CandlestickChart candles={chartData} logScale={logScale} theme={theme} />
          : <LineChart data={chartData.map(c => c.c)} logScale={logScale} theme={theme} />
        }
      </Box>

      {/* Status Bar */}
      <Box borderStyle="single" borderColor={theme.secondary} width="100%">
        <StatusBar theme={theme} loading={loading} />
      </Box>
    </Box>
  );
}

render(<App />);
