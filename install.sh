#!/bin/bash
set -e

echo "🚀 Installing CryptoInk..."

# Check for Bun
if ! command -v bun &> /dev/null; then
    echo "📦 Bun not found. Installing Bun..."
    curl -fsSL https://bun.sh/install | bash
    export BUN_INSTALL="$HOME/.bun"
    export PATH="$BUN_INSTALL/bin:$PATH"
fi

# Check for Git
if ! command -v git &> /dev/null; then
    echo "❌ Git is required but not installed."
    echo "   Install Git: https://git-scm.com/downloads"
    exit 1
fi

# Install directory
INSTALL_DIR="$HOME/.cryptoink"
BIN_DIR="$HOME/.local/bin"

# Clone or update repo
if [ -d "$INSTALL_DIR/repo" ]; then
    echo "📥 Updating CryptoInk..."
    cd "$INSTALL_DIR/repo"
    git pull
else
    echo "📥 Downloading CryptoInk..."
    mkdir -p "$INSTALL_DIR"
    git clone https://github.com/faisalnazir/cryptoink.git "$INSTALL_DIR/repo"
    cd "$INSTALL_DIR/repo"
fi

# Install dependencies
echo "📦 Installing dependencies..."
bun install

# Compile binary
echo "🔨 Compiling..."
bun build src/cli.jsx --compile --outfile cryptoink

# Install binary
mkdir -p "$BIN_DIR"
cp cryptoink "$BIN_DIR/cryptoink"
chmod +x "$BIN_DIR/cryptoink"

# Add to PATH if needed
if [[ ":$PATH:" != *":$BIN_DIR:"* ]]; then
    echo ""
    echo "⚠️  Add this to your shell profile (~/.bashrc, ~/.zshrc, etc.):"
    echo "   export PATH=\"\$HOME/.local/bin:\$PATH\""
fi

echo ""
echo "✅ CryptoInk installed successfully!"
echo "   Run: cryptoink"
echo ""
