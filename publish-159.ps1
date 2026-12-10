$ErrorActionPreference = 'Stop'
$env:GCM_INTERACTIVE = 'never'
$env:GIT_TERMINAL_PROMPT = '0'

$out = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$passLine = $out | Select-String '^password='
if (-not $passLine) { Write-Output 'NO STORED CREDENTIAL'; exit 1 }
$tok = $passLine.Line.Substring(9)
$tokFile = Join-Path $env:TEMP 'ps5lm-ghtok.txt'
$payloadFile = 'D:\AIProjects\PS5LM\comment-159-payload.json'

$body = @'
Field-test result for this PR on a jailbroken PS5 Slim running a production OpenCode agent workload. Tested on patches 0095-0098 (branch @ `8182ee8`); I see 0099 has since been added - it only changes the fingerprint when a draft context exists, so it should not affect the config below, but my numbers predate it.

Full campaign document (this test is section 11; sections 1-10 are the tuning context): https://github.com/skymuffinz666/PS5LM/blob/main/docs/QWEN4-TUNING-FINDINGS.md

**Setup**

- PS5 Slim, FW 13.00 (jailbreak), PS5LM v0.11.1 (build of main `95dc512`) as the baseline.
- Model: `Qwen4-35B-A3B-abliterated-P3-LoRA-r2` UD-IQ2_XXS, split GGUF (11.88 + 11.52 GB), plain on `/data` (no PPR packaging, so no APR path here) + mmproj F16. 12.19 GiB pool, 0.80 GiB free @ready.
- Production args (all adopted through gated A/B campaigns, doc sections 9-10.1): `-ngl 999 -fit off -lm none -lzm off --moe-stream --moe-cache-mib 7168 -c 98304 -fa on -ctk q8_0 -ctv q4_0 -b 256 -ub 256 --spec-type ngram-mod --spec-ngram-mod-n-max 128 --spec-ngram-mod-n-min 24 -np 1 -ctxcp 1 -cram 0`, env `LLAMA_COMPACT_KPOOL=1`. No draft model (MTP rejected on economics, section 4).
- Test build: main `95dc512` + stack 0001-0043 + 0095-0098; eboot 108,937,328 B, sha256 `dbeb6278e94c...`. Patches applied cleanly.
- Harness: (a) ~5.9k-token shared system prefix, OpenCode pattern - A = first conversation, B = new conversation same prefix, C = repeat; (b) depth-proper - shared ~40k-token filler + 512-token essay, cold = full fill, hot = prefix-cache-hit repeat; two runs including a clean post-restart run.

**The win: new-conversation TTFT - reproduced, massive**

| | conversation A (first) | conversation B (new, same prefix) | C (repeat) |
|---|---|---|---|
| v0.11.1 (before) | 55.5 s TTFT, full prefill | **35.4 s TTFT, `cached=0` - full re-prefill** | 35.6 s |
| #159 build (after) | 60.2 s | **0.28 s TTFT, `cached=5919`, `prompt_n=13`** | 0.26 s |

126x faster new-conversation TTFT; for OpenCode's real ~9.3k prefix the before-cost scales to ~55 s. First-conversation cost unchanged.

**The cost: cold decode -14%, reproduced on both runs**

| metric | ub256 baseline | #159 run 1 | #159 run 2 |
|---|---|---|---|
| depth cold decode @40k | 28.0 / 28.1 | 24.7 | 23.7 |
| depth hot decode @40k | 30.6 / 31.5 | 29.8 | 31.3 |
| cold prefill 40k | 86.0 / 86.6 | 101.3 | 107.2 |
| pool free @ready | 0.80 GiB | 0.80 GiB | - |

Everything else passed: hot neutral, cold prefill +17-24% a reproduced win, headroom unchanged, regression battery ON the #159 build passed (needle-in-haystack / tool-calls / vision), clean boots. But my adoption gate for depth cold is >= baseline -1.0 tok/s (>= 26.9 here) and 24.7 / 23.7 misses it -> **gate-failed, rolled back** to v0.11.1 eboot + ub256 args (healthy, readback-verified).

**Isolation**

- No sys-cache snapshot exists on disk after any of the runs (`cache/prompts` empty, no sys-cache dir; patch logs are SRV_TRC-hidden), so the cold-decode cost is inherent to the build, not a snapshot-load side effect.
- 0096 cross-restart persistence: no snapshot write was ever observed during testing. Is `--sys-cache-dir` required to enable it (opt-in)? If so it is worth stating explicitly in the PR description - I would have missed it.
- Mechanism hypothesis (not root-caused from outside): 0095 pins a checkpoint at the first-user boundary of every request; with `-ctxcp 1` on this recurrent-state model each checkpoint costs a ~63 MiB recurrent-state readback, and the pinned state may contend with the fill/decode path. Is the pinned-checkpoint cost inherent, or is there a knob (e.g. pin only when the prefix is actually reusable, or defer the readback)?

**Verdict**

The win is real and exactly what agent harnesses need - the steady state is the hot path (neutral) and this build makes full cold fills rarer. But per my pre-registered gates a TTFT/prefill win bought with a deep-decode regression loses (same call as the q4_0 K-cache rejection, section 2). The eboot is staged for retest: happy to re-run the full gate battery if 0099 or a follow-up touches the 0095 checkpoint path - and if useful I can test #159 on top of the #133-#136 stack you are now measuring on (caveat: my 0.80 GiB headroom is thin against #136's Tier-1 RAM-cache floor).

Cross-references: #157 (compact-kpool state serialization - my `--cache-disk` blocker, section 8 / #158), #156 (full campaign thread).
'@

$payload = @{ body = $body } | ConvertTo-Json -Depth 3
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($payloadFile, $payload, $utf8NoBom)
Write-Output ("payload bytes: {0}" -f (Get-Item $payloadFile).Length)

try {
    [System.IO.File]::WriteAllText($tokFile, $tok)
    wsl -d Ubuntu -u skylar bash /mnt/d/AIProjects/PS5LM/publish-159.sh
    Write-Output ("wsl exit: {0}" -f $LASTEXITCODE)
} finally {
    Remove-Item $tokFile -ErrorAction SilentlyContinue
    Write-Output ("cleanup - token file removed: {0}" -f (-not (Test-Path $tokFile)))
}
