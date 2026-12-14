@echo off
chcp 65001 >nul
rem Entrada unica de Community Manager Spread sin depender de la ExecutionPolicy: cmspread [accion] [opciones]  (cmspread help)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\cmspread.ps1" %*
exit /b %ERRORLEVEL%
