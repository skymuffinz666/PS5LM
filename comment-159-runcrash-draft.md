**Run-B of the disk layer (`--sys-cache-dir`) on our stack: server abort — `GGML_ASSERT(!has_mtmd)` — blocking 0096/0101/0103.**

Setup: same build as the passing Run-A results above (`9109d4c`, eboot sha `68e11fe4…`), prod args + `--sys-cache-dir /data/PS5LM/syscache`, launched **with `--mmproj`** (vision — required by our multimodal regression suite).

What happened:
1. Boot clean: `system cache: 0 prefix state(s) in /data/PS5LM/syscache for fp fb30173233e0d181`; headroom @ready 1.03 GiB (identical to baseline — the layer costs nothing at boot).
2. Full battery: regression PASS; depth-proper cold 25.2 / hot 31.2 tok/s (passes the −1.0 gate; cold exactly at the limit vs Run-A's 26.1 — borderline, discard with the revert).
3. bench-159 phase A (new conversation, ~5.9k system prefix): prefill completed at 113 tok/s, progress 0.96 → **server aborted**:

```
third_party/llama.cpp/tools/server/server-common.cpp:714: GGML_ASSERT(!has_mtmd) failed
```

Root cause (read from the tree): `server_tokens::get_tokens()` asserts `!has_mtmd`, but the disk-persist path calls it — `0096-system-cache-persist.patch` (`slot.prompt.tokens.get_tokens()`), plus three call sites in `0103-sys-cache-anchors.patch`. With `--mmproj` launched, token state has `has_mtmd=true` → the **first checkpoint save aborts the server**. The in-memory-only path (Run A, no `--sys-cache-dir`) never reaches those call sites — same binary, same battery, only the arg differs, which is why Run-A passed clean.

Minimal repro: #159 build + `--mmproj` + `--sys-cache-dir <dir>` → send any chat completion whose system prompt ≥ `sys_ckpt_min_tokens` → abort at the end of the first prefill.

Possible fix directions: an mtmd-tolerant token accessor for the save path (raw tokens ignoring media chunks), or have 0096/0103 go through the state-writer/serialize path instead of `get_tokens()`.

Our verdict: **reverted to Run-A args** (in-memory cache, default-on) — all gates green, the 129× TTFT win stands. Disk layer stays blocked until this is fixed; we'll re-run the full battery + the persist-across-restart probe (restart → `system cache: 1 prefix state(s)` → sub-second B TTFT) when a fix lands.
