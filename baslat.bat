@echo off
title Yaprak - Sesli Defter Okuyucu
cd /d "%~dp0"
py -3 -c "import sys" >nul 2>nul
if %errorlevel%==0 ( py -3 sunucu.py & goto :eof )
python -c "import sys" >nul 2>nul
if %errorlevel%==0 ( python sunucu.py & goto :eof )
echo Python bulunamadi, PowerShell sunucusu kullaniliyor...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0baslat.ps1"
