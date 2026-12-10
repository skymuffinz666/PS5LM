# Single source of truth for PS5LM host/ports (was hardcoded across ~30 scripts).
# Dot-source from PowerShell scripts:  . (Join-Path $PSScriptRoot 'config\ps5lm-config.ps1')
# JS scripts read the PS5LM_HOST env var (see warmup.js); defaults live there.

$PS5LM_HOST    = '192.168.1.44'   # PS5 Slim on the LAN
$PS5LM_WEB_API = 8888             # PS5LM web/FTP API on the console  -> http://host:8888
$PS5LM_LLM_API = 8081             # llama-server exposed by the app   -> http://host:8081
