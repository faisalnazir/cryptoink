# 🚀 CryptoInk

A beautiful terminal-based cryptocurrency and stock tracker built with React Ink.

![CryptoInk Screenshot](https://via.placeholder.com/800x500?text=CryptoInk+Terminal+UI)

## Features

- 📊 **Live Crypto Prices** - Top 50 cryptocurrencies from Binance
- 📈 **DAT Stocks** - Digital Asset Treasury companies (MSTR, COIN, MARA, etc.)
- 🕯️ **Candlestick Charts** - High-resolution price charts
- 📉 **Line Charts** - Braille-based smooth line charts
- ⏱️ **Multiple Timeframes** - 1H, 4H, 1D, 1W, 1M
- 🎨 **Themes** - Cyber, Matrix, Sunset, Ocean
- 📐 **Log Scale** - Toggle logarithmic price scaling
- 🔴 **Market Status** - Live/Pre/Post market indicators for stocks

## Installation

### Quick Install (macOS/Linux)

```bash
curl -fsSL https://raw.githubusercontent.com/YOUR_USERNAME/cryptoink/main/install.sh | bash
```

### Manual Install

Requires [Bun](https://bun.sh) runtime.

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/cryptoink.git
cd cryptoink

# Install dependencies
bun install

# Run
bun start
```

## Usage

```bash
cryptoink
# or
bun start
```

### Keyboard Controls

| Key | Action |
|-----|--------|
| `↑` `↓` | Navigate crypto/stock list |
| `←` `→` | Change timeframe |
| `Tab` | Switch between Crypto and Stocks |
| `C` | Toggle Candlestick/Line chart |
| `L` | Toggle Log scale |
| `T` | Change theme |
| `Q` | Quit |

## Configuration

Create a `.env` file for optional API keys:

```env
# Optional: Finnhub API key for additional stock data
FINHUB_API_KEY=your_api_key_here
```

## Data Sources

- **Crypto**: Binance API (no key required)
- **Stocks**: Yahoo Finance via yahoo-finance2

## Tech Stack

- [Bun](https://bun.sh) - JavaScript runtime
- [React Ink](https://github.com/vadimdemedes/ink) - React for CLI
- [yahoo-finance2](https://github.com/gadicc/node-yahoo-finance2) - Stock data

## License

MIT
