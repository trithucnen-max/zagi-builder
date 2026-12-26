#!/bin/bash

set -e

if [ -f .env.local ]; then
  export $(cat .env.local | grep -v '^#' | xargs)
fi

export APPLE_ID="${APPLE_ID:-basancorp@gmail.com}"
export APPLE_APP_SPECIFIC_PASSWORD="${APPLE_APP_SPECIFIC_PASSWORD:-}"
export APPLE_TEAM_ID="${APPLE_TEAM_ID:-JFT5TLZ3HK}"

echo "========================================================"
echo "   ĐANG KHỞI CHẠY BUILD & SIGN ZAGI v4 MACOS CỤC BỘ"
echo "   Apple ID: $APPLE_ID"
echo "   Team ID : $APPLE_TEAM_ID"
echo "========================================================"

npm run build:mac
