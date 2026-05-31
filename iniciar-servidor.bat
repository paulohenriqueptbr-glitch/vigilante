@echo off
title Servidor - Vigilante Receipts
echo ============================================================
echo   Iniciando o Servidor do Vigilante Receipts...
echo ============================================================
echo.

:: Garantir que o Node.js esteja no PATH desta janela
set PATH=C:\Program Files\nodejs;%PATH%

:: Entrar na pasta do projeto
cd /d "C:\Users\Paulo\.gemini\antigravity\scratch\vigilante-receipts"

:: Abrir o navegador automaticamente em 4 segundos
start /b cmd /c "timeout /t 4 >nul && start http://localhost:3000"

:: Iniciar o servidor local do Next.js
call C:\PROGRA~1\nodejs\npm.cmd run dev

if %errorlevel% neq 0 (
    echo.
    echo [ERRO] Ocorreu um problema ao iniciar o servidor.
    echo Verifique se o Node.js esta instalado corretamente.
    echo.
    pause
)
