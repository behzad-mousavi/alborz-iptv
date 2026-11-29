#!/usr/bin/env bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

# If port 8080 is occupied, allow passing custom PORT or default to 8080
export PORT="${PORT:-8080}"

echo "Starting Alborz IPTV TV Download Server..."
exec node "$DIR/server-tv.js"
