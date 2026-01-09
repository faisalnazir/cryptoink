#!/usr/bin/env bun
import { Database } from "bun:sqlite";
import { join } from "path";
import { homedir } from "os";
import { existsSync, readFileSync } from "fs";
import YahooFinance from 'yahoo-finance2';

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

// --- Configuration ---
const CONFIG_DIR = join(process.env.XDG_CONFIG_HOME || homedir(), process.env.XDG_CONFIG_HOME ? 'cryptoink' : '.cryptoink');
const DB_PATH = join(CONFIG_DIR, 'cryptoink.db');
const CUSTOM_ASSETS_FILE = join(CONFIG_DIR, 'custom_assets.json');
const PORTFOLIO_FILE = join(CONFIG_DIR, 'portfolio.json');

// --- Constants (Synced with cli.jsx) ---
const TOP_25 = [
  'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'SOLUSDT', 'ADAUSDT', 'DOGEUSDT', 'TRXUSDT', 'AVAXUSDT', 'LINKUSDT',
  'DOTUSDT', 'MATICUSDT', 'SHIBUSDT', 'LTCUSDT', 'BCHUSDT', 'ATOMUSDT', 'UNIUSDT', 'XLMUSDT', 'ETCUSDT', 'NEARUSDT',
  'ICPUSDT', 'APTUSDT', 'FILUSDT', 'ARBUSDT', 'OPUSDT'
];
const DAT_STOCKS = ['MSTR', 'COIN', 'MARA', 'RIOT', 'CLSK', 'HUT', 'BITF', 'HIVE', 'CIFR', 'BTBT', 'SMLR', 'BTDR', 'XXI'];
const MAG7_STOCKS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'IBM'];
const AI_STOCKS = ['PLTR', 'AI', 'SNOW', 'PATH', 'DDOG', 'MDB', 'NET', 'CRWD'];
const ALL_STOCKS_DEFAULT = [...DAT_STOCKS, ...MAG7_STOCKS, ...AI_STOCKS];

// --- Helpers ---
const loadJson = (file, def = {}) => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : def; } catch { return def; } };

// --- Main ---
async function main() {
  console.log(`📂 Database: ${DB_PATH}`);
  const db = new Database(DB_PATH);

  // 1. Initialize Tables
  console.log("🔨 Initializing tables...");
  db.run(`
    CREATE TABLE IF NOT EXISTS crypto_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      symbol TEXT,
      price REAL,
      volume REAL,
      timestamp INTEGER
    )
  `);
  db.run(`CREATE INDEX IF NOT EXISTS idx_crypto_ts ON crypto_prices(timestamp)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_crypto_sym ON crypto_prices(symbol)`);

  db.run(`
    CREATE TABLE IF NOT EXISTS stock_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      symbol TEXT,
      price REAL,
      change_percent REAL,
      timestamp INTEGER
    )
  `);
  db.run(`CREATE INDEX IF NOT EXISTS idx_stock_ts ON stock_prices(timestamp)`);

  db.run(`
    CREATE TABLE IF NOT EXISTS btc_fundamentals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hash_rate REAL,
      difficulty REAL,
      block_height INTEGER,
      timestamp INTEGER
    )
  `);
  
  // 2. Determine Symbols
  const customAssets = loadJson(CUSTOM_ASSETS_FILE, { cryptos: [], stocks: [] });
  const portfolio = loadJson(PORTFOLIO_FILE, { holdings: [] });

  const cryptoSymbols = new Set([...TOP_25]);
  customAssets.cryptos.forEach(c => cryptoSymbols.add(c.toUpperCase() + 'USDT'));
  portfolio.holdings.filter(h => !h.isStock).forEach(h => cryptoSymbols.add(h.symbol.endsWith('USDT') ? h.symbol : h.symbol + 'USDT'));
  
  const stockSymbols = new Set([...ALL_STOCKS_DEFAULT]);
  customAssets.stocks.forEach(s => stockSymbols.add(s.toUpperCase()));
  portfolio.holdings.filter(h => h.isStock).forEach(h => stockSymbols.add(h.symbol));

  const timestamp = Date.now();

  // 3. Fetch & Insert Crypto
  console.log(`🪙  Fetching ${cryptoSymbols.size} cryptos...`);
  try {
    const res = await fetch('https://api.binance.com/api/v3/ticker/24hr'); // 24hr gives volume too
    const data = await res.json();
    const insertCrypto = db.prepare(`INSERT INTO crypto_prices (symbol, price, volume, timestamp) VALUES ($symbol, $price, $volume, $timestamp)`);
    
    let count = 0;
    const fetchList = Array.from(cryptoSymbols);
    const updates = db.transaction(() => {
      data.forEach(t => {
        if (fetchList.includes(t.symbol)) {
          insertCrypto.run({
            $symbol: t.symbol,
            $price: parseFloat(t.lastPrice),
            $volume: parseFloat(t.quoteVolume),
            $timestamp: timestamp
          });
          count++;
        }
      });
    });
    updates();
    console.log(`   ✅ Saved ${count} crypto records.`);
  } catch (e) {
    console.error(`   ❌ Failed to fetch crypto: ${e.message}`);
  }

  // 4. Fetch & Insert Stocks
  console.log(`📈 Fetching ${stockSymbols.size} stocks...`);
  try {
    const symbols = Array.from(stockSymbols);
    // Yahoo finance batch quote
    const quotes = await yahooFinance.quote(symbols);
    const insertStock = db.prepare(`INSERT INTO stock_prices (symbol, price, change_percent, timestamp) VALUES ($symbol, $price, $change, $timestamp)`);
    
    let count = 0;
    const updates = db.transaction(() => {
      const arr = Array.isArray(quotes) ? quotes : [quotes];
      arr.forEach(q => {
        if (q.regularMarketPrice) {
          insertStock.run({
            $symbol: q.symbol,
            $price: q.regularMarketPrice,
            $change: q.regularMarketChangePercent || 0,
            $timestamp: timestamp
          });
          count++;
        }
      });
    });
    updates();
    console.log(`   ✅ Saved ${count} stock records.`);
  } catch (e) {
    console.error(`   ❌ Failed to fetch stocks: ${e.message}`);
  }

  // 5. Fetch & Insert Fundamentals
  console.log(`🔗 Fetching BTC Fundamentals...`);
  try {
    const res = await fetch('https://api.blockchain.info/stats');
    const stats = await res.json();
    
    db.run(`INSERT INTO btc_fundamentals (hash_rate, difficulty, block_height, timestamp) VALUES (?, ?, ?, ?)`, 
      [stats.hash_rate, stats.difficulty, stats.n_blocks_total, timestamp]
    );
    console.log(`   ✅ Saved fundamentals (Block: ${stats.n_blocks_total}).`);
  } catch (e) {
    console.error(`   ❌ Failed fundamentals: ${e.message}`);
  }
  
  db.close();
  console.log("Done.");
}

main();
