#!/bin/bash
set -e

echo "🔄 Updating CryptoInk..."

INSTALL_DIR="$HOME/.cryptoink/repo"
BIN_DIR="$HOME/.local/bin"

if [ ! -d "$INSTALL_DIR" ]; then
    echo "❌ CryptoInk not found. Run install.sh first."
    exit 1
fi

cd "$INSTALL_DIR"
git pull

echo "📦 Updating dependencies..."
bun install

echo "🔨 Compiling..."
bun build src/cli.jsx --compile --outfile cryptoink

cp cryptoink "$BIN_DIR/cryptoink"
chmod +x "$BIN_DIR/cryptoink"

echo "✅ CryptoInk updated successfully!"
