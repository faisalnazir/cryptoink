#!/usr/bin/env bash
# Builds CryptoInk from source in ~/.cryptoink/repo and installs it to ~/.local/bin.
set -euo pipefail

REPO_URL="https://github.com/faisalnazir/cryptoink.git"

fail() {
    echo "❌ $*" >&2
    exit 1
}

need() {
    command -v "$1" >/dev/null 2>&1 || fail "'$1' is required but not installed. Install it and run this again."
}

# Everything runs from main so that a partially downloaded script does nothing
main() {
    echo "🚀 Installing CryptoInk..."

    [ -n "${HOME:-}" ] || fail "HOME is not set."
    local repo="$HOME/.cryptoink/repo"
    local bin_dir="$HOME/.local/bin"

    # Find an existing Bun even when the shell profile has not added it to PATH
    export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
    export PATH="$PATH:$BUN_INSTALL/bin"

    # Check prerequisites before changing anything
    need git
    if ! command -v bun >/dev/null 2>&1; then
        need curl
        need unzip # used by the Bun installer
        echo "📦 Bun not found. Installing Bun..."
        curl -fsSL https://bun.sh/install | bash || fail "Bun installation failed."
        need bun
    fi

    # An interrupted clone cannot be updated; set it aside and clone again
    if [ -e "$repo" ] && ! { [ -d "$repo/.git" ] && git -C "$repo" rev-parse --verify -q HEAD >/dev/null; }; then
        local aside
        aside="$repo.broken-$(date +%s)"
        echo "⚠️  Incomplete download found; moving it to $aside"
        mv "$repo" "$aside"
    fi

    if [ -d "$repo" ]; then
        echo "📥 Updating source..."
        # Earlier versions of this script could rewrite these, which blocks the pull
        git -C "$repo" checkout -q -- bun.lock package.json
        git -C "$repo" pull --ff-only || fail "Could not update $repo. Check your connection, or move that folder aside and run this again."
    else
        echo "📥 Downloading CryptoInk..."
        mkdir -p "$(dirname "$repo")"
        git clone "$REPO_URL" "$repo" || fail "Download failed. Check your connection and run this again."
    fi
    cd "$repo"

    echo "📦 Installing dependencies..."
    bun install --frozen-lockfile || fail "Dependency installation failed."

    echo "🔨 Compiling..."
    bun build src/cli.jsx --compile --outfile cryptoink || fail "Build failed. Any installed version is unchanged."

    # Copy beside the target, then rename: atomic, and works while CryptoInk is
    # running (copying over a running binary fails with "Text file busy")
    mkdir -p "$bin_dir"
    staged="$bin_dir/.cryptoink.new.$$"
    trap 'rm -f "$staged"' EXIT
    cp cryptoink "$staged"
    chmod 755 "$staged"
    mv -f "$staged" "$bin_dir/cryptoink"

    if [[ ":$PATH:" != *":$bin_dir:"* ]]; then
        echo ""
        echo "⚠️  Add this to your shell profile (~/.bashrc, ~/.zshrc, etc.):"
        echo "   export PATH=\"\$HOME/.local/bin:\$PATH\""
    fi

    echo ""
    echo "✅ CryptoInk installed successfully!"
    echo "   Run: cryptoink"
    echo ""
}

main "$@"
