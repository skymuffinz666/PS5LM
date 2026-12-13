@echo off
rem PS5LM live monitor - watch llama activity on the lab console in real time.
rem Read-only; safe to open while the model serves or while it is stopped.
rem Options pass through to ops/apr-ppr/watch.mjs (see its header), e.g.:
rem   ps5lm-watch.bat --follow      stream new log lines only
rem   ps5lm-watch.bat --tail 50     bigger log tail
rem   ps5lm-watch.bat --once        single sample
setlocal
title %~n0
mode con cols=60 lines=12 >nul 2>nul
where node >nul 2>nul
if errorlevel 1 (
    echo [ps5lm-watch] node was not found in PATH.
    pause
    exit /b 1
)
node "%~dp0ops\apr-ppr\watch.mjs" %*
if errorlevel 1 (
    echo.
    echo [ps5lm-watch] watch.mjs exited with an error - see above.
    pause
)
