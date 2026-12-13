#!/bin/sh
# Yaprak'i Pardus / Linux / macOS'ta baslatir.
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1; then exec python3 sunucu.py "$@"; fi
if command -v python >/dev/null 2>&1; then exec python sunucu.py "$@"; fi
echo "Python bulunamadi. Pardus'ta: sudo apt install python3"
