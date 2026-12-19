@echo off
title Paytm Satark - stop
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-all.ps1"
echo.
echo Stopped. You can close this window.
pause
