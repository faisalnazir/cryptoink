#!/usr/bin/env bun
import React, { useState, useEffect } from 'react';
import { render, Text, Box, useInput, Newline } from 'ink';
import Gradient from 'ink-gradient';
import BigText from 'ink-big-text';
import Spinner from 'ink-spinner';
import YahooFinance from 'yahoo-finance2';
const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

const CRYPTO_ICONS = {
  BTC: '₿', ETH: 'Ξ', BNB: '◈', XRP: '✕', SOL: '◎', ADA: '₳', DOGE: 'Ð', TRX: '◬',
  AVAX: '▲', LINK: '⬡', DOT: '●', MATIC: '⬡', SHIB: '🐕', LTC: 'Ł', BCH: '₿', ATOM: '⚛',
  UNI: '🦄', XLM: '✦', ETC: 'ξ', NEAR: 'Ⓝ', ICP: '∞', APT: '◐', FIL: '⨍', ARB: '◇',
  OP: '⊙', VET: '✓', HBAR: 'ℏ', MKR: 'Μ', GRT: '◈', INJ: '⟐', AAVE: '👻', ALGO: 'Ⱥ',
  FTM: '👻', SAND: '🏖', MANA: '◈', AXS: '⚔', THETA: 'Θ', EGLD: '⚡', XTZ: 'ꜩ', EOS: '◎',
  FLOW: '◈', NEO: '◈', CHZ: '⚽', APE: '🦍', LDO: '◈', SNX: '◈', RUNE: 'ᚱ', CRV: '◈',
  KAVA: '◈', ZIL: '◈',
};

const STOCK_ICONS = {
  MSTR: '🟠', COIN: '🔵', MARA: '⛏', RIOT: '⚡', CLSK: '☀', HUT: '🛖', BITF: '₿',
  HIVE: '🐝', CIFR: '🔐', BTBT: '₿', SMLR: '☀', BTDR: '₿', XXI: '㉑',
};

const TOP_50 = [
  'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'SOLUSDT', 'ADAUSDT', 'DOGEUSDT', 'TRXUSDT', 'AVAXUSDT', 'LINKUSDT',
  'DOTUSDT', 'MATICUSDT', 'SHIBUSDT', 'LTCUSDT', 'BCHUSDT', 'ATOMUSDT', 'UNIUSDT', 'XLMUSDT', 'ETCUSDT', 'NEARUSDT',
  'ICPUSDT', 'APTUSDT', 'FILUSDT', 'ARBUSDT', 'OPUSDT', 'VETUSDT', 'HBARUSDT', 'MKRUSDT', 'GRTUSDT', 'INJUSDT',
  'AAVEUSDT', 'ALGOUSDT', 'FTMUSDT', 'SANDUSDT', 'MANAUSDT', 'AXSUSDT', 'THETAUSDT', 'EGLDUSDT', 'XTZUSDT', 'EOSUSDT',
  'FLOWUSDT', 'NEOUSDT', 'CHZUSDT', 'APEUSDT', 'LDOUSDT', 'SNXUSDT', 'RUNEUSDT', 'CRVUSDT', 'KAVAUSDT', 'ZILUSDT'
];

const DAT_STOCKS = ['MSTR', 'COIN', 'MARA', 'RIOT', 'CLSK', 'HUT', 'BITF', 'HIVE', 'CIFR', 'BTBT', 'SMLR', 'BTDR', 'XXI'];
const MAG7_STOCKS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA'];
const AI_STOCKS = ['PLTR', 'AI', 'SNOW', 'PATH', 'DDOG', 'MDB', 'NET', 'CRWD'];
const ALL_STOCKS = [...DAT_STOCKS, ...MAG7_STOCKS, ...AI_STOCKS];

const INTERVALS = [
  { key: '1h', label: '1H', api: '1h', limit: 500 },
  { key: '4h', label: '4H', api: '4h', limit: 500 },
  { key: '1d', label: '1D', api: '1d', limit: 500 },
  { key: '1w', label: '1W', api: '1w', limit: 500 },
  { key: '1M', label: '1M', api: '1M', limit: 500 },
];

const THEMES = {
  cyber: { primary: '#00ffff', secondary: '#ff00ff', accent: '#ffff00', bull: '#00ff88', bear: '#ff3366', bg: '#0a0a1a' },
  matrix: { primary: '#00ff00', secondary: '#003300', accent: '#88ff88', bull: '#00ff00', bear: '#ff0000', bg: '#000000' },
  sunset: { primary: '#ff6b6b', secondary: '#feca57', accent: '#ff9ff3', bull: '#1dd1a1', bear: '#ee5a24', bg: '#2d3436' },
  ocean: { primary: '#74b9ff', secondary: '#0984e3', accent: '#81ecec', bull: '#00cec9', bear: '#d63031', bg: '#2d3436' },
};

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const CONFIG_DIR = join(homedir(), '.cryptoink');
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');
const PORTFOLIO_FILE = join(CONFIG_DIR, 'portfolio.json');
const PORTFOLIO_HISTORY_FILE = join(CONFIG_DIR, 'portfolio_history.json');
const WATCHLIST_FILE = join(CONFIG_DIR, 'watchlist.json');
const ALERTS_FILE = join(CONFIG_DIR, 'alerts.json');

const loadJson = (file, def = {}) => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : def; } catch { return def; } };
const saveJson = (file, data) => { mkdirSync(CONFIG_DIR, { recursive: true }); writeFileSync(file, JSON.stringify(data, null, 2)); };

function LineChart({ data, height = 12, logScale = false, theme }) {
  const { columns = 80 } = process.stdout;
  const chartHeight = height;
  if (data.length < 2) return <Text color={theme.secondary}><Spinner type="dots" /> Loading chart...</Text>;
  const axisWidth = 12;
  const availableWidth = Math.max(20, columns - axisWidth - 4);
  const maxPoints = availableWidth * 2; // 2 points per braille char
  const samples = data.slice(-maxPoints);
  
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
    for (let row = 0; row < chartHeight; row++) {
      let dots = 0;
      for (let dx = 0; dx < 2; dx++) {
        const idx = i + dx;
        if (idx >= samples.length) continue;
        const y = Math.floor(((transformed[idx] - min) / range) * (chartHeight * 4 - 1));
        const targetRow = chartHeight - 1 - Math.floor(y / 4);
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
  for (let row = 0; row < chartHeight; row++) {
    const yVal = invTransform(max - (row / (chartHeight - 1)) * range);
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
      <Text color={theme.secondary}>{' '.repeat(axisWidth)}<Text color={theme.primary}>└{'─'.repeat(cols.length)}</Text></Text>
      <Text color={theme.accent}>  ▸ Low: ${realMin.toLocaleString()} │ High: ${realMax.toLocaleString()} │ {samples.length} pts {logScale ? '◉ LOG' : '○ LIN'}</Text>
    </Box>
  );
}

function CandlestickChart({ candles, height = 12, logScale = false, theme }) {
  const { columns = 80 } = process.stdout;
  const chartHeight = height;
  if (!candles.length) return <Text color={theme.secondary}><Spinner type="dots" /> Loading chart...</Text>;
  const axisWidth = 12;
  const availableWidth = Math.max(20, columns - axisWidth - 4);
  
  // Resample candles to fit available width
  const step = Math.max(1, Math.ceil(candles.length / availableWidth));
  const data = [];
  for (let i = 0; i < candles.length; i += step) {
    const chunk = candles.slice(i, i + step);
    data.push({
      o: chunk[0].o,
      c: chunk[chunk.length - 1].c,
      h: Math.max(...chunk.map(c => c.h)),
      l: Math.min(...chunk.map(c => c.l))
    });
  }
  
  const transform = v => logScale ? Math.log10(v) : v;
  const invTransform = v => logScale ? Math.pow(10, v) : v;
  
  const allPrices = data.flatMap(c => [transform(c.h), transform(c.l)]);
  const min = Math.min(...allPrices);
  const max = Math.max(...allPrices);
  const range = max - min || 1;
  
  const scale = v => Math.floor(((transform(v) - min) / range) * (chartHeight - 1));
  const lines = Array(chartHeight).fill('').map(() => []);
  
  for (const candle of data) {
    const hPos = scale(candle.h), lPos = scale(candle.l);
    const bull = candle.c >= candle.o;
    
    for (let row = 0; row < chartHeight; row++) {
      let char = ' ';
      if (row >= lPos && row <= hPos) char = bull ? '█' : '▓';
      lines[row].push({ char, bull });
    }
  }
  
  const formatPrice = v => v >= 1000 ? `$${(v/1000).toFixed(1)}k` : v >= 1 ? `$${v.toFixed(1)}` : `$${v.toFixed(4)}`;
  const realMin = invTransform(min), realMax = invTransform(max);
  
  return (
    <Box flexDirection="column">
      {lines.reverse().map((row, i) => {
        const yVal = invTransform(max - (i / (chartHeight - 1)) * range);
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
      <Text color={theme.secondary}>{' '.repeat(axisWidth)}<Text color={theme.primary}>└{'─'.repeat(data.length)}</Text></Text>
      <Text color={theme.accent}>  ▸ Low: ${realMin.toLocaleString()} │ High: ${realMax.toLocaleString()} │ {data.length} candles {logScale ? '◉ LOG' : '○ LIN'}</Text>
    </Box>
  );
}

function StockRow({ symbol, data, theme, selected, tfChange }) {
  if (!data) return <Text color={theme.secondary}>{selected ? '▶ ' : '  '}○ {symbol.padEnd(5)} {'---'.padStart(9)}  {'---'.padStart(7)}</Text>;
  const { price, changePercent, marketState } = data;
  const pct = tfChange !== undefined ? tfChange : changePercent;
  const color = pct >= 0 ? theme.bull : theme.bear;
  const arrow = pct >= 0 ? '▲' : '▼';
  const stateIcon = marketState === 'REGULAR' ? '●' : marketState === 'PRE' ? '◐' : marketState === 'POST' ? '◑' : '○';
  const stateColor = marketState === 'REGULAR' ? theme.bull : theme.accent;
  
  return (
    <Box>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{selected ? '▶ ' : '  '}</Text>
      <Text color={stateColor}>{stateIcon} </Text>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{symbol.padEnd(5)}</Text>
      <Text color="white">{('$' + price.toFixed(2)).padStart(9)}</Text>
      <Text color={color}> {arrow}{Math.abs(pct).toFixed(2).padStart(5)}%</Text>
    </Box>
  );
}

function PriceRow({ symbol, price, selected, theme, change, volume, cap, watched }) {
  const name = symbol.replace('USDT', '');
  const pctChange = change || 0;
  const arrow = pctChange >= 0 ? '▲' : '▼';
  const color = pctChange >= 0 ? theme.bull : theme.bear;
  const priceStr = price < 0.01 ? price.toFixed(6) : price < 1 ? price.toFixed(4) : price.toFixed(2);
  const volStr = volume ? (volume >= 1e9 ? (volume/1e9).toFixed(1)+'B' : volume >= 1e6 ? (volume/1e6).toFixed(0)+'M' : (volume/1e3).toFixed(0)+'K') : '';
  const capStr = cap ? (cap >= 1e12 ? (cap/1e12).toFixed(1)+'T' : cap >= 1e9 ? (cap/1e9).toFixed(0)+'B' : (cap/1e6).toFixed(0)+'M') : '';
  
  return (
    <Box>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{selected ? '▶ ' : '  '}{watched ? '★' : ' '}</Text>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{name.padEnd(5)}</Text>
      <Text color="white" dimColor={!selected}>{('$' + priceStr).padStart(11)}</Text>
      <Text color={color}> {arrow}{Math.abs(pctChange).toFixed(2).padStart(5)}%</Text>
      <Text color={theme.secondary}> {volStr.padStart(5)} {capStr.padStart(5)}</Text>
    </Box>
  );
}

function StatusBar({ theme, loading, fearGreed, btcDominance, alertMsg, searchQuery }) {
  const time = new Date().toLocaleTimeString();
  const fgColor = fearGreed > 60 ? theme.bull : fearGreed < 40 ? theme.bear : theme.accent;
  return (
    <Box justifyContent="space-between" paddingX={1} width="100%">
      <Box>
        {loading ? <Text color={theme.secondary}><Spinner type="dots" /> Updating</Text> : <Text color={theme.bull}>● Live</Text>}
        {fearGreed > 0 && <Text color={fgColor}> │ F&G: {fearGreed}</Text>}
        {btcDominance > 0 && <Text color={theme.secondary}> │ BTC.D: {btcDominance.toFixed(1)}%</Text>}
        {alertMsg && <Text color={theme.accent} bold> │ {alertMsg}</Text>}
        {searchQuery !== null && <Text color={theme.accent} bold> │ /{searchQuery}_</Text>}
      </Box>
      <Text color={theme.secondary}>
        <Text color={theme.accent}>/</Text>Search <Text color={theme.accent}>S</Text>Sort <Text color={theme.accent}>W</Text>Watch <Text color={theme.accent}>F</Text>Full <Text color={theme.accent}>A</Text>Alert
      </Text>
      <Text color={theme.secondary}>⏱ {time}</Text>
    </Box>
  );
}

function PortfolioRow({ holding, price, theme }) {
  const value = holding.amount * price;
  const cost = holding.amount * holding.buyPrice;
  const pnl = value - cost;
  const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
  const color = pnl >= 0 ? theme.bull : theme.bear;
  return (
    <Box>
      <Text color={theme.primary}>{(holding.symbol + (holding.isStock ? '' : '')).padEnd(6)}</Text>
      <Text color="white">{holding.amount.toFixed(holding.isStock ? 0 : 4).padStart(8)}</Text>
      <Text color="white">{('$' + value.toFixed(0)).padStart(9)}</Text>
      <Text color={color}> {pnl >= 0 ? '▲' : '▼'}{Math.abs(pnlPct).toFixed(1)}%</Text>
    </Box>
  );
}

function App() {
  const [prices, setPrices] = useState({});
  const [prevPrices, setPrevPrices] = useState({});
  const [selected, setSelected] = useState('BTCUSDT');
  const [selectedType, setSelectedType] = useState('crypto'); // 'crypto', 'stock', or 'portfolio'
  const [portfolio, setPortfolio] = useState(() => loadJson(PORTFOLIO_FILE, { holdings: [] }));
  const [editMode, setEditMode] = useState(null); // null, 'amount', 'price', 'alert_above', 'alert_below'
  const [editValue, setEditValue] = useState('');
  const [alerts, setAlerts] = useState(() => loadJson(ALERTS_FILE, []));
  const [alertMsg, setAlertMsg] = useState(null);
  const [portfolioHistory, setPortfolioHistory] = useState(() => loadJson(PORTFOLIO_HISTORY_FILE, []));
  const [searchQuery, setSearchQuery] = useState(null);
  const [interval, setIntervalIdx] = useState(2);
  const [chartType, setChartType] = useState('candle');
  const [candles, setCandles] = useState([]);
  const [allCandles, setAllCandles] = useState({});
  const [stockCandles, setStockCandles] = useState([]);
  const [logScale, setLogScale] = useState(false);
  const [themeIdx, setThemeIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [stocks, setStocks] = useState({});
  const [fearGreed, setFearGreed] = useState(0);
  const [btcDominance, setBtcDominance] = useState(0);
  const [volumes, setVolumes] = useState({});
  const [marketCaps, setMarketCaps] = useState({});
  const [sortBy, setSortBy] = useState('rank'); // rank, price, change, volume, cap
  const [watchlist, setWatchlist] = useState(() => loadJson(CONFIG_DIR + '/watchlist.json', []));
  const [error, setError] = useState(null);
  const [, forceUpdate] = useState(0);
  const [fullscreenChart, setFullscreenChart] = useState(false);

  // Handle terminal resize
  useEffect(() => {
    const onResize = () => forceUpdate(n => n + 1);
    process.stdout.on('resize', onResize);
    return () => process.stdout.off('resize', onResize);
  }, []);

  const isNarrow = (process.stdout.columns || 80) < 120;

  const themeNames = Object.keys(THEMES);
  const theme = THEMES[themeNames[themeIdx]];

  useInput((input, key) => {
    if (editMode) {
      if (key.return) {
        const val = parseFloat(editValue);
        if (!isNaN(val) && val > 0) {
          const sym = selectedType === 'crypto' ? selected.replace('USDT', '') : selected;
          const isStock = selectedType === 'stock';
          const currentPrice = isStock ? stocks[selected]?.price : prices[selected];
          const idx = portfolio.holdings.findIndex(h => h.symbol === sym);
          if (idx >= 0) {
            const newHoldings = [...portfolio.holdings];
            if (editMode === 'amount') newHoldings[idx].amount = val;
            else newHoldings[idx].buyPrice = val;
            const newPortfolio = { holdings: newHoldings };
            setPortfolio(newPortfolio);
            saveJson(PORTFOLIO_FILE, newPortfolio);
          } else {
            const newPortfolio = { holdings: [...portfolio.holdings, { symbol: sym, amount: editMode === 'amount' ? val : 1, buyPrice: editMode === 'price' ? val : currentPrice || 0, isStock }] };
            setPortfolio(newPortfolio);
            saveJson(PORTFOLIO_FILE, newPortfolio);
          }
        } else if (editMode === 'alert') {
          const sym = selected.replace('USDT', '');
          const currentPrice = prices[selected] || 0;
          const newAlerts = [...alerts, { symbol: sym, target: val, startPrice: currentPrice }];
          setAlerts(newAlerts);
          saveJson(ALERTS_FILE, newAlerts);
        }
        setEditMode(null);
        setEditValue('');
        setAlertMsg(null);
      } else if (key.escape) {
        setEditMode(null);
        setEditValue('');
        setAlertMsg(null);
      } else if (key.backspace || key.delete) {
        setEditValue(v => v.slice(0, -1));
      } else if (input.match(/[0-9.]/)) {
        setEditValue(v => v + input);
      }
      return;
    }
    if (searchQuery !== null) {
      if (key.return || key.escape) {
        setSearchQuery(null);
      } else if (key.backspace || key.delete) {
        setSearchQuery(q => q.length > 0 ? q.slice(0, -1) : null);
      } else if (input.match(/[a-zA-Z0-9]/)) {
        const newQ = (searchQuery + input).toUpperCase();
        setSearchQuery(newQ);
        const cryptoList = TOP_50.filter(s => prices[s]);
        const allList = [...cryptoList, ...ALL_STOCKS];
        const fuzzy = (str, q) => {
          let j = 0;
          for (let i = 0; i < str.length && j < q.length; i++) {
            if (str[i] === q[j]) j++;
          }
          return j === q.length;
        };
        const match = allList.find(s => fuzzy(s, newQ));
        if (match) {
          setSelected(match);
          setSelectedType(cryptoList.includes(match) ? 'crypto' : 'stock');
        }
      }
      return;
    }
    if (input === '/') {
      setSearchQuery('');
      return;
    }
    if (key.tab) {
      const types = ['crypto', 'stock', 'portfolio'];
      const idx = types.indexOf(selectedType);
      setSelectedType(types[(idx + 1) % 3]);
      if (selectedType === 'crypto') setSelected(DAT_STOCKS[0]);
      else if (selectedType === 'stock') setSelected(portfolio.holdings[0]?.symbol || 'BTCUSDT');
      else setSelected('BTCUSDT');
    }
    if (selectedType === 'crypto') {
      const sorted = TOP_50.filter(s => prices[s]);
      const idx = sorted.indexOf(selected);
      if (key.upArrow && idx > 0) setSelected(sorted[idx - 1]);
      if (key.downArrow && idx < sorted.length - 1) setSelected(sorted[idx + 1]);
    } else if (selectedType === 'stock') {
      const idx = ALL_STOCKS.indexOf(selected);
      if (key.upArrow && idx > 0) setSelected(ALL_STOCKS[idx - 1]);
      if (key.downArrow && idx < ALL_STOCKS.length - 1) setSelected(ALL_STOCKS[idx + 1]);
    }
    if (key.leftArrow) setIntervalIdx(i => Math.max(0, i - 1));
    if (key.rightArrow) setIntervalIdx(i => Math.min(INTERVALS.length - 1, i + 1));
    if (input === 'c') setChartType(t => t === 'candle' ? 'line' : 'candle');
    if (input === 'l') setLogScale(s => !s);
    if (input === 't') setThemeIdx(i => (i + 1) % themeNames.length);
    if (input === 'p' && (selectedType === 'crypto' || selectedType === 'stock')) {
      setEditMode('amount');
      setEditValue('');
    }
    if (input === 'b' && (selectedType === 'crypto' || selectedType === 'stock')) {
      setEditMode('price');
      setEditValue('');
    }
    if (input === 'a' && selectedType === 'crypto') {
      setEditMode('alert');
      setEditValue('');
    }
    if (input === 's' && selectedType === 'crypto') {
      const sorts = ['rank', 'price', 'change', 'volume', 'cap'];
      setSortBy(s => sorts[(sorts.indexOf(s) + 1) % sorts.length]);
    }
    if (input === 'w' && (selectedType === 'crypto' || selectedType === 'stock')) {
      const sym = selectedType === 'crypto' ? selected.replace('USDT', '') : selected;
      const newList = watchlist.includes(sym) ? watchlist.filter(s => s !== sym) : [...watchlist, sym];
      setWatchlist(newList);
      saveJson(CONFIG_DIR + '/watchlist.json', newList);
    }
    if (input === 'f') setFullscreenChart(f => !f);
    if (input === 'q') process.exit(0);
  });

  // Check alerts
  useEffect(() => {
    if (!alerts.length) return;
    for (const alert of alerts) {
      const price = prices[alert.symbol + 'USDT'];
      if (!price) continue;
      const crossed = (alert.startPrice < alert.target && price >= alert.target) || 
                      (alert.startPrice > alert.target && price <= alert.target);
      if (crossed) {
        const direction = price >= alert.target ? 'above' : 'below';
        setAlertMsg(`🔔 ${alert.symbol} crossed ${direction} $${alert.target}! Now: $${price.toFixed(2)}`);
        setAlerts(a => a.filter(x => x !== alert));
        saveJson(ALERTS_FILE, alerts.filter(x => x !== alert));
      }
    }
  }, [prices, alerts]);

  // Track portfolio value history
  useEffect(() => {
    if (!portfolio.holdings.length || !Object.keys(prices).length) return;
    const total = portfolio.holdings.reduce((a, h) => {
      const price = h.isStock ? (stocks[h.symbol]?.price || 0) : (prices[h.symbol + 'USDT'] || 0);
      return a + h.amount * price;
    }, 0);
    if (total <= 0) return;
    const now = Date.now();
    const today = new Date(now).toDateString();
    const last = portfolioHistory[portfolioHistory.length - 1];
    const lastDay = last ? new Date(last.t).toDateString() : null;
    if (!last || today !== lastDay) { // Save once per day
      const newHistory = [...portfolioHistory.slice(-365), { t: now, v: total }];
      setPortfolioHistory(newHistory);
      saveJson(PORTFOLIO_HISTORY_FILE, newHistory);
    }
  }, [prices, stocks, portfolio]);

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
    const fetchMarketData = async () => {
      try {
        const fgRes = await fetch('https://api.alternative.me/fng/?limit=1');
        const fgData = await fgRes.json();
        if (fgData.data?.[0]) setFearGreed(parseInt(fgData.data[0].value));
        
        const domRes = await fetch('https://api.binance.com/api/v3/ticker/24hr');
        const domData = await domRes.json();
        const btcVol = domData.find(t => t.symbol === 'BTCUSDT')?.quoteVolume || 0;
        const totalVol = domData.filter(t => t.symbol.endsWith('USDT')).reduce((a, t) => a + parseFloat(t.quoteVolume || 0), 0);
        if (totalVol > 0) setBtcDominance((parseFloat(btcVol) / totalVol) * 100);
        const vols = Object.fromEntries(domData.filter(t => TOP_50.includes(t.symbol)).map(t => [t.symbol, parseFloat(t.quoteVolume)]));
        setVolumes(vols);

        const cgRes = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&sparkline=false');
        const cgData = await cgRes.json();
        const caps = {};
        cgData.forEach(c => { caps[c.symbol.toUpperCase() + 'USDT'] = c.market_cap; });
        setMarketCaps(caps);
      } catch {}
    };
    fetchMarketData();
    const id = setInterval(fetchMarketData, 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const fetchStocks = async () => {
      try {
        const results = await Promise.all(
          ALL_STOCKS.map(async (symbol) => {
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

  const sortFn = {
    rank: (a, b) => TOP_50.indexOf(a) - TOP_50.indexOf(b),
    price: (a, b) => (prices[b] || 0) - (prices[a] || 0),
    change: (a, b) => (allCandles[b] || 0) - (allCandles[a] || 0),
    volume: (a, b) => (volumes[b] || 0) - (volumes[a] || 0),
    cap: (a, b) => (marketCaps[b] || 0) - (marketCaps[a] || 0),
  };
  const sorted = TOP_50.filter(s => prices[s]).sort(sortFn[sortBy]);
  const currentPrice = selectedType === 'crypto' ? prices[selected] : stocks[selected]?.price;
  const chartData = selectedType === 'crypto' ? candles : selectedType === 'stock' ? stockCandles : portfolioHistory.map(p => ({ o: p.v, h: p.v, l: p.v, c: p.v }));
  const priceChange = chartData.length > 1 ? ((chartData[chartData.length-1].c - chartData[0].o) / chartData[0].o * 100) : 0;
  const displaySymbol = selectedType === 'crypto' ? selected.replace('USDT', '') + '/USDT' : selectedType === 'stock' ? selected : 'Portfolio';
  const portfolioTotal = portfolio.holdings.reduce((a, h) => a + h.amount * (h.isStock ? (stocks[h.symbol]?.price || 0) : (prices[h.symbol + 'USDT'] || 0)), 0);

  // Full screen portfolio view
  if (selectedType === 'portfolio') {
    return (
      <Box flexDirection="column" width="100%">
        <Box flexGrow={1} width="100%">
          <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1} flexGrow={1}>
            <Box justifyContent="space-between">
              <Text color={theme.accent} bold>━━ PORTFOLIO ━━</Text>
              <Text color={theme.primary} bold>Total: ${portfolioTotal.toFixed(2)}</Text>
              <Text color={priceChange >= 0 ? theme.bull : theme.bear}>{priceChange >= 0 ? '▲' : '▼'} {Math.abs(priceChange).toFixed(2)}%</Text>
            </Box>
            <Box marginTop={1}>
              <Box flexDirection="column" marginRight={2}>
                <Text color={theme.secondary} bold>{'Symbol'.padEnd(8)}{'Amount'.padStart(10)}{'Value'.padStart(12)}{'P&L'.padStart(10)}</Text>
                {portfolio.holdings.map(h => {
                  const price = h.isStock ? (stocks[h.symbol]?.price || 0) : (prices[h.symbol + 'USDT'] || 0);
                  const value = h.amount * price;
                  const cost = h.amount * h.buyPrice;
                  const pnl = value - cost;
                  const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
                  return (
                    <Text key={h.symbol}>
                      <Text color={theme.primary}>{h.symbol.padEnd(8)}</Text>
                      <Text color="white">{h.amount.toFixed(h.isStock ? 0 : 4).padStart(10)}</Text>
                      <Text color="white">{('$' + value.toFixed(0)).padStart(12)}</Text>
                      <Text color={pnl >= 0 ? theme.bull : theme.bear}>{(pnl >= 0 ? '+' : '') + pnl.toFixed(0).padStart(9)} ({pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%)</Text>
                    </Text>
                  );
                })}
              </Box>
            </Box>
          </Box>
        </Box>
        <Box flexDirection="column" borderStyle="round" borderColor={theme.secondary} paddingX={1} width="100%">
          <Text color={theme.accent} bold>📈 Portfolio Value History ({portfolioHistory.length} points)</Text>
          <LineChart data={portfolioHistory.map(p => p.v)} logScale={logScale} theme={theme} />
        </Box>
        <Box borderStyle="single" borderColor={theme.secondary} width="100%">
          <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} />
        </Box>
      </Box>
    );
  }

  // Fullscreen chart view
  if (fullscreenChart) {
    const fullHeight = (process.stdout.rows || 40) - 6;
    return (
      <Box flexDirection="column" width="100%">
        <Box flexDirection="column" borderStyle="round" borderColor={theme.secondary} paddingX={1} flexGrow={1} width="100%">
          <Box justifyContent="space-between" marginBottom={1}>
            <Box>
              <Text color={theme.accent} bold> {chartType === 'candle' ? '📊' : '📈'} </Text>
              <Text color={theme.primary} bold>{displaySymbol}</Text>
              {currentPrice && <Text color="white" bold> ${currentPrice.toLocaleString()} </Text>}
              <Text color={priceChange >= 0 ? theme.bull : theme.bear} bold>
                {priceChange >= 0 ? '▲' : '▼'} {Math.abs(priceChange).toFixed(2)}%
              </Text>
            </Box>
            <Box>
              {INTERVALS.map((int, i) => (
                <Text key={int.key} color={i === interval ? theme.accent : theme.secondary} bold={i === interval} inverse={i === interval}> {int.label} </Text>
              ))}
            </Box>
            <Text dimColor>F to exit</Text>
          </Box>
          {chartType === 'candle' 
            ? <CandlestickChart candles={chartData} height={fullHeight} logScale={logScale} theme={theme} />
            : <LineChart data={chartData.map(c => c.c)} height={fullHeight} logScale={logScale} theme={theme} />
          }
        </Box>
      </Box>
    );
  }

  const termRows = process.stdout.rows || 40;
  const chartHeight = Math.max(8, Math.floor((termRows - 6) * 0.4)); // 40% for chart
  const listHeight = Math.max(10, termRows - chartHeight - 6); // Rest for lists
  const visibleCryptos = Math.min(sorted.length, (listHeight - 2) * 2); // 2 columns
  const col1 = sorted.slice(0, Math.ceil(visibleCryptos / 2));
  const col2 = sorted.slice(Math.ceil(visibleCryptos / 2), visibleCryptos);

  return (
    <Box flexDirection="column" width="100%" height={termRows}>
      {/* Main Content */}
      <Box width="100%" height={listHeight}>
        {/* Price List */}
        <Box flexDirection="column" borderStyle="round" borderColor={theme.primary} paddingX={1} marginRight={1} flexGrow={1}>
          <Box justifyContent="center">
            <Text color={theme.accent} bold>━━ CRYPTO ({sortBy.toUpperCase()}) ━━</Text>
          </Box>
          {isNarrow ? (
            <Box flexDirection="column">
              {sorted.slice(0, listHeight - 3).map(sym => <PriceRow key={sym} symbol={sym} price={prices[sym]} selected={selected === sym} theme={theme} change={allCandles[sym]} volume={volumes[sym]} cap={marketCaps[sym]} watched={watchlist.includes(sym.replace('USDT',''))} />)}
            </Box>
          ) : (
            <Box>
              <Box flexDirection="column" marginRight={1}>
                {col1.map(sym => <PriceRow key={sym} symbol={sym} price={prices[sym]} selected={selected === sym} theme={theme} change={allCandles[sym]} volume={volumes[sym]} cap={marketCaps[sym]} watched={watchlist.includes(sym.replace('USDT',''))} />)}
              </Box>
              <Box flexDirection="column">
                {col2.map(sym => <PriceRow key={sym} symbol={sym} price={prices[sym]} selected={selected === sym} theme={theme} change={allCandles[sym]} volume={volumes[sym]} cap={marketCaps[sym]} watched={watchlist.includes(sym.replace('USDT',''))} />)}
              </Box>
            </Box>
          )}
        </Box>

        {/* Stocks / Portfolio */}
        <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1} flexGrow={1}>
          <Box justifyContent="center">
            <Text color={theme.accent} bold>{selectedType === 'portfolio' ? '━━ PORTFOLIO ━━' : '━━ STOCKS ━━'}</Text>
          </Box>
          {selectedType === 'portfolio' ? (
            <>
              {portfolio.holdings.length === 0 ? (
                <Text dimColor>Press P on crypto/stock</Text>
              ) : (
                portfolio.holdings.slice(0, listHeight - 4).map(h => (
                  <PortfolioRow key={h.symbol} holding={h} price={h.isStock ? (stocks[h.symbol]?.price || 0) : (prices[h.symbol + 'USDT'] || 0)} theme={theme} />
                ))
              )}
              {portfolio.holdings.length > 0 && (
                <Box marginTop={1}>
                  <Text color={theme.accent} bold>Total: ${portfolio.holdings.reduce((a, h) => a + h.amount * (h.isStock ? (stocks[h.symbol]?.price || 0) : (prices[h.symbol + 'USDT'] || 0)), 0).toFixed(0)}</Text>
                </Box>
              )}
            </>
          ) : isNarrow ? (
            <Box flexDirection="column">
              {ALL_STOCKS.slice(0, listHeight - 3).map(sym => <StockRow key={sym} symbol={sym} data={stocks[sym]} theme={theme} selected={selectedType === 'stock' && selected === sym} tfChange={selected === sym ? priceChange : undefined} />)}
            </Box>
          ) : (
            <Box>
              <Box flexDirection="column" marginRight={1}>
                <Text dimColor>━ DAT ━</Text>
                {DAT_STOCKS.slice(0, Math.floor((listHeight - 3) / 2)).map(sym => <StockRow key={sym} symbol={sym} data={stocks[sym]} theme={theme} selected={selectedType === 'stock' && selected === sym} tfChange={selected === sym ? priceChange : undefined} />)}
              </Box>
              <Box flexDirection="column">
                <Text dimColor>━ MAG7+AI ━</Text>
                {[...MAG7_STOCKS, ...AI_STOCKS].slice(0, listHeight - 4).map(sym => <StockRow key={sym} symbol={sym} data={stocks[sym]} theme={theme} selected={selectedType === 'stock' && selected === sym} tfChange={selected === sym ? priceChange : undefined} />)}
              </Box>
            </Box>
          )}
        </Box>
      </Box>

      {/* Edit Form */}
      {editMode && (
        <Box borderStyle="round" borderColor={theme.accent} paddingX={2} paddingY={1} position="absolute">
          <Text color={theme.accent} bold>
            {editMode === 'amount' ? 'Enter amount of ' : editMode === 'price' ? 'Enter buy price for ' : 'Alert when price crosses $'}
            {selected.replace('USDT', '')}: 
          </Text>
          <Text color="white" bold> {editValue || '0'}</Text>
          <Text dimColor> (Enter to save, Esc to cancel)</Text>
        </Box>
      )}

      {/* Chart Section */}
      <Box flexDirection="column" borderStyle="round" borderColor={theme.secondary} paddingX={1} width="100%" height={chartHeight + 4}>
        <Box justifyContent="space-between">
          <Box>
            <Text color={theme.accent} bold> {chartType === 'candle' ? '📊' : '📈'} </Text>
            <Text color={theme.primary} bold>{displaySymbol}</Text>
            {currentPrice && <Text color="white" bold> ${currentPrice.toLocaleString()} </Text>}
            <Text color={priceChange >= 0 ? theme.bull : theme.bear} bold>
              {priceChange >= 0 ? '▲' : '▼'} {Math.abs(priceChange).toFixed(2)}%
            </Text>
          </Box>
          <Box>
            {INTERVALS.map((int, i) => (
              <Text key={int.key} color={i === interval ? theme.accent : theme.secondary} bold={i === interval} inverse={i === interval}> {int.label} </Text>
            ))}
          </Box>
        </Box>
        {chartType === 'candle' 
          ? <CandlestickChart candles={chartData} height={chartHeight} logScale={logScale} theme={theme} />
          : <LineChart data={chartData.map(c => c.c)} height={chartHeight} logScale={logScale} theme={theme} />
        }
      </Box>

      {/* Status Bar */}
      <Box borderStyle="single" borderColor={theme.secondary} width="100%">
        <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} />
      </Box>
    </Box>
  );
}

render(<App />);
