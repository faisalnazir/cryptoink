#!/bin/bash
set -e

echo "🚀 Installing CryptoInk..."

# Check for bun
if ! command -v bun &> /dev/null; then
    echo "📦 Bun not found. Installing Bun..."
    curl -fsSL https://bun.sh/install | bash
    export BUN_INSTALL="$HOME/.bun"
    export PATH="$BUN_INSTALL/bin:$PATH"
fi

# Install directory
INSTALL_DIR="$HOME/.cryptoink"

# Clone or update
if [ -d "$INSTALL_DIR" ]; then
    echo "📥 Updating CryptoInk..."
    cd "$INSTALL_DIR"
    git pull
else
    echo "📥 Downloading CryptoInk..."
    git clone https://github.com/YOUR_USERNAME/cryptoink.git "$INSTALL_DIR"
    cd "$INSTALL_DIR"
fi

# Install dependencies
echo "📦 Installing dependencies..."
bun install

# Create symlink
echo "🔗 Creating symlink..."
sudo ln -sf "$INSTALL_DIR/src/cli.jsx" /usr/local/bin/cryptoink 2>/dev/null || {
    mkdir -p "$HOME/.local/bin"
    ln -sf "$INSTALL_DIR/src/cli.jsx" "$HOME/.local/bin/cryptoink"
    echo "Add ~/.local/bin to your PATH if not already"
}

# Create launcher script
cat > "$INSTALL_DIR/cryptoink" << 'EOF'
#!/bin/bash
cd "$(dirname "$(readlink -f "$0" 2>/dev/null || echo "$0")")"
bun src/cli.jsx "$@"
EOF
chmod +x "$INSTALL_DIR/cryptoink"

echo ""
echo "✅ CryptoInk installed successfully!"
echo ""
echo "Run with: cd $INSTALL_DIR && bun start"
echo "Or:       $INSTALL_DIR/cryptoink"
