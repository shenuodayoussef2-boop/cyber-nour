@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cyber Cafe Server
node server.js
echo.
echo السيرفر وقف. دوس أي زرار عشان تقفل الشباك.
pause >nul
