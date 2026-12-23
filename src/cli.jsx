import React, { useState, useEffect, Component, useCallback, useMemo, useRef, memo } from 'react';
import { render, Text, Box, useInput } from 'ink';
import { WebSocket as WsClient } from 'ws';
import Spinner from 'ink-spinner';
import asciichart from 'asciichart';

const WebSocket = global.WebSocket || WsClient;

import YahooFinance from 'yahoo-finance2';
import { mkdirSync } from 'fs';
import { join } from 'path';
import {
  TOP_25, DAT_STOCKS, MAG7_STOCKS, AI_STOCKS, ALL_STOCKS,
  CONFIG_DIR, PORTFOLIO_FILE, PORTFOLIO_HISTORY_FILE, WATCHLIST_FILE,
  ALERTS_FILE, CUSTOM_ASSETS_FILE, UI_STATE_FILE, loadJson, saveJson, storageWarnings,
} from './constants.js';
import { fetchJson, describeError } from './net.js';
import { openUrl } from './open-url.js';

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

// ============================================================================
// TECHNICAL INDICATOR CALCULATIONS
// ============================================================================

function calculateSMA(data, period) {
  const result = [];
  for (let i = period - 1; i < data.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += data[i - j];
    }
    result.push(sum / period);
  }
  return result;
}

function calculateEMA(data, period) {
  if (data.length < period) return [];
  const result = [];
  const multiplier = 2 / (period + 1);

  // Start with SMA for first value
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += data[i];
  }
  let ema = sum / period;
  result.push(ema);

  // Calculate EMA for remaining values
  for (let i = period; i < data.length; i++) {
    ema = (data[i] - ema) * multiplier + ema;
    result.push(ema);
  }
  return result;
}

function calculateRSI(closes, period = 14) {
  if (closes.length < period + 1) return [];

  const result = [];
  let gains = 0;
  let losses = 0;

  // Calculate initial average gain/loss
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gains += change;
    else losses -= change;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  // First RSI
  const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  result.push(100 - (100 / (1 + rs)));

  // Calculate subsequent RSI values using Wilder's smoothing
  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;

    avgGain = ((avgGain * (period - 1)) + gain) / period;
    avgLoss = ((avgLoss * (period - 1)) + loss) / period;

    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    result.push(100 - (100 / (1 + rs)));
  }

  return result;
}

function calculateMACD(closes, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  if (closes.length < slowPeriod) return { macd: [], signal: [], histogram: [] };

  const fastEMA = calculateEMA(closes, fastPeriod);
  const slowEMA = calculateEMA(closes, slowPeriod);

  // MACD line = fast EMA - slow EMA
  const macd = [];
  const offset = slowPeriod - fastPeriod;
  for (let i = 0; i < slowEMA.length; i++) {
    macd.push(fastEMA[i + offset] - slowEMA[i]);
  }

  // Signal line = EMA of MACD
  const signal = calculateEMA(macd, signalPeriod);

  // Histogram = MACD - Signal
  const histogram = [];
  const signalOffset = macd.length - signal.length;
  for (let i = 0; i < signal.length; i++) {
    histogram.push(macd[i + signalOffset] - signal[i]);
  }

  return { macd, signal, histogram };
}

function findSupportResistance(candles, lookback = 20, numLevels = 3) {
  if (candles.length < lookback * 2) return { support: [], resistance: [] };

  const supports = [];
  const resistances = [];

  for (let i = lookback; i < candles.length - lookback; i++) {
    const current = candles[i];
    let isLow = true;
    let isHigh = true;

    for (let j = i - lookback; j <= i + lookback; j++) {
      if (j === i) continue;
      if (candles[j].l < current.l) isLow = false;
      if (candles[j].h > current.h) isHigh = false;
    }

    if (isLow) supports.push(current.l);
    if (isHigh) resistances.push(current.h);
  }

  // Sort and return top levels
  supports.sort((a, b) => a - b);
  resistances.sort((a, b) => b - a);

  // Get unique levels (cluster nearby levels)
  const cluster = (levels, threshold = 0.02) => {
    if (levels.length === 0) return [];
    const clustered = [levels[0]];
    for (let i = 1; i < levels.length; i++) {
      const last = clustered[clustered.length - 1];
      if (Math.abs(levels[i] - last) / last > threshold) {
        clustered.push(levels[i]);
      }
    }
    return clustered.slice(0, numLevels);
  };

  return {
    support: cluster(supports),
    resistance: cluster(resistances)
  };
}

function calculateCorrelationMatrix(symbols, priceHistory, period = 30) {
  const n = symbols.length;
  const matrix = [];

  for (let i = 0; i < n; i++) {
    matrix[i] = [];
    for (let j = 0; j < n; j++) {
      if (i === j) {
        matrix[i][j] = 1.0;
      } else {
        const data1 = priceHistory[symbols[i]] || [];
        const data2 = priceHistory[symbols[j]] || [];

        if (data1.length < period || data2.length < period) {
          matrix[i][j] = null;
          continue;
        }

        // Get last 'period' data points and calculate returns
        const returns1 = [];
        const returns2 = [];
        const len = Math.min(data1.length, data2.length, period);

        for (let k = data1.length - len; k < data1.length - 1; k++) {
          returns1.push((data1[k + 1] - data1[k]) / data1[k]);
          returns2.push((data2[k + 1] - data2[k]) / data2[k]);
        }

        // Calculate Pearson correlation
        const mean1 = returns1.reduce((a, b) => a + b, 0) / returns1.length;
        const mean2 = returns2.reduce((a, b) => a + b, 0) / returns2.length;

        let num = 0;
        let den1 = 0;
        let den2 = 0;

        for (let k = 0; k < returns1.length; k++) {
          const diff1 = returns1[k] - mean1;
          const diff2 = returns2[k] - mean2;
          num += diff1 * diff2;
          den1 += diff1 * diff1;
          den2 += diff2 * diff2;
        }

        const correlation = num / Math.sqrt(den1 * den2);
        matrix[i][j] = isNaN(correlation) ? null : correlation;
      }
    }
  }

  return matrix;
}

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

const NO_DATA = [];

// Data fetched for one symbol and timeframe must never be drawn under another.
// `data: null` records that the fetch for `key` returned nothing.
function useKeyed(key) {
  const [entry, setEntry] = useState({ key: null, data: NO_DATA });
  const current = entry.key === key;
  return [(current && entry.data) || NO_DATA, current && entry.data === null, setEntry];
}

// Binds one effect run to `key`: replies arriving after cleanup are dropped
function writer(key, setEntry) {
  let cancelled = false, received = false;
  return {
    set: data => { received = true; if (!cancelled) setEntry({ key, data }); },
    settle: () => { if (!cancelled && !received) setEntry(e => e.key === key ? e : { key, data: null }); },
    cancel: () => { cancelled = true; },
  };
}

const LineChart = memo(function LineChart({ data, height = 12, logScale = false, theme, fmt }) {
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
});

const CandlestickChart = memo(function CandlestickChart({ candles, height = 12, logScale = false, theme, fmt }) {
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
});

const StockRow = memo(function StockRow({ symbol, data, theme, selected, loading, fmt }) {
  if (!data) {
    return (
      <Box>
        <Text color={theme.secondary}>{selected ? '▶' : ' '}</Text>
        <Text color={theme.secondary}>{loading ? <Spinner type="dots" /> : '○'}</Text>
        <Text color={theme.secondary}>{symbol.padEnd(5)}{'---'.padStart(10)}{'---'.padStart(8)}</Text>
      </Box>
    );
  }
  const { price, changePercent, marketState } = data;
  const pct = changePercent;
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
});

const PriceRow = memo(function PriceRow({ symbol, price, selected, theme, change, volume, cap, watched, fmt }) {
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
});

function HelpScreen({ theme }) {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={2} paddingY={1}>
      <Text color={theme.accent} bold>━━ CRYPTOINK HELP ━━</Text>
      <Text> </Text>
      <Text color={theme.primary}>Navigation</Text>
      <Text color={theme.secondary}>  ↑↓    Navigate list       ←→    Change timeframe</Text>
      <Text color={theme.secondary}>  Tab   Cycle screens (9 screens)</Text>
      <Text> </Text>
      <Text color={theme.primary}>Quick Jump</Text>
      <Text color={theme.secondary}>  O     Correlation Matrix  I     Indicators (RSI/MACD)</Text>
      <Text> </Text>
      <Text color={theme.primary}>Portfolio & Assets</Text>
      <Text color={theme.secondary}>  P     Add holding         B     Set buy price</Text>
      <Text color={theme.secondary}>  A     Set alert           V     View alerts</Text>
      <Text color={theme.secondary}>  W     Toggle watchlist    X     Filter watchlist</Text>
      <Text color={theme.secondary}>  +     Add custom asset    -     Remove custom asset</Text>
      <Text> </Text>
      <Text color={theme.primary}>Display</Text>
      <Text color={theme.secondary}>  C     Chart type          L     Log scale</Text>
      <Text color={theme.secondary}>  S     Sort mode / S-R lines T     Theme</Text>
      <Text color={theme.secondary}>  F     Fullscreen          M     Minimal mode</Text>
      <Text color={theme.secondary}>  G     Currency (USD/GBP/BTC)</Text>
      <Text> </Text>
      <Text color={theme.primary}>Screen-Specific</Text>
      <Text color={theme.secondary}>  C     Toggle crypto/stock (Gainers, News)</Text>
      <Text color={theme.secondary}>  D     Cycle timeframes (Gainers)</Text>
      <Text color={theme.secondary}>  J/K   Navigate news (News screen)</Text>
      <Text> </Text>
      <Text color={theme.primary}>Other</Text>
      <Text color={theme.secondary}>  U     Update app          Q     Quit</Text>
      <Text> </Text>
      <Text dimColor>Press H or Esc to close</Text>
    </Box>
  );
}

function StatusBar({ theme, loading, fearGreed, btcDominance, alertMsg, searchQuery, currency, watchlistOnly, realtime, feed, stocksStale }) {
  const time = new Date().toLocaleTimeString();
  const fgColor = fearGreed > 60 ? theme.bull : fearGreed < 40 ? theme.bear : theme.accent;
  return (
    <Box justifyContent="space-between" paddingX={1} width="100%">
      <Box>
        {feed.problem ? <Text color={theme.bear} bold>✗ {feed.problem} · {feed.updatedAt ? `prices from ${new Date(feed.updatedAt).toLocaleTimeString()}` : 'no prices yet'}</Text>
          : loading ? <Text color={theme.secondary}><Spinner type="dots" /> Updating</Text> : <Text color={theme.bull}>● {realtime ? 'Realtime (WS)' : 'Live'}</Text>}
        {stocksStale && <Text color={theme.bear}> │ Stocks stale</Text>}
        {watchlistOnly && <Text color={theme.accent}> │ ★ Watchlist</Text>}
        {fearGreed > 0 && <Text color={fgColor}> │ F&G: {fearGreed}</Text>}
        {btcDominance > 0 && <Text color={theme.secondary}> │ BTC.D: {btcDominance.toFixed(1)}%</Text>}
        <Text color={theme.accent}> │ {currency}</Text>
        {alertMsg && <Text color={theme.accent} bold> │ {alertMsg}</Text>}
        {searchQuery !== null && <Text color={theme.accent} bold> │ /{searchQuery}_</Text>}
      </Box>
      <Text color={theme.secondary}>
        {(process.stdout.columns || 80) >= 110
          ? <><Text color={theme.accent}>H</Text>:Help <Text color={theme.accent}>X</Text>:★ <Text color={theme.accent}>M</Text>:Mini <Text color={theme.accent}>/</Text>:Search <Text color={theme.accent}>Q</Text>:Quit</>
          : <><Text color={theme.accent}>H</Text>:Help <Text color={theme.accent}>Q</Text>:Quit</>}
      </Text>
      <Text color={theme.secondary}>⏱ {time}</Text>
    </Box>
  );
}

const PortfolioRow = memo(function PortfolioRow({ holding, price, theme }) {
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
});

function ProgressBar({ current, total, width = 40, theme }) {
  const progress = Math.min(1, Math.max(0, current / total));
  const filled = Math.floor(progress * width);
  const empty = width - filled;
  return (
    <Text>
      <Text color={theme.bull}>{'█'.repeat(filled)}</Text>
      <Text color={theme.secondary}>{'░'.repeat(empty)}</Text>
      <Text color="white"> {(progress * 100).toFixed(1)}%</Text>
    </Text>
  );
}

const FundamentalsView = memo(function FundamentalsView({ stats, error, chartData, theme, height }) {
  if (!stats && error) return <Text color={theme.bear}>✗ Bitcoin network stats unavailable ({error}). Tab to another screen and back to retry.</Text>;
  if (!stats) return <Text color={theme.secondary}><Spinner type="dots" /> Loading fundamentals...</Text>;
  
  const hashrateEH = (stats.hash_rate / 1e9).toFixed(1); // GH/s -> EH/s
  const difficultyT = (stats.difficulty / 1e12).toFixed(1); 
  
  const blocksTotal = stats.n_blocks_total;
  const nextHalving = 1050000;
  const prevHalving = 840000;
  const halvingProg = blocksTotal - prevHalving;
  const halvingTotal = nextHalving - prevHalving;
  
  const chartH = Math.max(8, height - 12);
  
  return (
    <Box flexDirection="column" width="100%" height={height}>
      <Box borderStyle="round" borderColor={theme.accent} flexDirection="column" paddingX={1} marginBottom={0}>
        <Text color={theme.accent} bold>━━ BITCOIN NETWORK ━━</Text>
        <Box marginTop={0} justifyContent="space-between">
          <Box flexDirection="column">
            <Text color={theme.secondary}>Hashrate</Text>
            <Text color={theme.bull} bold>{hashrateEH} EH/s</Text>
          </Box>
          <Box flexDirection="column">
            <Text color={theme.secondary}>Difficulty</Text>
            <Text color="white" bold>{difficultyT} T</Text>
          </Box>
          <Box flexDirection="column">
            <Text color={theme.secondary}>Block Height</Text>
            <Text color="white" bold>{blocksTotal.toLocaleString()}</Text>
          </Box>
          <Box flexDirection="column">
            <Text color={theme.secondary}>Avg Block Time</Text>
            <Text color={stats.minutes_between_blocks > 10 ? theme.bear : theme.bull} bold>{stats.minutes_between_blocks.toFixed(2)} min</Text>
          </Box>
          <Box flexDirection="column">
            <Text color={theme.secondary}>MemPool / Fees</Text>
            <Text color="white" bold>{stats.n_tx.toLocaleString()} txs</Text>
          </Box>
        </Box>
      </Box>

      <Box borderStyle="round" borderColor={theme.primary} flexDirection="column" paddingX={1} marginBottom={0}>
        <Text color={theme.primary} bold>━━ HALVING PROGRESS ━━</Text>
        <Box marginTop={0}>
           <ProgressBar current={halvingProg} total={halvingTotal} width={process.stdout.columns ? Math.min(60, process.stdout.columns - 20) : 40} theme={theme} />
        </Box>
        <Text color={theme.secondary} dimColor>
          Block {blocksTotal.toLocaleString()} / {nextHalving.toLocaleString()} (Next: ~2028)
        </Text>
      </Box>
      
      <Box borderStyle="round" borderColor={theme.secondary} flexDirection="column" paddingX={1} flexGrow={1}>
        <Text color={theme.accent} bold>📈 Hashrate Trend (30 Days)</Text>
        {chartData.length > 1 
          ? <LineChart data={chartData} height={chartH} logScale={false} theme={theme} fmt={v => (v/1e6).toFixed(0) + 'E'} />
          : <Text color={theme.secondary}><Spinner type="dots" /> Loading chart...</Text>
        }
      </Box>
    </Box>
  );
});

function App({ realtime = false }) {
  const [customAssets, setCustomAssets] = useState(() => loadJson(CUSTOM_ASSETS_FILE, { cryptos: [], stocks: [] }));
  const [prices, setPrices] = useState({});
  const [uiState] = useState(() => loadJson(UI_STATE_FILE, {}));
  
  const [selected, setSelected] = useState(uiState.selected || 'BTCUSDT');
  const [selectedType, setSelectedType] = useState(uiState.selectedType || 'crypto');
  const [portfolio, setPortfolio] = useState(() => loadJson(PORTFOLIO_FILE, { holdings: [] }));
  const [editMode, setEditMode] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [alerts, setAlerts] = useState(() => loadJson(ALERTS_FILE, []));
  // A fired price alert stays until dismissed; other notices must not wipe it
  const [notice, setAlertMsg] = useState(null);
  const [fired, setFired] = useState(null);
  const alertMsg = fired ? `${fired} (Esc to dismiss)` : notice;
  useInput((_, key) => { if (key.escape) setFired(null); });
  const [portfolioHistory, setPortfolioHistory] = useState(() => loadJson(PORTFOLIO_HISTORY_FILE, []));
  const [searchQuery, setSearchQuery] = useState(null);
  const [interval, setIntervalIdx] = useState(uiState.interval !== undefined ? uiState.interval : 2);
  const [chartType, setChartType] = useState('line');
  const [allCandles, setAllCandles] = useState({});
  const [logScale, setLogScale] = useState(false);
  const [themeIdx, setThemeIdx] = useState(uiState.themeIdx || 0);
  const [minimalMode, setMinimalMode] = useState(0); 
  const [currency, setCurrency] = useState(uiState.currency || 'USD'); 
  const [gbpRate, setGbpRate] = useState(0.79); 
  const [loading, setLoading] = useState(true);
  const [stocks, setStocks] = useState({});
  const [fearGreed, setFearGreed] = useState(0);
  const [btcDominance, setBtcDominance] = useState(0);
  const [volumes, setVolumes] = useState({});
  const [marketCaps, setMarketCaps] = useState({});
  const [sortBy, setSortBy] = useState('rank'); // rank, price, change, volume, cap
  const [watchlist, setWatchlist] = useState(() => loadJson(WATCHLIST_FILE, []));
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  // Health of the crypto price feed; prices stay on screen while it is down
  const [feed, setFeed] = useState({ problem: null, updatedAt: null });
  const [stocksStale, setStocksStale] = useState(false);
  const [btcStatsError, setBtcStatsError] = useState(null);
  const [, forceUpdate] = useState(0);
  const [fullscreenChart, setFullscreenChart] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [btcStats, setBtcStats] = useState(null);
  const [btcHashrateChart, setBtcHashrateChart] = useState([]);

  // New feature state variables
  const [gainersData, setGainersData] = useState([]);
  const [gainersType, setGainersType] = useState('crypto'); // 'crypto' | 'stock'
  const [gainersTimeframe, setGainersTimeframe] = useState('24h'); // '1h' | '24h' | '7d'
  const [listingsData, setListingsData] = useState([]);
  const [whaleData, setWhaleData] = useState([]);
  const [newsData, setNewsData] = useState([]);
  const [newsType, setNewsType] = useState('crypto'); // 'crypto' | 'stock'
  const [newsIndex, setNewsIndex] = useState(0);
  const [correlationData, setCorrelationData] = useState([]);
  const [correlationMatrix, setCorrelationMatrix] = useState([]);
  const [indicatorView, setIndicatorView] = useState('none'); // 'none' | 'rsi' | 'macd' | 'all'
  const [showSR, setShowSR] = useState(false); // Support/Resistance lines
  const [calculatedIndicators, setCalculatedIndicators] = useState({ rsi: [], macd: null, ema: [], sr: null });
  const [selectedNewsIndex, setSelectedNewsIndex] = useState(0);
  const [correlationSymbols, setCorrelationSymbols] = useState(['BTC', 'ETH', 'SOL', 'BNB', 'XRP']);

  const candleKey = `${selected}|${interval}`;
  const historyKey = `${interval}|${portfolio.holdings.map(h => `${h.symbol}:${h.amount}`).join(',')}`;
  const [candles, candlesFailed, setCandleEntry] = useKeyed(candleKey);
  const [stockCandles, stockCandlesFailed, setStockEntry] = useKeyed(candleKey);
  const [calcPortfolioHistory, historyFailed, setHistoryEntry] = useKeyed(historyKey);
  // Tell the user about damaged or unwritable settings files
  useEffect(() => {
    let shown = 0;
    const check = () => {
      if (storageWarnings.length > shown) {
        shown = storageWarnings.length;
        setAlertMsg(`⚠ ${storageWarnings[shown - 1]}`);
      }
    };
    check();
    const id = setInterval(check, 1000);
    return () => clearInterval(id);
  }, []);

  // Save UI State — debounced so arrow-key navigation doesn't hit the disk per keypress,
  // with a synchronous flush on exit so the last change isn't lost
  const uiStateRef = useRef(null);
  uiStateRef.current = { selected, selectedType, interval, themeIdx, currency };
  useEffect(() => {
    const id = setTimeout(() => saveJson(UI_STATE_FILE, uiStateRef.current), 1000);
    return () => clearTimeout(id);
  }, [selected, selectedType, interval, themeIdx, currency]);
  useEffect(() => {
    const flush = () => { try { saveJson(UI_STATE_FILE, uiStateRef.current); } catch {} };
    process.on('exit', flush);
    return () => process.off('exit', flush);
  }, []);

  // Handle terminal resize
  useEffect(() => {
    const onResize = () => forceUpdate(n => n + 1);
    process.stdout.on('resize', onResize);
    return () => process.stdout.off('resize', onResize);
  }, []);

  // Fetch BTC Stats
  useEffect(() => {
    if (selectedType !== 'fundamentals') return;
    const fetchBtcStats = async () => {
      try {
        const data = await fetchJson('https://api.blockchain.info/stats');
        if (typeof data?.minutes_between_blocks !== 'number') throw new Error('unexpected response');
        setBtcStats(data);
        setBtcStatsError(null);

        const chartData = await fetchJson('https://api.blockchain.info/charts/hash-rate?timespan=30days&format=json');
        if (chartData.values) setBtcHashrateChart(chartData.values.map(v => v.y));
      } catch (e) { setBtcStatsError(describeError(e)); }
    };
    fetchBtcStats();
  }, [selectedType]);

  const isNarrow = (process.stdout.columns || 80) < 135;

  // Dynamic lists including custom assets — also the fetch/subscribe lists
  const allCryptos = useMemo(() => [...TOP_25, ...customAssets.cryptos.map(c => c.toUpperCase() + 'USDT')], [customAssets]);
  const allStocks = useMemo(() => [...ALL_STOCKS, ...customAssets.stocks.map(s => s.toUpperCase())], [customAssets]);

  const themeNames = Object.keys(THEMES);
  const theme = THEMES[themeNames[themeIdx]];
  
  const btcPrice = prices['BTCUSDT'] || 1;
  
  const fmtPrice = useCallback((usd, short = false) => {
    if (currency === 'BTC') {
      const btc = usd / btcPrice;
      return (short ? '' : '₿') + (btc >= 1 ? btc.toFixed(2) : btc >= 0.01 ? btc.toFixed(4) : btc.toFixed(6));
    }
    const val = currency === 'GBP' ? usd * gbpRate : usd;
    const sym = currency === 'GBP' ? '£' : '$';
    if (short) return val >= 1e6 ? (val/1e6).toFixed(1)+'M' : val >= 1e3 ? (val/1e3).toFixed(1)+'K' : val.toFixed(0);
    const opts = val >= 100 ? { maximumFractionDigits: 0 } : val >= 1 ? { maximumFractionDigits: 2 }
      : val >= 0.01 ? { maximumFractionDigits: 4 } : { maximumSignificantDigits: 2 };
    return sym + val.toLocaleString(undefined, opts);
  }, [currency, gbpRate, currency === 'BTC' ? btcPrice : 0]);

  useInput((input, key) => {
    // While text is being typed, letters are text and not commands (Ctrl+C still quits)
    const typing = editMode !== null || searchQuery !== null;
    if (input === 'q' && !typing) process.exit(0);
    if (input === 'h' && !typing) { setShowHelp(h => !h); return; }
    if (key.escape) setShowHelp(false);
    if (showHelp) return;
    
    if (editMode) {
      if (key.return) {
        if (editMode === 'add_asset') {
          const sym = editValue.toUpperCase().trim();
          if (sym) {
            const newAssets = { ...customAssets };
            // Determine if crypto or stock based on current tab or symbol format
            if (selectedType === 'crypto' || sym.endsWith('USDT')) {
              const cleanSym = sym.replace('USDT', '');
              if (!newAssets.cryptos.includes(cleanSym)) {
                newAssets.cryptos = [...newAssets.cryptos, cleanSym];
              }
            } else {
              if (!newAssets.stocks.includes(sym)) {
                newAssets.stocks = [...newAssets.stocks, sym];
              }
            }
            setCustomAssets(newAssets);
            saveJson(CUSTOM_ASSETS_FILE, newAssets);
            setAlertMsg(`✓ Added ${sym}`);
            setTimeout(() => setAlertMsg(null), 2000);
          }
          setEditMode(null);
          setEditValue('');
          return;
        }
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
      } else {
        // Filter each character: pasted text such as "1,000" arrives in one piece
        const accepted = input.replace(editMode === 'add_asset' ? /[^a-zA-Z0-9]/g : /[^0-9.]/g, '');
        if (accepted) setEditValue(v => v + accepted);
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
        const cryptoList = allCryptos.filter(s => prices[s]);
        const stockList = allStocks.filter(s => stocks[s]);
        const allList = [...cryptoList, ...stockList];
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
    // Add custom asset
    if (input === '+') {
      setEditMode('add_asset');
      setEditValue('');
      return;
    }
    // Remove custom asset
    if (input === '-') {
      const sym = selectedType === 'crypto' ? selected.replace('USDT', '').toLowerCase() : selected.toLowerCase();
      const newAssets = { ...customAssets };
      if (selectedType === 'crypto' && customAssets.cryptos.map(c => c.toLowerCase()).includes(sym)) {
        newAssets.cryptos = customAssets.cryptos.filter(c => c.toLowerCase() !== sym);
        setCustomAssets(newAssets);
        saveJson(CUSTOM_ASSETS_FILE, newAssets);
        setAlertMsg(`✓ Removed ${sym.toUpperCase()}`);
        setTimeout(() => setAlertMsg(null), 2000);
      } else if (selectedType === 'stock' && customAssets.stocks.map(s => s.toLowerCase()).includes(sym)) {
        newAssets.stocks = customAssets.stocks.filter(s => s.toLowerCase() !== sym);
        setCustomAssets(newAssets);
        saveJson(CUSTOM_ASSETS_FILE, newAssets);
        setAlertMsg(`✓ Removed ${sym.toUpperCase()}`);
        setTimeout(() => setAlertMsg(null), 2000);
      }
    }
    if (key.tab) {
      const types = ['crypto', 'stock', 'portfolio', 'fundamentals', 'gainers', 'listings', 'whale', 'news', 'correlation'];
      const idx = types.indexOf(selectedType);
      setSelectedType(types[(idx + 1) % types.length]);
      if (selectedType === 'crypto') setSelected(DAT_STOCKS[0]);
      else if (selectedType === 'stock') setSelected(portfolio.holdings[0]?.symbol || 'BTCUSDT');
      else if (selectedType === 'portfolio') setSelected('BTCUSDT');
      else setSelected('BTCUSDT');
    }

    // New feature key bindings
    if (input === 'o') { // O for cOrrelation
      setSelectedType('correlation');
      setSelected('BTCUSDT');
    }
    if (input === 'i') { // I for Indicators
      const views = ['none', 'rsi', 'macd', 'all'];
      const currentIdx = views.indexOf(indicatorView);
      setIndicatorView(views[(currentIdx + 1) % views.length]);
    }
    if (input === 's' && (selectedType === 'crypto' || selectedType === 'stock' || indicatorView !== 'none')) {
      // S for Support/Resistance or Sort
      if (indicatorView !== 'none') {
        setShowSR(s => !s);
      } else if (selectedType === 'crypto') {
        const sorts = ['rank', 'price', 'change', 'volume', 'cap'];
        setSortBy(s => sorts[(sorts.indexOf(s) + 1) % sorts.length]);
      }
    }

    // Screen-specific key bindings
    if (selectedType === 'gainers') {
      if (input === 'c') setGainersType(t => t === 'crypto' ? 'stock' : 'crypto');
      if (input === 'd') {
        const tfs = ['1h', '24h', '7d'];
        const idx = tfs.indexOf(gainersTimeframe);
        setGainersTimeframe(tfs[(idx + 1) % tfs.length]);
      }
    }
    if (selectedType === 'news') {
      if (input === 'c') setNewsType(t => t === 'crypto' ? 'stock' : 'crypto');
      if (input === 'j' || key.downArrow) setSelectedNewsIndex(i => Math.min(newsData.length - 1, i + 1));
      if (input === 'k' || key.upArrow) setSelectedNewsIndex(i => Math.max(0, i - 1));
      if (key.return && newsData[selectedNewsIndex]) {
        openUrl(newsData[selectedNewsIndex].url, message => {
          setAlertMsg(message);
          setTimeout(() => setAlertMsg(null), 8000);
        });
      }
    }

    if (selectedType === 'crypto') {
      const sorted = allCryptos.filter(s => prices[s]);
      const idx = sorted.indexOf(selected);
      if (key.upArrow && idx > 0) setSelected(sorted[idx - 1]);
      if (key.downArrow && idx < sorted.length - 1) setSelected(sorted[idx + 1]);
    } else if (selectedType === 'stock') {
      const idx = allStocks.indexOf(selected);
      if (key.upArrow && idx > 0) setSelected(allStocks[idx - 1]);
      if (key.downArrow && idx < allStocks.length - 1) setSelected(allStocks[idx + 1]);
    }
    if (key.leftArrow) setIntervalIdx(i => Math.max(0, i - 1));
    if (key.rightArrow) setIntervalIdx(i => Math.min(INTERVALS.length - 1, i + 1));
    if (input === 'c' && !['gainers', 'news'].includes(selectedType)) setChartType(t => t === 'candle' ? 'line' : 'candle');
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
    if (input === 'w' && (selectedType === 'crypto' || selectedType === 'stock')) {
      const sym = selectedType === 'crypto' ? selected.replace('USDT', '') : selected;
      const newList = watchlist.includes(sym) ? watchlist.filter(s => s !== sym) : [...watchlist, sym];
      setWatchlist(newList);
      saveJson(WATCHLIST_FILE, newList);
    }
    if (input === 'x') setWatchlistOnly(w => !w);
    if (input === 'f') setFullscreenChart(f => !f);
    if (input === 'u') {
      const { execSync } = require('child_process');
      try {
        // Check if installed via npm
        const isNpm = process.argv[1]?.includes('node_modules') || process.argv[1]?.includes('npx');
        if (isNpm) {
          setAlertMsg('Updating via npm...');
          execSync('npm update -g cryptoink', { stdio: 'inherit' });
        } else {
          // Binary install - use update script
          const updateUrl = 'https://raw.githubusercontent.com/faisalnazir/cryptoink/main/update.sh';
          const tmpFile = join(CONFIG_DIR, 'update.sh');
          mkdirSync(CONFIG_DIR, { recursive: true });
          execSync(`curl -fsSL -o "${tmpFile}" "${updateUrl}"`, { stdio: 'inherit' });
          execSync(`bash "${tmpFile}"`, { stdio: 'inherit' });
        }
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
    const remaining = [];
    const hits = [];
    let changed = false;
    for (const alert of alerts) {
      const price = prices[alert.symbol + 'USDT'];
      if (!price) {
        remaining.push(alert);
      } else if (!(alert.startPrice > 0)) {
        // Set before a price had loaded: the first price seen is the starting point
        remaining.push({ ...alert, startPrice: price });
        changed = true;
      } else {
        const falling = alert.startPrice > alert.target;
        if (falling ? price <= alert.target : price >= alert.target) {
          const now = price.toLocaleString('en-US', { maximumSignificantDigits: 6 });
          hits.push(`🔔 ${alert.symbol} ${falling ? 'fell' : 'rose'} to $${now} (alert $${alert.target})`);
          changed = true;
        } else {
          remaining.push(alert);
        }
      }
    }
    if (!changed) return;
    // Save once, so alerts that fire together are all removed
    setAlerts(remaining);
    saveJson(ALERTS_FILE, remaining);
    if (hits.length) {
      setFired(previous => [previous, ...hits].filter(Boolean).join(' │ '));
      process.stdout.write('\x07'); // terminal bell
    }
  }, [prices, alerts]);

  // USD price of a holding, or null while it is unknown (never treat that as 0)
  const priceOf = h => (h.isStock ? stocks[h.symbol]?.price : prices[h.symbol + 'USDT']) || null;

  // Track portfolio value history
  useEffect(() => {
    if (!portfolio.holdings.length || !Object.keys(prices).length) return;
    // A snapshot is permanent, so wait until every holding has a price
    if (portfolio.holdings.some(h => priceOf(h) === null)) return;
    const total = portfolio.holdings.reduce((a, h) => a + h.amount * priceOf(h), 0);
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
    const out = writer(historyKey, setHistoryEntry);
    const setCalcPortfolioHistory = out.set;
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
    fetchPortfolioHistory().then(out.settle);
    return out.cancel;
  }, [selectedType, portfolio, interval]);

  useEffect(() => {
    const fail = problem => { setFeed(f => ({ ...f, problem })); setLoading(false); };
    const succeed = () => { setFeed({ problem: null, updatedAt: Date.now() }); setLoading(false); };

    if (realtime) {
      let ws, retry, stopped = false, delay = 1000, lastMessage = Date.now();
      const connect = () => {
        lastMessage = Date.now();
        const reconnect = () => {
          if (stopped) return;
          fail('Reconnecting');
          retry = setTimeout(connect, delay);
          delay = Math.min(delay * 2, 30000);
        };
        try {
          ws = new WebSocket('wss://stream.binance.com:9443/ws/!miniTicker@arr');
        } catch { reconnect(); return; }
        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (!Array.isArray(data)) return;
            lastMessage = Date.now();
            delay = 1000;
            succeed();
            setPrices(prev => {
              const next = { ...prev };
              let changed = false;
              data.forEach(t => {
                if (allCryptos.includes(t.s)) {
                  next[t.s] = parseFloat(t.c);
                  changed = true;
                }
              });
              return changed ? next : prev;
            });
          } catch {}
        };
        ws.onerror = () => {}; // a close event follows, which reconnects
        ws.onclose = reconnect;
      };
      connect();
      // A dropped network can leave the socket open but silent
      const watchdog = setInterval(() => {
        if (Date.now() - lastMessage > 30000) { lastMessage = Date.now(); ws?.close(); }
      }, 5000);
      return () => { stopped = true; clearTimeout(retry); clearInterval(watchdog); ws?.close(); };
    } else {
      let busy = false, stopped = false;
      const fetchPrices = async () => {
        if (busy) return;
        busy = true;
        try {
          const data = await fetchJson('https://api.binance.com/api/v3/ticker/price');
          if (!Array.isArray(data)) throw new Error('unexpected response');
          const filtered = Object.fromEntries(
            data.filter(t => allCryptos.includes(t.symbol)).map(t => [t.symbol, parseFloat(t.price)])
          );
          if (!stopped) { setPrices(filtered); succeed(); }
        } catch (e) { if (!stopped) fail(describeError(e)); }
        finally { busy = false; }
      };
      fetchPrices();
      const id = setInterval(fetchPrices, 5000);
      return () => { stopped = true; clearInterval(id); };
    }
  }, [customAssets, realtime]); // Re-run when custom assets change

  useEffect(() => {
    // Each source is independent: one being down must not blank the others
    const fetchMarketData = async () => {
      try {
        const fgData = await fetchJson('https://api.alternative.me/fng/?limit=1');
        if (fgData.data?.[0]) setFearGreed(parseInt(fgData.data[0].value));
      } catch {}

      try {
        const domData = await fetchJson('https://api.binance.com/api/v3/ticker/24hr');
        const vols = Object.fromEntries(domData.filter(t => allCryptos.includes(t.symbol)).map(t => [t.symbol, parseFloat(t.quoteVolume)]));
        setVolumes(vols);
      } catch {}

      // Dominance is BTC's share of total crypto market cap
      try {
        const global = await fetchJson('https://api.coingecko.com/api/v3/global');
        const share = global?.data?.market_cap_percentage?.btc;
        if (share > 0) setBtcDominance(share);
      } catch {}

      try {
        const cgData = await fetchJson('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&sparkline=false');
        const caps = {};
        cgData.forEach(c => { caps[c.symbol.toUpperCase() + 'USDT'] ??= c.market_cap; });
        setMarketCaps(caps);
      } catch {}

      // Fetch GBP rate from Yahoo Finance
      try {
        const fxQuote = await yahooFinance.quote('GBPUSD=X');
        if (fxQuote?.regularMarketPrice) setGbpRate(1 / fxQuote.regularMarketPrice);
      } catch {}
    };
    fetchMarketData();
    const id = setInterval(fetchMarketData, 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const doFetchStocks = async () => {
      try {
        // Batch fetch all stocks at once
        const quotes = await yahooFinance.quote(allStocks);
        const stockData = {};
        const arr = Array.isArray(quotes) ? quotes : [quotes];
        arr.forEach(q => {
          if (q?.symbol) {
            stockData[q.symbol] = {
              price: q.regularMarketPrice || q.preMarketPrice || q.postMarketPrice || 0,
              change: q.regularMarketChange || 0,
              changePercent: q.regularMarketChangePercent || 0,
              marketState: q.marketState || 'CLOSED',
              name: q.shortName || q.symbol,
              volume: q.averageDailyVolume3Month || 0,
              cap: q.marketCap || 0
            };
          }
        });
        if (Object.keys(stockData).length > 0) { setStocks(stockData); setStocksStale(false); }
        else setStocksStale(true);
      } catch { setStocksStale(true); }
    };
    doFetchStocks();
    const id = setInterval(doFetchStocks, 60000);
    return () => clearInterval(id);
  }, [customAssets]);

  useEffect(() => {
    const out = writer(candleKey, setCandleEntry);
    const setCandles = out.set;
    const fetchCandles = async () => {
      if (selectedType !== 'crypto') return;
      try {
        const { api, limit } = INTERVALS[interval];
        const data = await fetchJson(`https://api.binance.com/api/v3/klines?symbol=${selected}&interval=${api}&limit=${limit}`);
        const parsed = data.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4] }));
        setCandles(parsed);
      } catch {} // keep the last chart; the price feed reports connection problems
    };
    const refresh = () => fetchCandles().then(out.settle);
    refresh();
    const id = setInterval(refresh, 10000);
    return () => { out.cancel(); clearInterval(id); };
  }, [selected, interval, selectedType]);

  useEffect(() => {
    const out = writer(candleKey, setStockEntry);
    const setStockCandles = out.set;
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
    const refresh = () => fetchStockCandles().then(out.settle);
    refresh();
    const id = setInterval(refresh, 60000);
    return () => { out.cancel(); clearInterval(id); };
  }, [selected, interval, selectedType]);

  useEffect(() => {
    const fetchAllCandles = async () => {
      try {
        const { api } = INTERVALS[interval];
        const results = {};
        await Promise.all(allCryptos.map(async (symbol) => {
          try {
            const data = await fetchJson(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${api}&limit=2`);
            if (data.length >= 2) {
              const previousClose = +data[data.length - 2][4];
              const close = +data[data.length - 1][4];
              results[symbol] = ((close - previousClose) / previousClose) * 100;
            }
          } catch {}
        }));
        // Merge so that a failed refresh does not reset changes to 0%
        setAllCandles(prev => ({ ...prev, ...results }));
      } catch {}
    };
    fetchAllCandles();
    const id = setInterval(fetchAllCandles, 30000);
    return () => clearInterval(id);
  }, [interval, customAssets]);

  // ============================================================================
  // NEW FEATURE DATA FETCHING
  // ============================================================================

  // Fetch Gainers/Losers data (crypto only — stock gainers derive from the main stocks poll)
  useEffect(() => {
    if (selectedType !== 'gainers' || gainersType !== 'crypto') return;
    const fetchGainers = async () => {
      try {
        const res = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false&price_change_percentage=1h,24h,7d');
        const data = await res.json();
        const key = gainersTimeframe === '1h' ? 'change1h' : gainersTimeframe === '7d' ? 'change7d' : 'change24h';
        setGainersData(Array.isArray(data) ? data.map(c => ({
          symbol: c.symbol.toUpperCase(),
          name: c.name,
          price: c.current_price,
          change1h: c.price_change_percentage_1h_in_currency || 0,
          change24h: c.price_change_percentage_24h || 0,
          change7d: c.price_change_percentage_7d_in_currency || 0,
          volume: c.total_volume,
          cap: c.market_cap
        })).sort((a, b) => b[key] - a[key]) : []);
      } catch (e) { console.error('Gainers fetch error:', e.message); }
    };
    fetchGainers();
    const id = setInterval(fetchGainers, 60000);
    return () => clearInterval(id);
  }, [selectedType, gainersType, gainersTimeframe]);

  // Stock gainers: sort the quotes the main poll already holds — no extra requests
  useEffect(() => {
    if (selectedType !== 'gainers' || gainersType !== 'stock') return;
    const data = Object.entries(stocks)
      .map(([symbol, s]) => ({
        symbol,
        name: s.name || symbol,
        price: s.price,
        change1h: 0,
        change24h: s.changePercent || 0,
        change7d: 0,
        volume: s.volume || 0,
        cap: s.cap || 0
      }))
      .sort((a, b) => b.change24h - a.change24h);
    setGainersData(data);
  }, [selectedType, gainersType, stocks]);

  // Fetch New Listings (Binance new symbols)
  useEffect(() => {
    if (selectedType !== 'listings') return;
    const fetchListings = async () => {
      try {
        const res = await fetch('https://api.binance.com/api/v3/ticker/24hr');
        const data = await res.json();
        // Filter for newer/higher volume trading pairs
        const filtered = data
          .filter(t => t.symbol.endsWith('USDT') && parseFloat(t.quoteVolume) > 1000000)
          .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
          .slice(0, 50)
          .map(t => ({
            symbol: t.symbol.replace('USDT', ''),
            price: parseFloat(t.lastPrice),
            change: parseFloat(t.priceChangePercent),
            volume: parseFloat(t.quoteVolume),
            trades: parseInt(t.count)
          }));
        setListingsData(filtered);
      } catch (e) { console.error('Listings fetch error:', e.message); }
    };
    fetchListings();
    const id = setInterval(fetchListings, 60000);
    return () => clearInterval(id);
  }, [selectedType]);

  // Fetch Whale Alerts
  useEffect(() => {
    if (selectedType !== 'whale') return;
    const fetchWhales = async () => {
      try {
        // Using Whale Alert API (free tier, no key for limited access)
        const res = await fetch('https://api.whale-alert.io/v1/transaction?api_key=demo&min_value=500000&limit=20');
        const data = await res.json();
        if (data.transactions) {
          const formatted = data.transactions
            .filter(t => t.to_owner || t.from_owner)
            .slice(0, 20)
            .map(t => ({
              symbol: t.symbol,
              amount: t.amount,
              amountUsd: t.amount_usd || 0,
              from: t.from_owner || 'Unknown',
              to: t.to_owner || 'Unknown',
              timestamp: new Date(t.timestamp * 1000)
            }));
          setWhaleData(formatted);
        }
      } catch (e) {
        // Fallback: show mock data if API fails
        setWhaleData([]);
      }
    };
    fetchWhales();
    const id = setInterval(fetchWhales, 120000); // 2 minutes
    return () => clearInterval(id);
  }, [selectedType]);

  // Fetch News
  useEffect(() => {
    if (selectedType !== 'news') return;
    const fetchNews = async () => {
      try {
        if (newsType === 'crypto') {
          // Using CryptoCompare news API (free)
          const res = await fetch('https://min-api.cryptocompare.com/data/v2/news/?lang=EN&limit=50');
          const data = await res.json();
          if (data.Data) {
            const formatted = data.Data
              .filter(n => n.title && n.published_on)
              .map(n => {
                const pubDate = new Date(n.published_on * 1000);
                return {
                  title: n.title,
                  source: n.source,
                  url: n.url,
                  published_at: isNaN(pubDate.getTime()) ? new Date() : pubDate,
                  body: n.body?.substring(0, 150) + '...'
                };
              });
            setNewsData(formatted);
          }
        } else {
          // Stock news using a simple news API
          // Using NewsAPI for market news
          const res = await fetch('https://newsapi.org/v2/everything?q=stock+market+trading&apiKey=354e9e9e2b5449389460db5fe5d2e6e7&pageSize=50');
          const data = await res.json();
          if (data.articles) {
            const formatted = data.articles
              .filter(a => a.title && a.title !== '[Removed]' && a.publishedAt)
              .map(a => {
                const pubDate = new Date(a.publishedAt);
                return {
                  title: a.title,
                  source: a.source?.name || 'Unknown',
                  url: a.url,
                  published_at: isNaN(pubDate.getTime()) ? new Date() : pubDate,
                  body: a.description?.substring(0, 150) + '...' || ''
                };
              });
            setNewsData(formatted);
          }
        }
      } catch (e) { console.error('News fetch error:', e.message); }
    };
    fetchNews();
    const id = setInterval(fetchNews, 300000); // 5 minutes
    return () => clearInterval(id);
  }, [selectedType, newsType]);

  // Fetch Correlation Matrix data
  useEffect(() => {
    if (selectedType !== 'correlation') return;
    const fetchCorrelationData = async () => {
      try {
        const symbols = correlationSymbols.map(s => s + 'USDT');
        const priceHistory = {};

        await Promise.all(symbols.map(async (symbol) => {
          try {
            const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=1d&limit=30`);
            const data = await res.json();
            priceHistory[symbol.replace('USDT', '')] = data.map(k => parseFloat(k[4]));
          } catch {}
        }));

        const matrix = calculateCorrelationMatrix(correlationSymbols, priceHistory, 30);
        setCorrelationMatrix(matrix);
        setCorrelationData(priceHistory);
      } catch (e) { console.error('Correlation fetch error:', e.message); }
    };
    fetchCorrelationData();
    const id = setInterval(fetchCorrelationData, 300000); // 5 minutes
    return () => clearInterval(id);
  }, [selectedType, correlationSymbols]);

  // Calculate technical indicators for current chart
  useEffect(() => {
    if (indicatorView === 'none') {
      setCalculatedIndicators({ rsi: [], macd: null, ema: [], sr: null });
      return;
    }

    const chartCandles = selectedType === 'crypto' ? candles : stockCandles;
    if (chartCandles.length < 30) {
      setCalculatedIndicators({ rsi: [], macd: null, ema: [], sr: null });
      return;
    }

    const closes = chartCandles.map(c => c.c);

    const indicators = {};
    try {
      if (indicatorView === 'rsi' || indicatorView === 'all') {
        indicators.rsi = calculateRSI(closes);
      }
      if (indicatorView === 'macd' || indicatorView === 'all') {
        indicators.macd = calculateMACD(closes);
      }
      if (indicatorView === 'all') {
        indicators.ema = [
          { period: 12, data: calculateEMA(closes, 12) },
          { period: 26, data: calculateEMA(closes, 26) }
        ];
      }
      if (showSR) {
        indicators.sr = findSupportResistance(chartCandles);
      }
      setCalculatedIndicators(indicators);
    } catch (e) { console.error('Indicator calc error:', e.message); }
  }, [indicatorView, showSR, candles, stockCandles, selectedType]);

  const sortFn = {
    rank: (a, b) => allCryptos.indexOf(a) - allCryptos.indexOf(b),
    price: (a, b) => (prices[b] || 0) - (prices[a] || 0),
    change: (a, b) => (allCandles[b] || 0) - (allCandles[a] || 0),
    volume: (a, b) => (volumes[b] || 0) - (volumes[a] || 0),
    cap: (a, b) => (marketCaps[b] || 0) - (marketCaps[a] || 0),
  };
  const sorted = allCryptos.filter(s => prices[s] && (!watchlistOnly || watchlist.includes(s.replace('USDT', '')))).sort(sortFn[sortBy]);
  const currentPrice = selectedType === 'crypto' ? prices[selected] : stocks[selected]?.price;
  
  const chartFailed = selectedType === 'crypto' ? candlesFailed : selectedType === 'stock' && stockCandlesFailed;
  const chartUnavailable = chartFailed && <Text color={theme.bear}>✗ No chart data for {selected.replace('USDT', '')} at this timeframe</Text>;

  // Derived chart data with live updates
  let chartData = selectedType === 'crypto' ? candles : selectedType === 'stock' ? stockCandles : portfolioHistory.map(p => ({ o: p.v, h: p.v, l: p.v, c: p.v }));
  if (selectedType === 'crypto' && chartData.length > 0 && currentPrice) {
    const last = { ...chartData[chartData.length - 1] };
    last.c = currentPrice;
    last.h = Math.max(last.h, currentPrice);
    last.l = Math.min(last.l, currentPrice);
    chartData = [...chartData.slice(0, -1), last];
  }

  const windowOpen = chartData.length > 1 ? chartData[0].o : 0;
  const priceChange = windowOpen > 0 ? ((chartData[chartData.length - 1].c - windowOpen) / windowOpen * 100) : 0;
  const displaySymbol = selectedType === 'crypto' ? selected.replace('USDT', '') + '/USDT' : selectedType === 'stock' ? selected : 'Portfolio';
  const portfolioTotal = portfolio.holdings.reduce((a, h) => a + h.amount * (priceOf(h) ?? 0), 0);
  const unpriced = portfolio.holdings.filter(h => priceOf(h) === null).length;
  const totalNote = unpriced ? ` (excludes ${unpriced} unpriced)` : '';

  // Help screen
  if (showHelp) {
    return (
      <Box flexDirection="column" alignItems="center" justifyContent="center" width="100%" height={process.stdout.rows || 40}>
        <HelpScreen theme={theme} />
      </Box>
    );
  }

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
              <Text color={theme.primary} bold>Total: {fmtPrice(portfolioTotal)}{totalNote}</Text>
              <Text color={priceChange >= 0 ? theme.bull : theme.bear}>{priceChange >= 0 ? '▲' : '▼'} {Math.abs(priceChange).toFixed(2)}%</Text>
            </Box>
            <Box marginTop={1}>
              <Box flexDirection="column" marginRight={2}>
                <Text color={theme.secondary} bold>{'Symbol'.padEnd(8)}{'Amount'.padStart(12)}{'Value'.padStart(14)}{'P&L'.padStart(12)}</Text>
                {portfolio.holdings.slice(0, listHeight - 3).map(h => {
                  const price = priceOf(h);
                  const value = h.amount * price;
                  const cost = h.amount * h.buyPrice;
                  const pnl = value - cost;
                  const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
                  return (
                    <Text key={h.symbol}>
                      <Text color={theme.primary}>{h.symbol.padEnd(8)}</Text>
                      <Text color="white">{h.amount.toFixed(h.isStock ? 0 : 4).padStart(12)}</Text>
                      <Text color="white">{(price === null ? '---' : fmtPrice(value)).padStart(14)}</Text>
                      {price === null
                        ? <Text color={theme.secondary}>{'---'.padStart(12)}</Text>
                        : <Text color={pnl >= 0 ? theme.bull : theme.bear}>{((pnl >= 0 ? '+' : '-') + fmtPrice(Math.abs(pnl))).padStart(12)} ({pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%)</Text>}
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
          {historyFailed
            ? <Text color={theme.bear}>✗ No historical data for these holdings</Text>
            : calcPortfolioHistory.length > 1
            ? <LineChart data={calcPortfolioHistory.map(p => p.v)} height={chartHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />
            : <Text color={theme.secondary}><Spinner type="dots" /> Loading historical data...</Text>
          }
        </Box>
        <Box borderStyle="single" borderColor={theme.secondary} width="100%">
          <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} realtime={realtime} feed={feed} stocksStale={stocksStale} />
        </Box>
      </Box>
    );
  }

  // Fundamentals View
  if (selectedType === 'fundamentals') {
    const termRows = process.stdout.rows || 40;
    return (
      <Box flexDirection="column" width="100%" height={termRows}>
        <FundamentalsView stats={btcStats} error={btcStatsError} chartData={btcHashrateChart} theme={theme} height={termRows - 4} />
        <Box borderStyle="single" borderColor={theme.secondary} width="100%">
          <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} realtime={realtime} feed={feed} stocksStale={stocksStale} />
        </Box>
      </Box>
    );
  }

  // Gainers/Losers Screen
  if (selectedType === 'gainers') {
    const termRows = process.stdout.rows || 40;
    const listHeight = termRows - 6;
    // Stock quotes only carry the day's change
    const timeframe = gainersType === 'stock' ? '24h' : gainersTimeframe;
    const changeKey = timeframe === '1h' ? 'change1h' : timeframe === '24h' ? 'change24h' : 'change7d';
    // Best performers first, then the worst, filling the available rows
    const rows = Math.max(2, listHeight - 3);
    const top = Math.ceil(rows / 2);
    const movers = gainersData.length <= rows ? gainersData : [...gainersData.slice(0, top), ...gainersData.slice(-(rows - top))];

    return (
      <Box flexDirection="column" width="100%" height={termRows}>
        <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1} flexGrow={1}>
          <Box justifyContent="space-between">
            <Text color={theme.accent} bold>━━ GAINERS/LOSERS ({gainersType.toUpperCase()}) ━━</Text>
            <Text color={theme.secondary}>C:Type │ D:{timeframe.toUpperCase()}</Text>
          </Box>
          <Box flexDirection="column" marginTop={1}>
            <Text color={theme.secondary}>{'Symbol'.padEnd(8)}{'Price'.padStart(12)}{timeframe.toUpperCase().padStart(8)}{'Volume'.padStart(12)}</Text>
            {movers.map((item, i) => {
              const change = item[changeKey] || 0;
              const color = change >= 0 ? theme.bull : theme.bear;
              const arrow = change >= 0 ? '▲' : '▼';
              const volStr = item.volume ? (item.volume >= 1e9 ? (item.volume/1e9).toFixed(1)+'B' : item.volume >= 1e6 ? (item.volume/1e6).toFixed(0)+'M' : (item.volume/1e3).toFixed(0)+'K') : '---';
              return (
                <Text key={i}>
                  <Text color={i < 3 ? theme.accent : theme.primary}>{item.symbol.padEnd(8)}</Text>
                  <Text color="white">{fmtPrice(item.price).padStart(12)}</Text>
                  <Text color={color}>{(arrow + Math.abs(change).toFixed(2) + '%').padStart(8)}</Text>
                  <Text color={theme.secondary}>{volStr.padStart(12)}</Text>
                </Text>
              );
            })}
            {gainersData.length === 0 && <Text color={theme.secondary}><Spinner type="dots" /> Loading...</Text>}
          </Box>
        </Box>
        <Box borderStyle="single" borderColor={theme.secondary} width="100%">
          <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} realtime={realtime} feed={feed} stocksStale={stocksStale} />
        </Box>
      </Box>
    );
  }

  // Listings Screen
  if (selectedType === 'listings') {
    const termRows = process.stdout.rows || 40;
    const listHeight = termRows - 6;

    return (
      <Box flexDirection="column" width="100%" height={termRows}>
        <Box flexDirection="column" borderStyle="round" borderColor={theme.primary} paddingX={1} flexGrow={1}>
          <Text color={theme.primary} bold>━━ TOP VOLUME PAIRS (Binance) ━━</Text>
          <Box flexDirection="column" marginTop={1}>
            <Text color={theme.secondary}>{'Symbol'.padEnd(10)}{'Price'.padStart(14)}{'24H Change'.padStart(12)}{'Volume'.padStart(14)}</Text>
            {listingsData.slice(0, listHeight - 3).map((item, i) => {
              const change = item.change ?? 0;
              const color = change >= 0 ? theme.bull : theme.bear;
              const arrow = change >= 0 ? '▲' : '▼';
              const volume = item.volume ?? 0;
              const volStr = volume >= 1e9 ? (volume/1e9).toFixed(1)+'B' : volume >= 1e6 ? (volume/1e6).toFixed(1)+'M' : (volume/1e3).toFixed(0)+'K';
              return (
                <Text key={i}>
                  <Text color={i < 3 ? theme.accent : theme.primary}>{(item.symbol || '???').padEnd(10)}</Text>
                  <Text color="white">{fmtPrice(item.price ?? 0).padStart(14)}</Text>
                  <Text color={color}>{(arrow + Math.abs(change).toFixed(2) + '%').padStart(12)}</Text>
                  <Text color={theme.secondary}>${volStr.padStart(12)}</Text>
                </Text>
              );
            })}
            {listingsData.length === 0 && <Text color={theme.secondary}><Spinner type="dots" /> Loading...</Text>}
          </Box>
        </Box>
        <Box borderStyle="single" borderColor={theme.secondary} width="100%">
          <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} realtime={realtime} feed={feed} stocksStale={stocksStale} />
        </Box>
      </Box>
    );
  }

  // Whale Alerts Screen
  if (selectedType === 'whale') {
    const termRows = process.stdout.rows || 40;
    const listHeight = termRows - 6;

    return (
      <Box flexDirection="column" width="100%" height={termRows}>
        <Box flexDirection="column" borderStyle="round" borderColor={theme.bull} paddingX={1} flexGrow={1}>
          <Text color={theme.bull} bold>━━ 🐋 WHALE ALERTS ━━ (Large Transactions)</Text>
          <Box flexDirection="column" marginTop={1}>
            {whaleData.length > 0 ? (
              whaleData.slice(0, listHeight - 3).map((item, i) => {
                const pubTime = item.timestamp?.getTime?.() || Date.now();
                const timeAgo = Math.floor((Date.now() - pubTime) / 60000);
                const timeStr = isNaN(timeAgo) || timeAgo < 0 ? 'now' : timeAgo < 60 ? `${timeAgo}m` : timeAgo < 1440 ? `${Math.floor(timeAgo/60)}h` : `${Math.floor(timeAgo/1440)}d`;
                const amount = item.amount ?? 0;
                const amountUsd = item.amountUsd ?? 0;
                const toStr = (item.to || 'Unknown').substring(0, 20);
                return (
                  <Text key={i}>
                    <Text color={theme.bull}>🐋 </Text>
                    <Text color={theme.primary}>{amount.toFixed(2).padStart(12)} {item.symbol || '???'}</Text>
                    <Text color={theme.secondary}> → </Text>
                    <Text color="white">{toStr.padEnd(20)}</Text>
                    <Text color={theme.accent}>${(amountUsd >= 1e6 ? (amountUsd/1e6).toFixed(1) + 'M' : (amountUsd/1e3).toFixed(0) + 'K').padStart(8)}</Text>
                    <Text color={theme.secondary} dimColor> {timeStr} ago</Text>
                  </Text>
                );
              })
            ) : (
              <Text color={theme.secondary}>
                <Spinner type="dots" /> Loading whale alerts... (API rate limited)
              </Text>
            )}
          </Box>
        </Box>
        <Box borderStyle="single" borderColor={theme.secondary} width="100%">
          <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} realtime={realtime} feed={feed} stocksStale={stocksStale} />
        </Box>
      </Box>
    );
  }

  // News Screen
  if (selectedType === 'news') {
    const termRows = process.stdout.rows || 40;
    const listHeight = termRows - 6;

    return (
      <Box flexDirection="column" width="100%" height={termRows}>
        <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1} flexGrow={1}>
          <Box justifyContent="space-between">
            <Text color={theme.accent} bold>━━ 📰 NEWS ━━ ({newsType.toUpperCase()})</Text>
            <Text color={theme.secondary}>C:Type │ ↑↓:Nav │ Enter:Open</Text>
          </Box>
          <Box flexDirection="column" marginTop={1}>
            <Text color={theme.secondary}>{' '.repeat(2)}{'Source'.padEnd(20)}{'Time'.padStart(8)}{' '}</Text>
            {newsData.slice(selectedNewsIndex, selectedNewsIndex + listHeight - 3).map((item, i) => {
              const isSelected = i === 0;
              const pubTime = item.published_at?.getTime?.() || Date.now();
              const timeAgo = Math.floor((Date.now() - pubTime) / 3600000);
              const timeStr = isNaN(timeAgo) || timeAgo < 0 ? 'now' : timeAgo < 24 ? `${timeAgo}h` : `${Math.floor(timeAgo/24)}d`;
              const title = (item.title || 'No title').substring(0, process.stdout.columns - 50);
              return (
                <Box key={i} flexDirection="column" marginBottom={isSelected ? 0 : 1}>
                  <Box>
                    {isSelected && <Text color={theme.accent} bold>▶ </Text>}
                    <Text color={isSelected ? theme.accent : theme.primary} bold={isSelected}>{title}</Text>
                  </Box>
                  <Text>
                    <Text color={theme.secondary} dimColor>{' '.repeat(2)}{(item.source || 'Unknown').padEnd(20)}</Text>
                    <Text color={theme.secondary}>{timeStr.padStart(8)} ago</Text>
                  </Text>
                </Box>
              );
            })}
            {newsData.length === 0 && <Text color={theme.secondary}><Spinner type="dots" /> Loading news...</Text>}
          </Box>
        </Box>
        <Box borderStyle="single" borderColor={theme.secondary} width="100%">
          <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} realtime={realtime} feed={feed} stocksStale={stocksStale} />
        </Box>
      </Box>
    );
  }

  // Correlation Matrix Screen
  if (selectedType === 'correlation') {
    const termRows = process.stdout.rows || 40;
    const matrix = correlationMatrix;
    const symbols = correlationSymbols;

    return (
      <Box flexDirection="column" width="100%" height={termRows}>
        <Box flexDirection="column" borderStyle="round" borderColor={theme.primary} paddingX={1} flexGrow={1}>
          <Text color={theme.primary} bold>━━ CORRELATION MATRIX ━━ (30-day returns)</Text>
          <Box flexDirection="column" marginTop={1} alignItems="center">
            <Box>
              <Text color={theme.secondary}>{' '.repeat(8)}</Text>
              {symbols.map(s => <Text key={s} color={theme.primary} bold>{s.padEnd(6)}</Text>)}
            </Box>
            {symbols.map((rowSym, i) => (
              <Box key={rowSym}>
                <Text color={theme.primary} bold>{rowSym.padEnd(6)}</Text>
                <Text color={theme.secondary}> │ </Text>
                {symbols.map((colSym, j) => {
                  const val = matrix[i]?.[j];
                  let color = theme.secondary;
                  if (val === null) color = theme.secondary;
                  else if (val >= 0.7) color = theme.bull;
                  else if (val >= 0.3) color = theme.primary;
                  else if (val <= -0.3) color = theme.bear;
                  else if (val <= -0.7) color = theme.bear;
                  return (
                    <Text key={colSym} color={color}>
                      {val == null || isNaN(val) ? '----' : val.toFixed(2).padStart(6)}
                    </Text>
                  );
                })}
              </Box>
            ))}
            {matrix.length === 0 && <Text color={theme.secondary}><Spinner type="dots" /> Loading correlation data...</Text>}
          </Box>
          <Box marginTop={1}>
            <Text color={theme.secondary} dimColor>Values: -1 (opposite) to +1 (together). Green = strong positive correlation</Text>
          </Box>
        </Box>
        <Box borderStyle="single" borderColor={theme.secondary} width="100%">
          <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} realtime={realtime} feed={feed} stocksStale={stocksStale} />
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
          {chartUnavailable || (chartType === 'candle'
            ? <CandlestickChart candles={chartData} height={fullHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />
            : <LineChart data={chartData.map(c => c.c)} height={fullHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />)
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
            const price = priceOf(h);
            const change = h.isStock ? (stocks[h.symbol]?.changePercent || 0) : (allCandles[h.symbol + 'USDT'] || 0);
            const value = h.amount * price;
            const color = change >= 0 ? theme.bull : theme.bear;
            return (
              <Text key={h.symbol}>
                <Text color={theme.primary} bold>{h.symbol.padEnd(6)}</Text>
                <Text color="white">{(price === null ? '---' : fmtPrice(price)).padStart(14)}</Text>
                <Text color={color}>{((change >= 0 ? ' ▲' : ' ▼') + Math.abs(change).toFixed(2) + '%').padStart(9)}</Text>
                {!hideAmounts && portfolio.holdings.length > 0 && <Text color={theme.secondary}>{(price === null ? '---' : fmtPrice(value)).padStart(14)}</Text>}
              </Text>
            );
          })}
          {!hideAmounts && portfolio.holdings.length > 0 && <Text color={theme.accent} bold>Total: {fmtPrice(portfolioTotal)}{totalNote}</Text>}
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

  // Stocks panel: flow the groups into two balanced columns instead of
  // capping DAT at half-height and letting MAG7+AI overflow
  const filterWatch = arr => watchlistOnly ? arr.filter(s => watchlist.includes(s)) : arr;
  const stockGroups = [
    { label: '━ DAT ━', syms: filterWatch(DAT_STOCKS) },
    { label: '━ MAG7 ━', syms: filterWatch(MAG7_STOCKS) },
    { label: '━ AI ━', syms: filterWatch(AI_STOCKS) },
    { label: '━ CUSTOM ━', syms: filterWatch(customAssets.stocks.map(s => s.toUpperCase())) },
  ].filter(g => g.syms.length > 0);
  const stockFlow = stockGroups.flatMap(g => [{ header: g.label }, ...g.syms.map(sym => ({ sym }))]);
  const stockRowsPerCol = Math.max(1, Math.min(listHeight - 3, Math.ceil(stockFlow.length / 2)));
  const stockCol1 = stockFlow.slice(0, stockRowsPerCol);
  const stockCol2 = stockFlow.slice(stockRowsPerCol, stockRowsPerCol * 2);
  // Don't strand a group header at the bottom of the first column
  if (stockCol1.length > 1 && stockCol1[stockCol1.length - 1].header && stockCol2.length) {
    stockCol2.unshift(stockCol1.pop());
    if (stockCol2.length > stockRowsPerCol) stockCol2.pop();
  }
  const renderStockRow = (r, i) => r.header
    ? <Text key={`${r.header}${i}`} dimColor>{' ' + r.header}</Text>
    : <StockRow key={r.sym} symbol={r.sym} data={stocks[r.sym]} theme={theme} selected={selectedType === 'stock' && selected === r.sym} loading={loading} fmt={fmtPrice} />;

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
              {(watchlistOnly ? allStocks.filter(s => watchlist.includes(s)) : allStocks).slice(0, listHeight - 3).map(sym => <StockRow key={sym} symbol={sym} data={stocks[sym]} theme={theme} selected={selectedType === 'stock' && selected === sym} loading={loading} fmt={fmtPrice} />)}
            </Box>
          ) : (
            <Box>
              <Box flexDirection="column" marginRight={1}>
                {stockCol1.map(renderStockRow)}
              </Box>
              <Box flexDirection="column">
                {stockCol2.map(renderStockRow)}
              </Box>
            </Box>
          )}
        </Box>
      </Box>

      {/* Edit Form */}
      {editMode && (
        <Box borderStyle="round" borderColor={theme.accent} paddingX={2} paddingY={1} position="absolute">
          <Text color={theme.accent} bold>
            {editMode === 'add_asset' ? `Add ${selectedType === 'crypto' ? 'crypto' : 'stock'} symbol: ` :
             editMode === 'amount' ? 'Enter amount of ' : editMode === 'price' ? 'Enter buy price in USD for ' : 'Alert when price crosses $'}
            {editMode !== 'add_asset' && selected.replace('USDT', '') + ': '}
          </Text>
          <Text color="white" bold> {editValue || (editMode === 'add_asset' ? '' : '0')}</Text>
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
            {indicatorView !== 'none' && (
              <Text color={theme.accent} dimColor> │ I:{indicatorView.toUpperCase()}</Text>
            )}
            {showSR && calculatedIndicators.sr && (
              <Text color={theme.secondary} dimColor> │ S/R</Text>
            )}
          </Box>
          <Box>
            {INTERVALS.map((int, i) => (
              <Text key={int.key} color={i === interval ? theme.accent : theme.secondary} bold={i === interval} inverse={i === interval}> {int.label} </Text>
            ))}
          </Box>
        </Box>

        {/* Support/Resistance Lines Display */}
        {showSR && calculatedIndicators.sr && (calculatedIndicators.sr.support.length > 0 || calculatedIndicators.sr.resistance.length > 0) && (
          <Box marginBottom={1}>
            <Text color={theme.bull}>S: {calculatedIndicators.sr.support.map(s => fmtPrice(s)).join(' │ ')}</Text>
            <Text color={theme.bear}>R: {calculatedIndicators.sr.resistance.map(r => fmtPrice(r)).join(' │ ')}</Text>
          </Box>
        )}

        {chartUnavailable || (chartType === 'candle'
          ? <CandlestickChart candles={chartData} height={chartHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />
          : <LineChart data={chartData.map(c => c.c)} height={chartHeight} logScale={logScale} theme={theme} fmt={fmtPrice} />)
        }

        {/* Technical Indicators Display */}
        {indicatorView !== 'none' && (
          <Box flexDirection="column" marginTop={1}>
            {indicatorView === 'rsi' && calculatedIndicators.rsi.length > 0 && (
              <Box>
                <Text color={theme.secondary}>RSI(14): </Text>
                <Text color={calculatedIndicators.rsi[calculatedIndicators.rsi.length - 1] >= 70 ? theme.bear : calculatedIndicators.rsi[calculatedIndicators.rsi.length - 1] <= 30 ? theme.bull : theme.primary}>
                  {calculatedIndicators.rsi[calculatedIndicators.rsi.length - 1].toFixed(1)}
                </Text>
                <Text color={theme.secondary} dimColor> (70+ overbought, 30- oversold)</Text>
              </Box>
            )}
            {indicatorView === 'macd' && calculatedIndicators.macd && calculatedIndicators.macd.histogram.length > 0 && (
              <Box>
                <Text color={theme.secondary}>MACD: </Text>
                <Text color={calculatedIndicators.macd.histogram[calculatedIndicators.macd.histogram.length - 1] >= 0 ? theme.bull : theme.bear}>
                  {calculatedIndicators.macd.histogram[calculatedIndicators.macd.histogram.length - 1].toFixed(2)}
                </Text>
                <Text color={theme.secondary} dimColor> (histogram)</Text>
              </Box>
            )}
            {indicatorView === 'all' && (
              <Box>
                {calculatedIndicators.rsi.length > 0 && (
                  <Box>
                    <Text color={theme.secondary}>RSI: </Text>
                    <Text color={calculatedIndicators.rsi[calculatedIndicators.rsi.length - 1] >= 70 ? theme.bear : calculatedIndicators.rsi[calculatedIndicators.rsi.length - 1] <= 30 ? theme.bull : theme.primary}>
                      {calculatedIndicators.rsi[calculatedIndicators.rsi.length - 1].toFixed(1)}
                    </Text>
                  </Box>
                )}
                {calculatedIndicators.macd && calculatedIndicators.macd.histogram.length > 0 && (
                  <Box>
                    <Text color={theme.secondary}>MACD: </Text>
                    <Text color={calculatedIndicators.macd.histogram[calculatedIndicators.macd.histogram.length - 1] >= 0 ? theme.bull : theme.bear}>
                      {calculatedIndicators.macd.histogram[calculatedIndicators.macd.histogram.length - 1].toFixed(2)}
                    </Text>
                  </Box>
                )}
              </Box>
            )}
          </Box>
        )}
      </Box>

      {/* Status Bar */}
      <Box borderStyle="single" borderColor={theme.secondary} width="100%">
        <StatusBar theme={theme} loading={loading} fearGreed={fearGreed} btcDominance={btcDominance} alertMsg={alertMsg} searchQuery={searchQuery} currency={currency} watchlistOnly={watchlistOnly} realtime={realtime} feed={feed} stocksStale={stocksStale} />
      </Box>
    </Box>
  );
}

const args = process.argv.slice(2);
const isLive = args.includes('live');
render(<ErrorBoundary><App realtime={isLive} /></ErrorBoundary>);
