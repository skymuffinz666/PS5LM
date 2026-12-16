# APR package probe

Discovery record (mechanism, ABI, constraints, evidence chain, adoption
status): [`APR-DMA.md`](../../docs/APR-DMA.md). This README is the workflow.

`PPSA99579` is a standalone diagnostic. It resolves marked fixtures from
`/app0`, checks their sizes and tests actual APR DMA reads against `pread`.
See [production and rollback](#production-and-rollback) for the current
titles. The older probe and model experiments below refer to historical
title IDs. Only one title can run at a time.

Removing the PC's weights and packages does not remove production from the
console. Rebuilding production needs the two UD-IQ2_XXS source GGUF shards,
which remain in `models/` alongside the retained `ops/mtp-abc/build-iq2-b2`
skeleton; the retired titles' packages and both dflash drafters were deleted
2026-12-13. Retain the tracked documentation, scripts and benchmark evidence.
`deploy-162/apr-model-02/src/` remains the build's source directory, but is
now empty apart from non-model build inputs; the original G1 source shards
are no longer present either.

## Build

From the repository root in PowerShell, with the WSL PS5LM toolchain already
set up (including the native app build's AMPR link stub) and .NET 10 installed.
Set `$lib` to a checkout of `knutwurst/ps5-ultrapack`
v3.0.0 (`2017128c8dff6e7f3389fda0653946b3688026a0`) with
`backend/native/src/LibUltraPkg` present.
Use a new output directory for every build so the report name and both fixture
markers are unique. `deploy-162` is the ignored artifacts directory.

```powershell
$out = 'deploy-162/apr-ppr-05'
$art = "$env:LOCALAPPDATA\Temp\opencode\ps5lm-apr-v3-artifacts"
wsl -e bash ops/apr-ppr/build.sh $out
dotnet build ops/apr-ppr/Pack.csproj -c Release "-p:UltraPackRoot=$lib" --artifacts-path $art
dotnet "$art\bin\Pack\release\Pack.dll" $out
```

The runner requires `verified.json`, written after full verification and file
comparison. The packer then removes only that run's temporary `check-<id>`
extraction. Failed comparisons leave the files available for diagnosis.
Fixtures must be identical. For the modules the writer may add
zero padding immediately before the version trailer, aligning it to the
declared SELF boundary. Keep `downloadDataSize=256`: 16 MiB failed to launch
on firmware 13.00 with `0x80a40087`.

## Console

`PS5_HOST` defaults to the lab console at `192.168.1.44`. Save a rollback
directory (`$backup`) with the live G1 `eboot.bin`, `launch-PPSA99575.elf`,
`env.txt`, `model.txt`, and `app-args.txt` before the test. The runner compares
these to the live files. It does not upload replacements for them.

```powershell
node ops/apr-ppr/console.mjs $out stage
node ops/apr-ppr/console.mjs $out install
# The manager task reports dispatch only; install waits for the installed
# image itself (see APR-DMA.md constraint 5) before returning.
node ops/apr-ppr/console.mjs $out backup
node ops/apr-ppr/console.mjs $out diagnose $backup --wait-idle
```

Stage and install require an unused ID by default. For an upgrade, increment
`contentVersion` in `build.sh` **before building** and append `--replace $old`
to both commands. `$old` is the previous build directory with its original
package, `src` and a binary backup of `/user/app/PPSA99579/app.pkg` named
`installed-app.pkg`. The runner matches the live title, version, backup and
installed package prefix and rejects an active diagnostic or folder mount.
Each installed title is a full independent image (~21.8 GiB), so keep only
production, the rollback titles and the tiny diagnostic lanes. Retire a
candidate by deleting both `/user/app/<title>` and `/user/appmeta/<title>`;
then reuse that title ID for the next arm with `--replace` instead of
allocating another title (see the 2026-12-16 storage cleanup event in
`upstream-watch.md`).
`backup` saves and verifies this image. The resolver-only `apr-ppr-04`
build was version `01.000.002`; `apr-ppr-05` added DMA in `01.000.003`.

`diagnose` requires a quiet server; `--wait-idle` allows up to five minutes for
traffic to subside. It requests a normal exit, runs the diagnostic, collects
the report, then launches G1 and checks health and config. The manager serves
binary files via `/fs?path=...` and text via `/api/text?path=...`.

The build includes the status launcher. `diagnose` captures the launch result
in `bench/apr-<run>-launch.json` even if no sandbox appears. The older `run`
action uses the uninstrumented launcher and writes `bench/apr-<run>.json`.

## Read the result

The evidence file records the raw report and restoration status. Look for
the matching marker, POSIX size, `rc=0`, a valid ID and matching `apr_size`
on `/app0/models/apr.bin` (1 MiB) or `/app0/apr_v8_probe.bin` (4 KiB).
The missing-file control must return `errno=2`. `/data` can be inaccessible
to this title; the report is also written to `/download0` and `/system_tmp`.
Only a verified resolver pass warrants considering an actual read test.
If all packaged files return `errno=25` despite readable fixtures, this
package route failed. A missing report or failed launch gives no APR verdict.

On firmware 13.00, run `e06c9dc6d2f5aba6` passed both fixtures. ID zero is
valid (`0xffffffff` is the invalid sentinel). See
[`bench/apr-e06c9dc6d2f5aba6-launch.json`](../../bench/apr-e06c9dc6d2f5aba6-launch.json).

The DMA test first reads the 16 MiB fixture by POSIX into a reference buffer.
It alternates which path goes first, poisoning the destinations and checking
every byte after each transfer. Single 256 KiB reads use inline `pread`; batches
of sixteen use a persistent four-worker pool on a single descriptor. Timings
exclude the warmup, byte comparison and report writes; APR includes the copy
from staging. The main thread limits the worker to 20 s. The working set is
small and warmed; the microbenchmark measures neither cold SSD bandwidth nor
inference. See [run b35606772cf3d247](../../bench/apr-b35606772cf3d247-launch.json).

## Reproducing the original G1 to APR experiment

Use the existing k6c + v8 probe build tree and G1 rollback directory. The
private relink uses the two existing source files as templates and fails on
unexpected anchors. It removes the v8 scratch-file and empty command tests,
records engine initialization and the first successful or failed synchronous
wave, and uses independent arguments, log files and `apr-quit`. Only the `-m`
path changes in the packaged arguments. The projector stays under `/data`.

```powershell
$out = 'deploy-162/apr-model-01'
node ops/apr-ppr/shards.mjs $out
wsl -e bash ops/apr-ppr/model-build.sh $out $backup
dotnet "$art\bin\Pack\release\Pack.dll" $out
node ops/apr-ppr/console.mjs $out stage
node ops/apr-ppr/console.mjs $out install
# install waits for the async PlayGo staging + finalization, then verify
# hashes the installed image against the pre-install digest.
node ops/apr-ppr/console.mjs $out verify
node ops/apr-ppr/console.mjs $out gate $backup apr-model-01 --wait-idle
```

`shards.mjs` copies the two loose G1 GGUFs over the LAN; package verification
compares extracted shards with those SHA-256 digests. Allow space for the input,
package and extraction on the PC, and staging plus installation on the console.
The model install requires a free ID. `verify` hashes the installed image and
binds the receipt to its host and metadata. `gate` switches from G1 to APR.
Use a fresh `apr-...` label per test. The runner checks for active APR on both
shards, pool headroom, cold 4043-token TTFT, a completed wave, correctness,
prefill and two consecutive depth screens, then returns to G1.

## Huihui package

`PPSA99581` uses the [Huihui UD-IQ2_XXS shards](https://huggingface.co/huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF/tree/f7b1234e80a023894ee468295b74b9660edbd48e/unsloth/UD-IQ2_XXS).
Put both shards under a new build's `src/models/` and record their filenames,
sizes and SHA-256 in `shards.json` as for the original. Verify against the
publisher's LFS digests. `shards.mjs` downloads the original G1 files, so
do not use it for Huihui. For a new build:

```powershell
wsl -e bash ops/apr-ppr/model-build.sh $out $backup PPSA99581
```

Use the same pack, stage, install and verify steps as above. Each new build
has a unique launcher and report ID. Pin the verified run ID and launcher
SHA-256 in `prod.mjs` before a switch. The lab pair uses builds `apr-model-01`
and `apr-model-02`. Both report the same `/app0` model path, so `status` uses
the sandbox title ID to select the engine report.

### IQ2 speculative decoding

The IQ2 experiment uses separate title IDs, with one title running at a time.
The titles have the same `/v1/models` ID. Use `prod.mjs status` to identify the
active one. All arms use the same Huihui shards, 69632 context and projector.

| Arm | Title | `prod.mjs` command | Draft | Expert cache (MiB) |
| --- | --- | --- | --- | ---: |
| A | PPSA99581 | `huihui` | ngram-mod 32/128 | 7168 |
| B | PPSA99592 | `mtp2` | internal MTP R2, max 2 | 5888 |
| C | PPSA99591 | `mtp1` | internal MTP R2, max 1 | 5888 |
| D | PPSA99590 | `dflash2` | DFlash2 R2 Q8_0, max 7 | 5888 |

Use `ops/mtp-abc/in-iq2-b2`, `in-iq2-c2` and `in-iq2-d2` as the
`model-build.sh` argument sources for B, C and D, respectively. The original
DFlash2 title (PPSA99589) failed to load the dense draft because it inherited
`--moe-stream`. R2 relinks a private `speculative.cpp` to clear that flag
on the draft only. The target reads experts from the package; the dense
draft is `/data/PS5LM/models/dflash-Qwen4-35B-A3B-Q8_0.gguf`. On activation,
`prod.mjs` checks the DFlash2 initialization log, target APR, projector,
context and 0.75 GiB ready floor before reporting success.

Both original MTP titles fell below that floor and exited on subsequent long
prompts. MTP R2 also skips an optional prompt checkpoint if its allocation
fails. It does not suppress allocation failures during inference. The default
remains A. After each `install`,
`node ops/apr-ppr/console.mjs <build-dir> unstage` removes the temporary
package and retains the launcher. Use the build's `verified.json` for the
installed size and `status.elf` for the launcher digest in `prod.mjs`.

From production, run `node gate-iq2-spec.js apr-iq2-spec-01` with a fresh
label. Optional arm letters after the label select a subset (`b c`, for
example). The control always runs first. The gate compares the live argument
list to each build, checks APR and pool headroom, then runs the fixed battery
and depth screens. Acceptance is the ratio of total accepted to total drafted
tokens across four 512-token requests. A candidate with no drafts cannot
qualify as a speedup. Compare the full configurations: the control also
differs in expert cache size. The gate returns to warm production at the end.

### Reproducing the paired comparison

This requires both installed titles. The optional structural diff also needs
the original GGUFs restored under `deploy-162/apr-model-01/src/models/`:

```powershell
python bench/gguf-header-diff.py deploy-162/apr-model-01 $out
```

`compare` starts and ends on **original APR**. Save the original `installed.json`,
`verified.json`, `shards.json` and `src/apr-args.txt` in the APR rollback
directory, alongside binary copies of the live `env.txt`, `app-args.txt`,
`model.txt` and `settings.json`. Save the original build's `status.elf` there
as `launch-apr-production.elf`. Use a fresh label:

```powershell
node ops/apr-ppr/console.mjs deploy-162/apr-model-02 compare $originalBackup apr-huihui-03 --metadata-only
```

For a shorter comparison, `verify --metadata-only` checks the installed
title, content ID, version, download allocation and actual installed file
length. Use `compare ... --metadata-only` to select that separate receipt
(`installed-metadata.json`). This saves one 23.45 GB return transfer. The
staged package and launcher hashes are still checked before install. Only
full `verify` records an installed image digest in `installed.json`.

The paired gate uses fresh launches without the ops warmup, a fixed 4043-token
cold request, arithmetic/tools/vision, a shared seeded 2.5k-token prompt and
two consecutive `--screen` runs per title. It records the same short response
checks for both models after timing. The `bank-label` question measures the
model's stated choice only. Compare the actual replies to the other prompts
separately. Results go to `bench/<label>.json`. The final restore auto-warms.

For a counterbalanced repeat, use a new label and add `--reverse-of <first-label>`.
This reuses the first run's prefill seed, runs Huihui first, and compares the
two runs' mean rates for each title. The original per-run measurements remain
in the two evidence files. Only the original APR title is restored afterward.

## Production and rollback

`prod.mjs` pins **A345-DRIFT** (`PPSA99601`, run `f42966a5b3aabbec`) with
24-expert prefetch. It runs huihui-ai's Qwen4-35B-A3B Abliterated
(UD-IQ2_XXS, PLE IQ4_NL), F16 vision projector, 69,632 context, q8_0/q4_0
KV, 5888 MiB MoE cache and the model's own MTP heads at n-max 2. The engine
is the Dec-14 synced tree (`17cc84664` + `a345-ps5.patch`: batch A
#33704/#33784/#30190/#33170/#30738 + tier-2 QSA row-lists #33007 et al +
MoE-cache IO); args and shards are byte-identical to A345-RS. Paired cert
vs RS won every metric (short +2.3%, fill +2.6%, cold +3.0%, hot +3.0%,
acceptance identical 57.93%). See the [build receipt](../../bench/apr-a345-drift-build.json)
and [source rebuild instructions](../../stage-162/A345.md). Rollback:
A345-RS (`PPSA99597`, run `7f5bea8761b9c108`, launcher `3fa04b8a...`) and
A2 (`PPSA99596`).

In `/data/PS5LM/env.txt`:

```ini
LLAMA_COMPACT_KPOOL=1
LLAMA_PREAD_THREADS=4
LLAMA_MOE_SPAN_GAP=1
LLAMA_MTP_MOE_MIB=1024
```

In `/data/PS5LM/apr-tune.txt` (read after `env.txt` at launch):

```ini
LLAMA_DFLASH_DEV=0
PS5LM_SCREEN=off
LLAMA_APR_PF_PREFILL_K=24
LLAMA_APR_PF_BANKS=2
LLAMA_APR_PF_MIB=52
```

The 52 MiB is split between two 26 MiB banks. On the packaged shards the
largest 24-expert request is 24.84 MiB before range merging. A TV with its
power off can still leave the app rendering; check `dashboard off` in
`apr-app.log`. The ready pool must be at least 0.75 GiB.

| Headless 40,030-token test | 2,532 prefill | 40K prefill | Cold decode | Hot decode |
| --- | ---: | ---: | ---: | ---: |
| [A2](../../bench/apr-a345-off-a2.json) fresh / mid | 347.5 / 354.3 | 307.9 / 258.9 | 41.4 / 47.1 | 48.2 / 48.5 |
| [RS default](../../bench/apr-a345-off-rs.json) fresh / mid | 352.8 / 357.1 | 303.6 / 308.0 | 47.6 / 49.7 | 56.8 / 55.6 |
| [RS PF24](../../bench/apr-a345-off-pf24.json) fresh / mid | 366.5 / 370.8 | 317.4 / 323.0 | 47.6 / 49.7 | 56.9 / 55.6 |
| [DRIFT](../../bench/apr-a345-drift.json) fresh / mid | 374.5 / 379.7 | 325.7 / 331.5 | 48.9 / 51.3 | 58.6 / 57.3 |
| [Thin pread](../../bench/apr-a345-thin.json) fresh / mid | 77.1 / 77.6 | 98.9 / 114.3 | 22.4 / 26.5 | 45.5 / 45.4 |

Rates are tokens/s. Each boot used the same 493-token warmup, then two
`battery-159.js` runs (`reg,depth,b159,prefill`, `PS5LM_PREFILL_SEED`
345162 then 345163). Cold decode follows the full fill; hot repeats the
same prompt. All four decodes per title/configuration generated 512 tokens.

## Iteration lanes (thin pkg + loose folder)

The 23.4 GB FAT pkg cycle (relink + repack + upload + install, ~30-40 min)
is only for prefill-lane work. Both iteration lanes reuse the same A345-RS
eboot and stream the model from `/data/PS5LM/models/` (shards pushed once
with `console.mjs model-push`):

- **Thin pkg title** `PPSA99599` (run `bf32b8ddc63c8f8e`): an 82 MB pkg
  (eboot/args/assets/sce_sys), stage + install + verify in ~1 min.
- **Loose ShadowMount folder** `PPSA99600`: `node ops/apr-ppr/loose.mjs
  <build-dir> PPSA99600 deploy` uploads the 24 title files as nested rels
  under `/data/homebrew` (WFM `mkdir` is flaky - 400 "No error"/"Operation
  canceled" - while `upload-file` mkdir -p's the rel parent; the 7zip
  extract helper is not running, so zip + extract is out). `boot` then
  launches `status-loose.elf` (`loose-status.sh`) via
  `sceLncUtilLaunchApp`; ShadowMountPlus re-scans every 15 s. No pkg, no
  install, no `/user/app` writes.

Both ride the **pread path**: the APR resolver finds the raw `/data` files
but DMA mapping rejects them (`errno 25` ENOTTY - the ShadowMount-era v7/v8
finding), `VERDICT: init aborted - no file resolved (active=false, pread
path)`. Pread runs 3-5x behind APR DMA streaming (table above), so the fat
APR pkg stays the speed lane; these buy iteration speed. WFM quirks: one
task slot (409 `active_task`; cancel with `POST /api/cancel?id=N` as a
query), shallow `/api/list`, `/api/extract` needs the 7zip helper.
ShadowMount's `[mount] mode` was flipped to `rw` (default `ro`; reads are
unaffected).

```powershell
node ops/apr-ppr/prod.mjs status    # active/default title, health, model, metrics, APR and space
node ops/apr-ppr/prod.mjs start     # start production from idle and auto-warm
node ops/apr-ppr/prod.mjs stop      # quiet window, normal apr-quit
node ops/apr-ppr/prod.mjs warmup    # explicit one-request warmup on idle APR
node ops/apr-ppr/prod.mjs mtp2a2    # switch to the tested A2 rollback
node ops/apr-ppr/prod.mjs switch    # return to production via launch-apr-production.elf
```

`mtp2a2` launches `PPSA99596` via `apr-aa0e7f49da29949c.elf`. `rollback`
refers to historical G1. A1 (`mtp2a1`) and 0110 (`mtp2sc`) are no longer
installed; their launchers and digests remain pinned for a re-install.
On the shared `syscache` directory RS selects `13fbb6f378518708` and A2
selects `932f43631b67f268`. Keep the archived pre-fix A345 test directory
separate: its incompatible replay files carry the old A2 fingerprint.
See the [RS restart](../../bench/apr-a345-rs-restart.json) and
[A2 rollback](../../bench/apr-a345-rs-rollback.json) disk-restore checks.

`ps5lm-watch.bat` (repository root; a standalone copy with an absolute path
lives in the desktop `ModelLaunchers` folder as `PS5LM - huihui-ai - Qwen4-35B-A3B Abliterated - rev 4aded338 - Unsloth UD-IQ2_XXS - PLE IQ4_NL - self-MTP n2 A345-DRIFT + PF24 - live monitor.bat`)
opens a small live monitor for the console
(`mode con cols=60 lines=12`). It is read-only and safe to open while the
model serves or while it is stopped. The default compact view centres on
throughput: current prefill and decode tok/s (windowed /slots progress
deltas; the first tick and idle gaps show '-'), the active task's progress,
queue depth, draft acceptance and /data free space. `--full`
adds the model, APR verdict, storage details and the tail of the running
log (`apr-app.log` for the APR titles, `app.log` for G1, `--log NAME`
overrides). With no title running the monitor keeps retrying and shows the
last state. `node ops/apr-ppr/watch.mjs --follow` streams only new log
lines instead of redrawing. Other options: `--interval MS`, `--tail N`,
`--host IP`, `--once`, `--for MS`.

Operational deltas: logs are `apr-app.log`/`apr-llama.log`, the quit signal is
`apr-quit`, and the arguments are packaged (read-only; a package rebuild is
needed to change them). `env.txt` plus optional `apr-tune.txt` still apply.
`settings.json` has `auto_load=false`, so start production with `prod.mjs
start` after a console reboot. Never run two titles at once (port 8081).
`original` requires a rebuilt and reinstalled PPSA99580 with matching launcher
pins. `rollback` is inert since 2026-12-13: G1 (`PPSA99575`) and its
`/data/homebrew/PPSA99575` source were deleted, and its loose model shards
were gone already; its live `eboot.bin` and `launch-PPSA99575.elf` are backed
up at `deploy-162/apr-rollback-1797112563383/`. Both preflight the target
before stopping the running server.

### OpenCode

The global PS5 profile keeps the selector `ps5/qwen4-35b-a3b-iq2-xxs`.
Its display name identifies huihui-ai, weight revision `4aded338`, the
Unsloth UD-IQ2_XXS + PLE IQ4_NL weights, the self-MTP n2 runtime and current
production engine **A345-DRIFT + PF24** (PPSA99601, promoted 2026-12-16). The API model ID is the `/app0/models/` path from `/v1/models`. Context is
69,632 tokens (61,440 input + 8,192 output), with tools and image input.
Variants are `#none`, `#low`, `#high` (server default), and `#xhigh`.
Use the variant ID as the top-level `reasoning_effort` value. This server
translates `none` to disabled thinking; sending `off` directly conflicts
with the template's default and returns HTTP 500.
