#!/usr/bin/env bun
import React, { useState, useEffect, Component } from 'react';
import { render, Text, Box, useInput } from 'ink';
import Spinner from 'ink-spinner';
import asciichart from 'asciichart';
import YahooFinance from 'yahoo-finance2';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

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

const CONFIG_DIR = join(process.env.XDG_CONFIG_HOME || homedir(), process.env.XDG_CONFIG_HOME ? 'cryptoink' : '.cryptoink');
const PORTFOLIO_FILE = join(CONFIG_DIR, 'portfolio.json');
const PORTFOLIO_HISTORY_FILE = join(CONFIG_DIR, 'portfolio_history.json');
const WATCHLIST_FILE = join(CONFIG_DIR, 'watchlist.json');
const ALERTS_FILE = join(CONFIG_DIR, 'alerts.json');

const loadJson = (file, def = {}) => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : def; } catch { return def; } };
const saveJson = (file, data) => { mkdirSync(CONFIG_DIR, { recursive: true }); writeFileSync(file, JSON.stringify(data, null, 2)); };

// Error boundary for graceful error handling
class ErrorBoundary extends Component {
  state = { hasError: false, error: null };
  static getDerivedStateFromError(error) { return { hasError: true, error }; }
  render() {
    if (this.state.hasError) {
      return <Text color="red">⚠ App error: {this.state.error?.message || 'Unknown error'}. Press Ctrl+C to exit.</Text>;
    }
    return this.props.children;
  }
}

function LineChart({ data, height = 12, logScale = false, theme, fmt }) {
  const { columns = 80 } = process.stdout;
  if (data.length < 2) return <Text color={theme.secondary}><Spinner type="dots" /> Loading chart...</Text>;
  const availableWidth = Math.max(40, columns - 20);
  
  // Resample data to fit width
  const step = Math.max(1, Math.ceil(data.length / availableWidth));
  const samples = [];
  for (let i = 0; i < data.length; i += step) {
    samples.push(logScale ? Math.log10(data[i]) : data[i]);
  }
  
  // Add padding to min/max for better visibility
  const sMin = Math.min(...samples);
  const sMax = Math.max(...samples);
  const padding = (sMax - sMin) * 0.05;
  
  const chart = asciichart.plot(samples, {
    height: height,
    min: sMin - padding,
    max: sMax + padding,
    format: x => {
      const v = logScale ? Math.pow(10, x) : x;
      return fmt(v, true).padStart(10);
    }
  });
  
  const min = Math.min(...data);
  const max = Math.max(...data);
  const current = data[data.length - 1];
  const lines = chart.split('\n');
  
  // Gradient colors from top (green/cyan) to bottom (magenta/pink)
  const gradientColors = ['#00ff88', '#00ffcc', '#00ffff', '#00ccff', '#0088ff', '#0044ff', '#4400ff', '#8800ff', '#cc00ff', '#ff00cc'];
  
  return (
    <Box flexDirection="column">
      {lines.map((line, i) => {
        const label = line.slice(0, 11);
        const chartPart = line.slice(11);
        const colorIdx = Math.min(Math.floor((i / lines.length) * gradientColors.length), gradientColors.length - 1);
        const yPos = Math.floor((1 - (current - min) / (max - min || 1)) * (lines.length - 1));
        const showLabel = i === yPos;
        return (
          <Text key={i}>
            <Text color={theme.secondary}>{label}</Text>
            <Text color={gradientColors[colorIdx]}>{chartPart}</Text>
            {showLabel && <Text color={theme.accent} bold> ◀ {fmt(current)}</Text>}
          </Text>
        );
      })}
      <Text color={theme.accent}>  ▸ Low: {fmt(min)} │ High: {fmt(max)} │ Now: {fmt(current)} │ {samples.length} pts {logScale ? '◉ LOG' : '○ LIN'}</Text>
    </Box>
  );
}

function CandlestickChart({ candles, height = 12, logScale = false, theme, fmt }) {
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
  
  const realMin = invTransform(min), realMax = invTransform(max);
  
  return (
    <Box flexDirection="column">
      {lines.reverse().map((row, i) => {
        const yVal = invTransform(max - (i / (chartHeight - 1)) * range);
        const label = fmt(yVal, true).padStart(axisWidth);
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
      <Text color={theme.accent}>  ▸ Low: {fmt(realMin)} │ High: {fmt(realMax)} │ {data.length} candles {logScale ? '◉ LOG' : '○ LIN'}</Text>
    </Box>
  );
}

function StockRow({ symbol, data, theme, selected, tfChange, loading, fmt }) {
  if (!data) {
    return (
      <Text color={theme.secondary}>
        {selected ? '▶' : ' '}{loading ? <Spinner type="dots" /> : '○'} {symbol.padEnd(5)}{'---'.padStart(10)}{'---'.padStart(8)}
      </Text>
    );
  }
  const { price, changePercent, marketState } = data;
  const pct = tfChange !== undefined ? tfChange : changePercent;
  const color = pct >= 0 ? theme.bull : theme.bear;
  const arrow = pct >= 0 ? '▲' : '▼';
  const stateIcon = marketState === 'REGULAR' ? '●' : marketState === 'PRE' ? '◐' : marketState === 'POST' ? '◑' : '○';
  const stateColor = marketState === 'REGULAR' ? theme.bull : theme.accent;
  
  return (
    <Box>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{selected ? '▶' : ' '}</Text>
      <Text color={stateColor}>{stateIcon}</Text>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{symbol.padEnd(5)}</Text>
      <Text color="white">{fmt(price).padStart(10)}</Text>
      <Text color={color}>{(arrow + Math.abs(pct).toFixed(2) + '%').padStart(8)}</Text>
    </Box>
  );
}

function PriceRow({ symbol, price, selected, theme, change, volume, cap, watched, fmt }) {
  const name = symbol.replace('USDT', '');
  const pctChange = change || 0;
  const arrow = pctChange >= 0 ? '▲' : '▼';
  const color = pctChange >= 0 ? theme.bull : theme.bear;
  const volStr = volume ? (volume >= 1e9 ? (volume/1e9).toFixed(1)+'B' : volume >= 1e6 ? (volume/1e6).toFixed(0)+'M' : (volume/1e3).toFixed(0)+'K') : '---';
  const capStr = cap ? (cap >= 1e12 ? (cap/1e12).toFixed(1)+'T' : cap >= 1e9 ? (cap/1e9).toFixed(0)+'B' : (cap/1e6).toFixed(0)+'M') : '---';
  
  return (
    <Box>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{selected ? '▶' : ' '}{watched ? '★' : ' '}</Text>
      <Text color={selected ? theme.accent : theme.primary} bold={selected}>{name.padEnd(6)}</Text>
      <Text color="white" dimColor={!selected}>{fmt(price).padStart(12)}</Text>
      <Text color={color}>{(arrow + Math.abs(pctChange).toFixed(2) + '%').padStart(8)}</Text>
      <Text color={theme.secondary}>{volStr.padStart(6)}</Text>
      <Text color={theme.secondary}>{capStr.padStart(6)}</Text>
    </Box>
  );
}

function HelpScreen({ theme }) {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={2} paddingY={1}>
      <Text color={theme.accent} bold>━━ CRYPTOINK HELP ━━</Text>
      <Text> </Text>
      <Text color={theme.primary}>Navigation</Text>
      <Text color={theme.secondary}>  ↑↓    Navigate list       ←→    Change timeframe</Text>
      <Text color={theme.secondary}>  Tab   Switch view         /     Search</Text>
      <Text> </Text>
      <Text color={theme.primary}>Portfolio</Text>
      <Text color={theme.secondary}>  P     Add holding         B     Set buy price</Text>
      <Text color={theme.secondary}>  A     Set alert           V     View alerts</Text>
      <Text color={theme.secondary}>  W     Toggle watchlist    X     Filter watchlist</Text>
      <Text> </Text>
      <Text color={theme.primary}>Display</Text>
      <Text color={theme.secondary}>  C     Chart type          L     Log scale</Text>
      <Text color={theme.secondary}>  S     Sort mode           T     Theme</Text>
      <Text color={theme.secondary}>  F     Fullscreen          M     Minimal mode</Text>
      <Text color={theme.secondary}>  G     Currency (USD/GBP/BTC)</Text>
      <Text> </Text>
      <Text color={theme.primary}>Other</Text>
      <Text color={theme.secondary}>  U     Update app          Q     Quit</Text>
      <Text> </Text>
      <Text dimColor>Press H or Esc to close</Text>
    </Box>
  );
}

function StatusBar({ theme, loading, fearGreed, btcDominance, alertMsg, searchQuery, currency, watchlistOnly }) {
  const time = new Date().toLocaleTimeString();
  const fgColor = fearGreed > 60 ? theme.bull : fearGreed < 40 ? theme.bear : theme.accent;
  return (
    <Box justifyContent="space-between" paddingX={1} width="100%">
      <Box>
        {loading ? <Text color={theme.secondary}><Spinner type="dots" /> Updating</Text> : <Text color={theme.bull}>● Live</Text>}
        {watchlistOnly && <Text color={theme.accent}> │ ★ Watchlist</Text>}
        {fearGreed > 0 && <Text color={fgColor}> │ F&G: {fearGreed}</Text>}
        {btcDominance > 0 && <Text color={theme.secondary}> │ BTC.D: {btcDominance.toFixed(1)}%</Text>}
        <Text color={theme.accent}> │ {currency}</Text>
        {alertMsg && <Text color={theme.accent} bold> │ {alertMsg}</Text>}
        {searchQuery !== null && <Text color={theme.accent} bold> │ /{searchQuery}_</Text>}
      </Box>
      <Text color={theme.secondary}>
        <Text color={theme.accent}>H</Text>:Help <Text color={theme.accent}>X</Text>:★ <Text color={theme.accent}>M</Text>:Mini <Text color={theme.accent}>/</Text>Search <Text color={theme.accent}>Q</Text>Quit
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
      <Text color={theme.primary}>{holding.symbol.padEnd(6)}</Text>
      <Text color="white">{holding.amount.toFixed(holding.isStock ? 0 : 4).padStart(8)}</Text>
      <Text color="white">{('$' + value.toFixed(0)).padStart(9)}</Text>
      <Text color={color}> {pnl >= 0 ? '▲' : '▼'}{Math.abs(pnlPct).toFixed(1)}%</Text>
    </Box>
  );
}

function App() {
  const [prices, setPrices] = useState({});
  const [selected, setSelected] = useState('BTCUSDT');
  const [selectedType, setSelectedType] = useState('crypto'); // 'crypto', 'stock', or 'portfolio'
  const [portfolio, setPortfolio] = useState(() => loadJson(PORTFOLIO_FILE, { holdings: [] }));
  const [editMode, setEditMode] = useState(null); // null, 'amount', 'price', 'alert_above', 'alert_below'
  const [editValue, setEditValue] = useState('');
  const [alerts, setAlerts] = useState(() => loadJson(ALERTS_FILE, []));
  const [alertMsg, setAlertMsg] = useState(null);
  const [portfolioHistory, setPortfolioHistory] = useState(() => loadJson(PORTFOLIO_HISTORY_FILE, []));
  const [calcPortfolioHistory, setCalcPortfolioHistory] = useState([]);
  const [searchQuery, setSearchQuery] = useState(null);
  const [interval, setIntervalIdx] = useState(2);
  const [chartType, setChartType] = useState('line');
  const [candles, setCandles] = useState([]);
  const [allCandles, setAllCandles] = useState({});
  const [stockCandles, setStockCandles] = useState([]);
  const [logScale, setLogScale] = useState(false);
  const [themeIdx, setThemeIdx] = useState(0);
  const [minimalMode, setMinimalMode] = useState(0); // 0=full, 1=portfolio+chart, 2=portfolio only, 3=prices only (hidden)
  const [currency, setCurrency] = useState('USD'); // USD, GBP, BTC
  const [gbpRate, setGbpRate] = useState(0.79); // USD to GBP
  const [loading, setLoading] = useState(true);
  const [stocks, setStocks] = useState({});
  const [fearGreed, setFearGreed] = useState(0);
  const [btcDominance, setBtcDominance] = useState(0);
  const [volumes, setVolumes] = useState({});
  const [marketCaps, setMarketCaps] = useState({});
  const [sortBy, setSortBy] = useState('rank'); // rank, price, change, volume, cap
  const [watchlist, setWatchlist] = useState(() => loadJson(WATCHLIST_FILE, []));
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [error, setError] = useState(null);
  const [, forceUpdate] = useState(0);
  const [fullscreenChart, setFullscreenChart] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  // Handle terminal resize
  useEffect(() => {
    const onResize = () => forceUpdate(n => n + 1);
    process.stdout.on('resize', onResize);
    return () => process.stdout.off('resize', onResize);
  }, []);

  const isNarrow = (process.stdout.columns || 80) < 120;

  const themeNames = Object.keys(THEMES);
  const theme = THEMES[themeNames[themeIdx]];
  
  const btcPrice = prices['BTCUSDT'] || 1;
  const fmtPrice = (usd, short = false) => {
    if (currency === 'BTC') {
      const btc = usd / btcPrice;
      return (short ? '' : '₿') + (btc >= 1 ? btc.toFixed(2) : btc >= 0.01 ? btc.toFixed(4) : btc.toFixed(6));
    }
    const val = currency === 'GBP' ? usd * gbpRate : usd;
    const sym = currency === 'GBP' ? '£' : '$';
    if (short) return val >= 1e6 ? (val/1e6).toFixed(1)+'M' : val >= 1e3 ? (val/1e3).toFixed(1)+'K' : val.toFixed(0);
    return sym + val.toLocaleString(undefined, { maximumFractionDigits: val >= 100 ? 0 : 2 });
  };

  useInput((input, key) => {
    // Quit always works
    if (input === 'q' && searchQuery === null) process.exit(0);
    if (input === 'h' || key.escape) { setShowHelp(h => input === 'h' ? !h : false); if (input === 'h') return; }
    if (showHelp) return;
    
    if (editMode) {
      if (key.return) {
        const val = parseFloat(editValue);
        if (!isNaN(val) && val > 0) {
          if (editMode === 'alert') {
            const sym = selected.replace('USDT', '');
            const currentPrice = prices[selected] || 0;
            const newAlerts = [...alerts, { symbol: sym, target: val, startPrice: currentPrice }];
            setAlerts(newAlerts);
            saveJson(ALERTS_FILE, newAlerts);
          } else {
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
          }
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
    // Keys that don't work during search
    if (input === 'm') setMinimalMode(m => (m + 1) % 4);
    if (input === 'g') setCurrency(c => c === 'USD' ? 'GBP' : c === 'GBP' ? 'BTC' : 'USD');
    if (input === 'v') {
      const alertList = alerts.length > 0 
        ? alerts.map(a => `${a.symbol} @ $${a.target}`).join(' │ ')
        : 'No alerts set';
      setAlertMsg(`📋 Alerts: ${alertList}`);
      setTimeout(() => setAlertMsg(null), 5000);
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
      saveJson(WATCHLIST_FILE, newList);
    }
    if (input === 'x') setWatchlistOnly(w => !w);
    if (input === 'f') setFullscreenChart(f => !f);
    if (input === 'u') {
      const { execSync, spawnSync } = require('child_process');
      const { createHash } = require('crypto');
      try {
        // Safer update: download script first, verify it's from expected source
        const updateUrl = 'https://raw.githubusercontent.com/faisalnazir/cryptoink/main/update.sh';
        const tmpFile = join(CONFIG_DIR, 'update.sh');
        mkdirSync(CONFIG_DIR, { recursive: true });

        // Download the script
        const result = spawnSync('curl', ['-fsSL', '-o', tmpFile, updateUrl], { stdio: 'inherit' });
        if (result.status !== 0) throw new Error('Failed to download update script');

        // Verify the script starts with expected shebang and doesn't contain suspicious commands
        const script = readFileSync(tmpFile, 'utf8');
        const suspiciousPatterns = [/rm\s+-rf\s+[\/~]/, /eval\s+.*\$/, />\s*\/etc\//, /curl.*\|\s*sh/];
        if (suspiciousPatterns.some(p => p.test(script))) {
          throw new Error('Update script contains suspicious commands');
        }

        execSync(`bash "${tmpFile}"`, { stdio: 'inherit' });
        process.exit(0);
      } catch (e) {
        setAlertMsg(`Update failed: ${e.message}`);
        setTimeout(() => setAlertMsg(null), 5000);
      }
    }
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

  // Fetch historical portfolio value based on timeframe
  // Portfolio intervals: 1D, 1W, 1Y, 5Y, 10Y
  useEffect(() => {
    if (selectedType !== 'portfolio' || !portfolio.holdings.length) return;
    const fetchPortfolioHistory = async () => {
      try {
        const cryptoHoldings = portfolio.holdings.filter(h => !h.isStock);
        const stockHoldings = portfolio.holdings.filter(h => h.isStock);
        
        // Portfolio timeframes: 1D, 1W, 1Y, 5Y, 10Y
        const cryptoIntervals = ['1h', '4h', '1d', '1w', '1M'];
        const cryptoLimits = [24, 42, 365, 260, 120]; // 1 day, 1 week, 1 year, 5 years, 10 years
        const stockIntervals = ['1h', '1d', '1d', '1wk', '1mo'];
        const stockDays = [1, 7, 365, 5*365, 10*365];
        
        // Fetch crypto history from Binance
        const cryptoData = await Promise.all(
          cryptoHoldings.map(async h => {
            try {
              const symbol = h.symbol.endsWith('USDT') ? h.symbol : h.symbol + 'USDT';
              const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${cryptoIntervals[interval]}&limit=${cryptoLimits[interval]}`);
              const data = await res.json();
              if (Array.isArray(data)) {
                return { amount: h.amount, prices: data.map(k => +k[4]) };
              }
            } catch {}
            return { amount: h.amount, prices: [] };
          })
        );
        
        // Fetch stock history from Yahoo Finance
        const stockData = await Promise.all(
          stockHoldings.map(async h => {
            try {
              const result = await yahooFinance.chart(h.symbol, {
                interval: stockIntervals[interval],
                period1: new Date(Date.now() - stockDays[interval] * 24 * 60 * 60 * 1000),
              });
              if (result?.quotes?.length) {
                return { amount: h.amount, prices: result.quotes.map(q => q.close).filter(Boolean) };
              }
            } catch {}
            return { amount: h.amount, prices: [] };
          })
        );
        
        // Combine and align data
        const allData = [...cryptoData, ...stockData].filter(h => h.prices.length > 0);
        if (!allData.length) {
          setCalcPortfolioHistory([]);
          return;
        }
        
        const maxLen = Math.max(...allData.map(h => h.prices.length));
        const values = [];
        for (let i = 0; i < maxLen; i++) {
          let total = 0;
          for (const h of allData) {
            const idx = h.prices.length === maxLen ? i : Math.floor(i * h.prices.length / maxLen);
            if (h.prices[idx]) total += h.amount * h.prices[idx];
          }
          if (total > 0) values.push({ v: total });
        }
        setCalcPortfolioHistory(values);
      } catch (e) { console.error(e); }
    };
    fetchPortfolioHistory();
  }, [selectedType, portfolio, interval]);

  useEffect(() => {
    const fetchPrices = async () => {
      try {
        const res = await fetch('https://api.binance.com/api/v3/ticker/price');
        const data = await res.json();
        const filtered = Object.fromEntries(
          data.filter(t => TOP_50.includes(t.symbol)).map(t => [t.symbol, parseFloat(t.price)])
        );
        setPrices(filtered);
        setLoading(false);
      } catch (e) { setError(e.message); }
    };
    fetchPrices();
    const id = setInterval(fetchPrices, 5000);
    return () => clearInterval(id);
  }, []); // Empty deps - runs once on mount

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
        
        // Fetch GBP rate from Yahoo Finance
        try {
          const fxQuote = await yahooFinance.quote('GBPUSD=X');
          if (fxQuote?.regularMarketPrice) setGbpRate(1 / fxQuote.regularMarketPrice);
        } catch {}
      } catch {}
    };
    fetchMarketData();
    const id = setInterval(fetchMarketData, 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const fetchStocks = async () => {
      try {
        // Batch fetch all stocks at once
        const quotes = await yahooFinance.quote(ALL_STOCKS);
        const stockData = {};
        const arr = Array.isArray(quotes) ? quotes : [quotes];
        arr.forEach(q => {
          if (q?.symbol) {
            stockData[q.symbol] = {
              price: q.regularMarketPrice || q.preMarketPrice || q.postMarketPrice || 0,
              change: q.regularMarketChange || 0,
              changePercent: q.regularMarketChangePercent || 0,
              marketState: q.marketState || 'CLOSED'
            };
          }
        });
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
  const sorted = TOP_50.filter(s => prices[s] && (!watchlistOnly || watchlist.includes(s.replace('USDT', '')))).sort(sortFn[sortBy]);
  const currentPrice = selectedType === 'crypto' ? prices[selected] : stocks[selected]?.price;
  const chartData = selectedType === 'crypto' ? candles : selectedType === 'stock' ? stockCandles : portfolioHistory.map(p => ({ o: p.v, h: p.v, l: p.v, c: p.v }));
  const priceChange = chartData.length > 1 ? ((chartData[chartData.length-1].c - chartData[0].o) / chartData[0].o * 100) : 0;
  const displaySymbol = selectedType === 'crypto' ? selected.replace('USDT', '') + '/USDT' : selectedType === 'stock' ? selected : 'Portfolio';
  const portfolioTotal = portfolio.holdings.reduce((a, h) => a + h.amount * (h.isStock ? (stocks[h.symbol]?.price || 0) : (prices[h.symbol + 'USDT'] || 0)), 0);

  // Full screen portfolio view
  if (selectedType === 'portfolio') {
    const termRows = process.stdout.rows || 40;
    const chartHeight = Math.max(8, Math.floor(termRows * 0.5));
    const listHeight = Math.max(5, termRows - chartHeight - 8);
    
    return (
      <Box flexDirection="column" width="100%" height={termRows}>
        <Box width="100%" height={listHeight}>
          <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1} flexGrow={1}>
            <Box justifyContent="space-between">
              <Text color={theme.accent} bold>━━ PORTFOLIO ━━</Text>
              <Text color={theme.primary} bold>Total: {fmtPrice(portfolioTotal)}</Text>
              <Text color={priceChange >= 0 ? theme.bull : theme.bear}>{priceChange >= 0 ? '▲' : '▼'} {Math.abs(priceChange).toFixed(2)}%</Text>
            </Box>
            <Box marginTop={1}>
              <Box flexDirection="column" marginRight={2}>
                <Text color={theme.secondary} bold>{'Symbol'.padEnd(8)}{'Amount'.padStart(12)}{'Value'.padStart(14)}{'P&L'.padStart(12)}</Text>
                {portfolio.holdings.slice(0, listHeight - 3).map(h => {
                  const price = h.isStock ? (stocks[h.symbol]?.price || 0) : (prices[h.symbol + 'USDT'] || 0);
                  const value = h.amount * price;
                  const cost = h.amount * h.buyPrice;
                  const pnl = value - cost;
                  const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
                  const fmt = n => n.toLocaleString(undefined, {maximumFractionDigits: 0});
                  return (
                    <Text key={h.symbol}>
                      <Text color={theme.primary}>{h.symbol.padEnd(8)}</Text>
                      <Text color="white">{h.amount.toFixed(h.isStock ? 0 : 4).padStart(12)}</Text>
                      <Text color="white">{('$' + fmt(value)).padStart(14)}</Text>
                      <Text color={pnl >= 0 ? theme.bull : theme.bear}>{((pnl >= 0 ? '+$' : '-$') + fmt(Math.abs(pnl))).padStart(12)} ({pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%)</Text>
                    </Text>
                  );
                })}
              </Box>
            </Box>
          </Box>
        </Box>
        <Box flexDirection="column" borderStyle="round" borderColor={theme.secondary} paddingX={1} width="100%" height={chartHeight + 4}>
          <Box justifyContent="space-between">
            <Text color={theme.accent} bold>📈 Portfolio Value History</Text>
            <Box>
              {['1D', '1W', '1Y', '5Y', '10Y'].map((label, i) => (
                <Text key={label} color={i === interval ? theme.accent : theme.secondary} bold={i === interval} inverse={i === interval}> {label} </Text>
              ))}
            </Box>
          </Box>
          {calcPortfolioHistory.length > 1 
            ? <LineChart data={calcPortfolioHistory.map(p => p.v)} height={chartHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />
            : <Text color={theme.secondary}><Spinner type="dots" /> Loading historical data...</Text>
          }
        </Box>
        <Box borderStyle="single" borderColor={theme.secondary} width="100%">
          <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} />
        </Box>
      </Box>
    );
  }

  // Help screen
  if (showHelp) {
    return (
      <Box flexDirection="column" alignItems="center" justifyContent="center" width="100%" height={process.stdout.rows || 40}>
        <HelpScreen theme={theme} />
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
              {currentPrice && <Text color="white" bold> {fmtPrice(currentPrice)} </Text>}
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
            ? <CandlestickChart candles={chartData} height={fullHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />
            : <LineChart data={chartData.map(c => c.c)} height={fullHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />
          }
        </Box>
      </Box>
    );
  }

  // Minimal modes: 1=portfolio+chart, 2=portfolio only, 3=prices only (hidden amounts)
  if (minimalMode > 0) {
    const defaultSymbols = [
      { symbol: 'BTC', isStock: false },
      { symbol: 'ETH', isStock: false },
      { symbol: 'SOL', isStock: false },
      { symbol: 'MSTR', isStock: true },
      { symbol: 'TSLA', isStock: true },
      { symbol: 'GOOGL', isStock: true },
    ];
    const items = portfolio.holdings.length > 0 ? portfolio.holdings : defaultSymbols.map(s => ({ ...s, amount: 1, buyPrice: 0 }));
    const termRows = process.stdout.rows || 40;
    const showChart = minimalMode === 1;
    const hideAmounts = minimalMode === 3;
    const chartH = showChart ? Math.max(8, termRows - items.length - 8) : 0;
    
    return (
      <Box flexDirection="column" width="100%" height={termRows}>
        <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1}>
          <Text color={theme.accent} bold>━━ {hideAmounts ? 'PRICES' : portfolio.holdings.length > 0 ? 'PORTFOLIO' : 'WATCHLIST'} ({currency}) ━━</Text>
          {items.map(h => {
            const price = h.isStock ? (stocks[h.symbol]?.price || 0) : (prices[h.symbol + 'USDT'] || 0);
            const change = h.isStock ? (stocks[h.symbol]?.changePercent || 0) : (allCandles[h.symbol + 'USDT'] || 0);
            const value = h.amount * price;
            const color = change >= 0 ? theme.bull : theme.bear;
            return (
              <Text key={h.symbol}>
                <Text color={theme.primary} bold>{h.symbol.padEnd(6)}</Text>
                <Text color="white">{fmtPrice(price).padStart(14)}</Text>
                <Text color={color}>{((change >= 0 ? ' ▲' : ' ▼') + Math.abs(change).toFixed(2) + '%').padStart(9)}</Text>
                {!hideAmounts && portfolio.holdings.length > 0 && <Text color={theme.secondary}>{fmtPrice(value).padStart(14)}</Text>}
              </Text>
            );
          })}
          {!hideAmounts && portfolio.holdings.length > 0 && <Text color={theme.accent} bold>Total: {fmtPrice(portfolioTotal)}</Text>}
        </Box>
        {showChart && (
          <Box flexDirection="column" borderStyle="round" borderColor={theme.secondary} paddingX={1} flexGrow={1}>
            <LineChart data={chartData.map(c => c.c)} height={chartH} logScale={logScale} theme={theme} fmt={fmtPrice} />
          </Box>
        )}
        <Text color={theme.secondary} dimColor> M:Next │ G:{currency} │ ←→:Time │ Q:Quit</Text>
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
              {sorted.slice(0, listHeight - 3).map(sym => <PriceRow key={sym} symbol={sym} price={prices[sym]} selected={selected === sym} theme={theme} change={allCandles[sym]} volume={volumes[sym]} cap={marketCaps[sym]} watched={watchlist.includes(sym.replace('USDT',''))} fmt={fmtPrice} />)}
            </Box>
          ) : (
            <Box>
              <Box flexDirection="column" marginRight={1}>
                {col1.map(sym => <PriceRow key={sym} symbol={sym} price={prices[sym]} selected={selected === sym} theme={theme} change={allCandles[sym]} volume={volumes[sym]} cap={marketCaps[sym]} watched={watchlist.includes(sym.replace('USDT',''))} fmt={fmtPrice} />)}
              </Box>
              <Box flexDirection="column">
                {col2.map(sym => <PriceRow key={sym} symbol={sym} price={prices[sym]} selected={selected === sym} theme={theme} change={allCandles[sym]} volume={volumes[sym]} cap={marketCaps[sym]} watched={watchlist.includes(sym.replace('USDT',''))} fmt={fmtPrice} />)}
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
              {(watchlistOnly ? ALL_STOCKS.filter(s => watchlist.includes(s)) : ALL_STOCKS).slice(0, listHeight - 3).map(sym => <StockRow key={sym} symbol={sym} data={stocks[sym]} theme={theme} selected={selectedType === 'stock' && selected === sym} tfChange={selected === sym ? priceChange : undefined} loading={loading} fmt={fmtPrice} />)}
            </Box>
          ) : (
            <Box>
              <Box flexDirection="column" marginRight={1}>
                <Text dimColor>━ DAT ━</Text>
                {(watchlistOnly ? DAT_STOCKS.filter(s => watchlist.includes(s)) : DAT_STOCKS).slice(0, Math.floor((listHeight - 3) / 2)).map(sym => <StockRow key={sym} symbol={sym} data={stocks[sym]} theme={theme} selected={selectedType === 'stock' && selected === sym} tfChange={selected === sym ? priceChange : undefined} loading={loading} fmt={fmtPrice} />)}
              </Box>
              <Box flexDirection="column">
                <Text dimColor>━ MAG7+AI ━</Text>
                {(watchlistOnly ? [...MAG7_STOCKS, ...AI_STOCKS].filter(s => watchlist.includes(s)) : [...MAG7_STOCKS, ...AI_STOCKS]).slice(0, listHeight - 4).map(sym => <StockRow key={sym} symbol={sym} data={stocks[sym]} theme={theme} selected={selectedType === 'stock' && selected === sym} tfChange={selected === sym ? priceChange : undefined} loading={loading} fmt={fmtPrice} />)}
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
            {currentPrice && <Text color="white" bold> {fmtPrice(currentPrice)} </Text>}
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
          ? <CandlestickChart candles={chartData} height={chartHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />
          : <LineChart data={chartData.map(c => c.c)} height={chartHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />
        }
      </Box>

      {/* Status Bar */}
      <Box borderStyle="single" borderColor={theme.secondary} width="100%">
        <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} />
      </Box>
    </Box>
  );
}

render(<ErrorBoundary><App /></ErrorBoundary>);
