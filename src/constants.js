// Shared asset lists, config paths, and JSON persistence used by the app and dataloader.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

export const TOP_25 = [
  'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'SOLUSDT', 'ADAUSDT', 'DOGEUSDT', 'TRXUSDT', 'AVAXUSDT', 'LINKUSDT',
  'DOTUSDT', 'MATICUSDT', 'SHIBUSDT', 'LTCUSDT', 'BCHUSDT', 'ATOMUSDT', 'UNIUSDT', 'XLMUSDT', 'ETCUSDT', 'NEARUSDT',
  'ICPUSDT', 'APTUSDT', 'FILUSDT', 'ARBUSDT', 'OPUSDT'
];

export const DAT_STOCKS = ['MSTR', 'COIN', 'MARA', 'RIOT', 'CLSK', 'HUT', 'BITF', 'HIVE', 'CIFR', 'BTBT', 'SMLR', 'BTDR', 'XXI'];
export const MAG7_STOCKS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'IBM'];
export const AI_STOCKS = ['PLTR', 'AI', 'SNOW', 'PATH', 'DDOG', 'MDB', 'NET', 'CRWD'];
export const ALL_STOCKS = [...DAT_STOCKS, ...MAG7_STOCKS, ...AI_STOCKS];

export const CONFIG_DIR = join(process.env.XDG_CONFIG_HOME || homedir(), process.env.XDG_CONFIG_HOME ? 'cryptoink' : '.cryptoink');
export const PORTFOLIO_FILE = join(CONFIG_DIR, 'portfolio.json');
export const PORTFOLIO_HISTORY_FILE = join(CONFIG_DIR, 'portfolio_history.json');
export const WATCHLIST_FILE = join(CONFIG_DIR, 'watchlist.json');
export const ALERTS_FILE = join(CONFIG_DIR, 'alerts.json');
export const CUSTOM_ASSETS_FILE = join(CONFIG_DIR, 'custom_assets.json');
export const UI_STATE_FILE = join(CONFIG_DIR, 'ui_state.json');
export const DB_PATH = join(CONFIG_DIR, 'cryptoink.db');

export const loadJson = (file, def = {}) => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : def; } catch { return def; } };
export const saveJson = (file, data) => { mkdirSync(CONFIG_DIR, { recursive: true }); writeFileSync(file, JSON.stringify(data, null, 2)); };
