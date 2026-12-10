$ErrorActionPreference = 'Stop'
$env:GCM_INTERACTIVE = 'never'
$env:GIT_TERMINAL_PROMPT = '0'

$out = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$passLine = $out | Select-String '^password='
if (-not $passLine) { Write-Output 'NO STORED CREDENTIAL'; exit 1 }
$tok = $passLine.Line.Substring(9)
$tokFile = Join-Path $env:TEMP 'ps5lm-ghtok.txt'
$payloadFile = 'D:\AIProjects\PS5LM\issue-crash-payload.json'

$body = @'
Field test of the new `--cache-disk` SSD prompt-cache spillover (e27c4d0, patch 0020) on a jailbroken PS5 Slim (FW 13.00), built from main `95dc512` (eboot sha256 `3d05b979100ae01baf73e054e67d0da40990950ef368b25a43baa84f26bb1920`).

**Setup**

- Model: `Qwen4-35B-A3B-abliterated-P3-LoRA-r2` UD-IQ2_XXS, split GGUF (11.88 + 11.52 GB) + mmproj F16, 12.19 GiB pool, 262 GB free on disk.
- Args (production config from #156, plus the two new flags): `-m <gguf> --mmproj <mmproj> -ngl 999 -fit off -lm none -lzm off --moe-stream --moe-cache-mib 6656 -c 131072 -fa on -ctk q8_0 -ctv q4_0 -b 256 -ub 128 --spec-type ngram-mod --spec-ngram-mod-n-max 128 --spec-ngram-mod-n-min 24 -np 1 -ctxcp 1 -cram 0 --cache-disk /data/PS5LM/cache/prompts --cache-disk-mib 16384`
- Env: `LLAMA_COMPACT_KPOOL=1`

**Repro**

1. Boot. Model loads (~30 s), server healthy, cache dir created. Both new flags accepted.
2. Send one small chat request (27 tokens). Completes normally.
3. Send nothing. The server performs an idle-slot state save (`slot select: id 0 | task -1 | selected slot by LRU, n_tokens = 34`), `app.log` shows `prompt-cache: writing through ftpsrv on 2123`, then the process dies:

   `ggml/src/ggml-backend.cpp:572: GGML_ASSERT(tensor->data != NULL && "tensor not allocated") failed`

4. The server is gone (connections refused / `socket hang up`); a partial `ps5lm_ckpt_1.seq.part` (~56 MiB) remains in the cache dir — the atomic-rename writer never completed.

**Observations**

- The crash happens with **no request in flight** — the idle-slot save alone is fatal here.
- Save sizes are telling: ~56–63 MiB for a 34-token state (the boot log also shows a 63.094 MiB context-checkpoint erase at 13 tokens). That suggests a large fixed-size state component — consistent with this model family's recurrent state. `dc46c95` (merged the same day) fixed a recurrent-state rewind failure in `seq_rm`; the state-save path may be reading tensors that are never allocated for this architecture. Hypothesis only — I did not root-cause it, and did not bisect the config factors (`-ctxcp 1`, `-cram 0` disk-only mode, `--spec-type ngram-mod` with no draft model, `--moe-stream`, `-fa on`): one crash was enough on a production box.
- All cache-disk logging is `SRV_TRC`, so at the default verbosity nothing appears — I had to detect the feature via the cache dir and the app-side `prompt-cache:` line. Consider making save failures visible at a lower threshold.
- Rolled back to the pre-feature build + args; healthy. Deleted the stale `.part`.

**Secondary ops note (crash-recovery flow)**

If the `quit` file is created while the app is **already dead** (e.g. after a crash like this one), it is never consumed — and the next `launch-elf` starts the app, which reads the stale quit file and immediately ends itself (`quit requested` logged seconds after `load_model` begins). Crash recovery must remove a stale `quit` before launching; or `quit_if_asked` could ignore quit files older than process start.

Cross-reference: #156 (full tuning-campaign findings for this exact setup, including the config this repro uses).
'@

$payload = @{
  title = '--cache-disk (patch 0020, e27c4d0): GGML_ASSERT "tensor not allocated" crash on idle-slot state save - Qwen4-35B-A3B (recurrent state), -ctxcp 1, -cram 0'
  body  = $body
} | ConvertTo-Json -Depth 3
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($payloadFile, $payload, $utf8NoBom)
Write-Output ("payload bytes: {0}" -f (Get-Item $payloadFile).Length)

try {
  [System.IO.File]::WriteAllText($tokFile, $tok)
  wsl -d Ubuntu -u skylar bash /mnt/d/AIProjects/PS5LM/publish-crash.sh
  Write-Output ("wsl exit: {0}" -f $LASTEXITCODE)
} finally {
  Remove-Item $tokFile -ErrorAction SilentlyContinue
  Remove-Item $payloadFile -ErrorAction SilentlyContinue
  Write-Output ("cleanup - token file removed: {0}, payload removed: {1}" -f (-not (Test-Path $tokFile)), (-not (Test-Path $payloadFile)))
}
