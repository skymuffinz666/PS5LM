# Draft comment — PR #159 retest results (for edemir206's thread)

**Retest of the hardened branch (`9109d4c`) on our PS5 stack — all gates pass, adopting.**

Setup: main `95dc512` + our 0001–0043 fork stack + your 0095–0099/0101–0103, built with
the official cross-build. Qwen4-35B-A3B UD-IQ2_XXS, 68k ctx, `-ub 256`, ngram-mod spec
(n-min 32), `--moe-stream` 7168, `-np 1`. Same-session baseline vs post-deploy, identical
battery (depth-proper ×cold/hot, prefix-reuse bench, regression suite, prefill probe).

**The headline — new conversation sharing a ~5.9k-token system prefix:**

| | v0.11.1 | #159 hardened |
|---|---|---|
| B TTFT | 34,901 ms (cached=0) | **270 ms (cached=5,919) — 129×** |
| C steady | 34,471 ms | 311 ms |
| A first conversation | 54,359 ms | 54,191 ms (unchanged, as expected) |

**Decode (depth-proper: 40k-token fill + 512-token essay):**
- cold: 26.2 → 26.1 tok/s (−0.1)
- hot: 31.4 → 31.2 tok/s (−0.2)

The **−14% cold-decode regression from our first test** (`8182ee8`, pre-hardening) **is
gone** — the opt-in gating + pinned-checkpoint eviction protection did exactly what the
rebase description said. Headroom @ready identical (1.03 GiB), regression suite
(tool-calls/vision/arithmetic) passes, 2.5k prefill probe 80.6 → 80.1 tok/s (noise).

Production args unchanged — the default-on in-memory cache (`sys_ckpt_min=1024`) delivers
the win with zero configuration. We haven't exercised the opt-in disk layer
(`--sys-cache-dir`: 0096/0101/0103) yet; that's next for persist-across-restart and the
anchor learning against volatile prefixes (Claude Code's billing header was our motivating
case for 0102).

Thanks for the fast hardening turnaround.
