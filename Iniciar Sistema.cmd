@echo off
chcp 65001 >nul
rem Abre Atomic Chat si el modelo no responde y levanta el stack de Docker. No pide claves.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-system.ps1"
echo.
pause