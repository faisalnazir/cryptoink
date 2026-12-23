#!/usr/bin/env bash
# Updates an installation made by install.sh: pulls, then runs the current installer.
set -euo pipefail

fail() {
    echo "❌ $*" >&2
    exit 1
}

main() {
    echo "🔄 Updating CryptoInk..."

    local repo="${HOME:?HOME is not set}/.cryptoink/repo"
    [ -d "$repo/.git" ] || fail "CryptoInk not found. Run install.sh first."

    # Earlier versions of these scripts could rewrite these, which blocks the pull
    git -C "$repo" checkout -q -- bun.lock package.json
    git -C "$repo" pull --ff-only || fail "Could not update $repo. Check your connection, or move that folder aside and run install.sh again."

    exec bash "$repo/install.sh"
}

main "$@"
