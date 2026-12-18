#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/home/zavian/.gemini/antigravity/scratch/meme-pine-chart"
URL="http://127.0.0.1:5173/"
LOG_FILE="/tmp/memepine-dev.log"

# Load standard + common Node/NVM/fnm/Volta paths cleanly for desktop launcher env
export PATH="/usr/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.volta/bin:$HOME/.fnm:$PATH"

if [ -s "$HOME/.nvm/nvm.sh" ]; then
  export NVM_DIR="$HOME/.nvm"
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh" >/dev/null 2>&1 || true
fi

if [ -d "$HOME/.fnm/aliases/default/bin" ]; then
  export PATH="$HOME/.fnm/aliases/default/bin:$PATH"
fi

is_ready() {
  curl -sf --max-time 1 "$URL" >/dev/null 2>&1
}

if ! is_ready; then
  cd "$APP_DIR"
  nohup npm run dev -- --host 127.0.0.1 --port 5173 >"$LOG_FILE" 2>&1 </dev/null &
  disown || true

  # Poll up to 15 seconds (30 x 0.5s) until Vite responds
  for _ in $(seq 1 30); do
    if is_ready; then
      break
    fi
    sleep 0.5
  done
fi

if command -v xdg-open >/dev/null 2>&1; then
  nohup xdg-open "$URL" >/dev/null 2>&1 </dev/null &
elif command -v google-chrome >/dev/null 2>&1; then
  nohup google-chrome "$URL" >/dev/null 2>&1 </dev/null &
elif command -v firefox >/dev/null 2>&1; then
  nohup firefox "$URL" >/dev/null 2>&1 </dev/null &
fi
