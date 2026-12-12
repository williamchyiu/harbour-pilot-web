#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$(readlink -f "$0")")"

PY=""
if command -v python3 >/dev/null 2>&1; then
  PY="python3"
elif command -v python >/dev/null 2>&1; then
  PY="python"
fi

if [ -z "$PY" ]; then
  echo ""
  echo "找不到 Python 3。"
  echo "請先安裝 Python 3.10 或以上，例如："
  echo "  sudo apt install python3   (Ubuntu / Debian)"
  echo "  sudo pacman -S python      (Arch Linux)"
  echo "  sudo dnf install python3   (Fedora)"
  echo ""
  exit 1
fi

echo ""
echo "正在啟動港灣領航的本機伺服器…"
echo "瀏覽器會自動開啟；若沒有，請複製下方網址到瀏覽器開啟。"
echo "按 Ctrl+C 即可停止伺服器。"
echo ""

exec "$PY" server.py "$@"
