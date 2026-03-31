@echo off
title COVITV 2 - Sistema de Reservas
cd /d "%~dp0"
echo.
echo ====================================
echo   COVITV 2 - Sistema de Reservas
echo ====================================
echo.
echo Instalando dependencias...
npm install
if errorlevel 1 (
    echo ERROR: Fallo la instalacion de dependencias
    pause
    exit /b 1
)
echo.
echo Iniciando servidor...
echo.
start http://localhost:3000
PORT=3001 node server.js
