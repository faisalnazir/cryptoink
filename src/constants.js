// Shared asset lists, config paths, and JSON persistence used by the app and dataloader.
import { readFileSync, writeFileSync, mkdirSync, renameSync, copyFileSync, realpathSync, statSync, rmSync } from 'fs';
import { homedir } from 'os';
import { basename, dirname, join } from 'path';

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

// ---------------------------------------------------------------------------
// Persistence. Saved data must survive crashes, hand edits and disk errors.
// ---------------------------------------------------------------------------

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isString = v => typeof v === 'string' && v.length > 0;
// Accepts hand-edited numeric strings such as "0.5"
const toNumber = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) ? Number(v) : null;

// Keeps the valid entries of a list; `lost` records that something was dropped
const cleanList = (list, fn) => {
  const value = list.map(fn).filter(x => x !== null);
  return { value, lost: value.length !== list.length };
};

// Per-file shape checks. Each returns null when nothing is usable.
const NORMALIZERS = {
  [PORTFOLIO_FILE]: data => {
    if (!isObject(data) || !Array.isArray(data.holdings)) return null;
    const { value, lost } = cleanList(data.holdings, h => {
      const amount = toNumber(h?.amount);
      if (!isString(h?.symbol) || amount === null) return null;
      return { ...h, amount, buyPrice: toNumber(h.buyPrice) ?? 0 };
    });
    return { value: { ...data, holdings: value }, lost };
  },
  [PORTFOLIO_HISTORY_FILE]: data => Array.isArray(data)
    ? cleanList(data, p => toNumber(p?.t) !== null && toNumber(p?.v) !== null ? p : null) : null,
  [ALERTS_FILE]: data => Array.isArray(data)
    ? cleanList(data, a => isString(a?.symbol) && toNumber(a?.target) !== null
      ? { ...a, target: toNumber(a.target), startPrice: toNumber(a.startPrice) ?? 0 } : null) : null,
  [WATCHLIST_FILE]: data => Array.isArray(data) ? cleanList(data, x => isString(x) ? x : null) : null,
  [CUSTOM_ASSETS_FILE]: data => {
    if (!isObject(data)) return null;
    const cryptos = cleanList(Array.isArray(data.cryptos) ? data.cryptos : [], x => isString(x) ? x : null);
    const stocks = cleanList(Array.isArray(data.stocks) ? data.stocks : [], x => isString(x) ? x : null);
    const wrongType = [data.cryptos, data.stocks].some(v => v !== undefined && !Array.isArray(v));
    return { value: { cryptos: cryptos.value, stocks: stocks.value }, lost: wrongType || cryptos.lost || stocks.lost };
  },
  [UI_STATE_FILE]: data => {
    if (!isObject(data)) return null;
    const valid = {
      selected: isString,
      selectedType: v => ['crypto', 'stock', 'portfolio', 'fundamentals', 'gainers', 'listings', 'whale', 'news', 'correlation'].includes(v),
      interval: v => Number.isInteger(v) && v >= 0 && v <= 4,
      themeIdx: v => Number.isInteger(v) && v >= 0 && v <= 3,
      currency: v => ['USD', 'GBP', 'BTC'].includes(v),
    };
    return { value: Object.fromEntries(Object.entries(data).filter(([k, v]) => valid[k]?.(v))), lost: false };
  },
};

// Problems found while loading or saving, for the UI to show
export const storageWarnings = [];
// Files we could neither read nor back up; writing them would destroy data
const readOnly = new Set();

const preserve = file => {
  const copy = `${file}.corrupt-${Date.now()}`;
  try {
    copyFileSync(file, copy);
    storageWarnings.push(`${basename(file)} was damaged; original kept as ${basename(copy)}`);
  } catch {
    readOnly.add(file);
    storageWarnings.push(`${basename(file)} is damaged and could not be backed up; it will not be changed`);
  }
};

export const loadJson = (file, def = {}) => {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') {
      readOnly.add(file);
      storageWarnings.push(`${basename(file)} could not be read (${e.code}); it will not be changed`);
    }
    return def;
  }
  try {
    const data = JSON.parse(text);
    const result = NORMALIZERS[file] ? NORMALIZERS[file](data) : { value: data, lost: false };
    if (result) {
      if (result.lost) preserve(file);
      return result.value;
    }
  } catch {}
  preserve(file);
  return def;
};

// Writes to a temporary file and renames it into place, so that a crash or a full
// disk leaves the previous version intact. Returns false if nothing was saved.
export const saveJson = (file, data) => {
  if (readOnly.has(file)) return false;
  let tmp;
  try {
    mkdirSync(dirname(file), { recursive: true });
    let target = file, mode;
    try {
      target = realpathSync(file); // write through a symlinked settings file
      mode = statSync(target).mode & 0o777;
    } catch {}
    tmp = `${target}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), mode === undefined ? undefined : { mode });
    renameSync(tmp, target);
    return true;
  } catch (e) {
    if (tmp) try { rmSync(tmp, { force: true }); } catch {}
    storageWarnings.push(`could not save ${basename(file)} (${e.code || e.message})`);
    return false;
  }
};
