$ErrorActionPreference = 'Stop'
$env:GCM_INTERACTIVE = 'never'
$env:GIT_TERMINAL_PROMPT = '0'

$out = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$passLine = $out | Select-String '^password='
if (-not $passLine) { Write-Output 'NO STORED CREDENTIAL'; exit 1 }
$tok = $passLine.Line.Substring(9)
$tokFile = Join-Path $env:TEMP 'ps5lm-ghtok.txt'
$payloadFile = 'D:\AIProjects\PS5LM\comment-159-reply-payload.json'

$body = @'
Thanks for the detailed replies - the pins opt-in fix (`--sys-cache-dir` / `LLAMA_SYS_CKPT_MIN` gating) confirms the mechanism hypothesis behind the cold-decode -14%, and the fingerprint hardening covers the COMPACT_KPOOL / draft-n_ctx concerns I raised.

**Config updates since the 12-09 test** (for retest reproducibility):

- Context is now `-c 69632` (68 Ki, down from 98304); headroom 1.03 GiB @ready.
- ngram-mod is now `n-min 32 / n-max 128` (24 -> 32 deployed today from gated sweep data; shallow-prose acceptance 16.3 -> 26.7-28.6%).
- Everything else unchanged: `-ub 256`, `--moe-cache-mib 7168`, `-fa on -ctk q8_0 -ctv q4_0`, `LLAMA_COMPACT_KPOOL=1`, no draft model.

**Retest plan** - once the main-compatible hardening rebase lands in this branch: rebuild on my stack (main `95dc512` + 0001-0043 + the PR patches), re-run the same-session baseline and the full gate battery: depth-proper x2 (gates: cold and hot >= baseline -1.0), headroom >= 0.75 GiB, regression battery (tool-calls / vision / needle), plus the TTFT/prefill bench to confirm the new-conversation TTFT win holds with pins off by default.

**On 0101 (LRU)**: with `--sys-cache-dir` on, I can validate eviction under a realistic multi-entry workload - OpenCode spawns sessions with different cwd/env variants, which is exactly the scenario where creation-order eviction dropped the hottest prefix. (@Banan412 your touch-order note looks directly relevant there.) Noting the `--sys-cache-entries` default change 4 -> 8 as well.

One question: test the branch as-is (0095-0099 + 0101) now, or wait for the hardening rebase? My reading is that as-is would likely reproduce the cold-decode -14% (pins still on by default), so the meaningful retest is post-rebase - unless validating 0101's LRU behavior first would help. Happy to run either.
'@

$payload = @{ body = $body } | ConvertTo-Json -Depth 3
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($payloadFile, $payload, $utf8NoBom)
Write-Output ("payload bytes: {0}" -f (Get-Item $payloadFile).Length)

try {
    [System.IO.File]::WriteAllText($tokFile, $tok)
    wsl -d Ubuntu -u skylar bash /mnt/d/AIProjects/PS5LM/publish-159-reply.sh
    Write-Output ("wsl exit: {0}" -f $LASTEXITCODE)
} finally {
    Remove-Item $tokFile -ErrorAction SilentlyContinue
    Write-Output ("cleanup - token file removed: {0}" -f (-not (Test-Path $tokFile)))
}
