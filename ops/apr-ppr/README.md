# APR package probe

Discovery record (mechanism, ABI, constraints, evidence chain, adoption
status): [`APR-DMA.md`](../../APR-DMA.md). This README is the workflow.

`PPSA99579` is a standalone diagnostic. It resolves marked fixtures from
`/app0`, checks their sizes and tests actual APR DMA reads against `pread`.
`PPSA99580` and `PPSA99581` are the original and Huihui APR packages.
`PPSA99575` is the G1 fallback. Only one title can run at a time.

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
comparison. Fixtures must be identical. For the modules the writer may add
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

## Packaged model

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

`shards.mjs` copies the two production GGUFs over the LAN; package verification
compares extracted shards with those SHA-256 digests. Allow space for the input,
package and extraction on the PC, and staging plus installation on the console.
The model install requires a free ID. `verify` hashes the installed image and
binds the receipt to its host and metadata. `gate` switches from G1 to APR.
Use a fresh `apr-...` label per test. The runner checks for active APR on both
shards, pool headroom, cold 4043-token TTFT, a completed wave, correctness,
prefill and two consecutive depth screens, then returns to G1.

### Comparing the two APR packages

`PPSA99581` uses the [Huihui UD-IQ2_XXS shards](https://huggingface.co/huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF/tree/f7b1234e80a023894ee468295b74b9660edbd48e/unsloth/UD-IQ2_XXS).
Put both shards under a new build's `src/models/` and record their filenames,
sizes and SHA-256 in `shards.json` as for the original. Verify against the
publisher's LFS digests. `shards.mjs` downloads the original G1 files, so
do not use it for Huihui. For a new build:

```powershell
wsl -e bash ops/apr-ppr/model-build.sh $out $backup PPSA99581
python bench/gguf-header-diff.py deploy-162/apr-model-01 $out
```

Use the same pack, stage, install and verify steps as above. Each new build
has a unique launcher and report ID. Pin the verified run ID and launcher
SHA-256 in `prod.mjs` before a switch. The lab pair uses builds `apr-model-01`
and `apr-model-02`. Both report the same `/app0` model path, so `status` uses
the sandbox title ID to select the engine report.

`compare` starts and ends on **original APR**. Save the original `installed.json`,
`verified.json`, `shards.json` and `src/apr-args.txt` alongside binary copies
of the live `launch-apr-production.elf`, `env.txt`, `app-args.txt`, `model.txt`
and `settings.json` in the APR rollback directory. Use a fresh label:

```powershell
node ops/apr-ppr/console.mjs deploy-162/apr-model-02 compare deploy-162/apr-rollback-99580-1af61b5b344742ec apr-huihui-01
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

## Production (since 2026-12-12)

PPSA99580 is the production title; see [`APR-DMA.md`](../../APR-DMA.md).
Control it with `prod.mjs`:

```powershell
node ops/apr-ppr/prod.mjs status    # active/default title, health, model, metrics, APR and space
node ops/apr-ppr/prod.mjs start     # start production from idle and auto-warm
node ops/apr-ppr/prod.mjs stop      # quiet window, normal apr-quit
node ops/apr-ppr/prod.mjs original  # switch to the original APR (PPSA99580)
node ops/apr-ppr/prod.mjs huihui    # switch to the Huihui APR (PPSA99581)
node ops/apr-ppr/prod.mjs warmup    # explicit one-request warmup on idle APR
node ops/apr-ppr/prod.mjs rollback  # idle-check, stop APR, launch G1 (PPSA99575)
node ops/apr-ppr/prod.mjs switch    # switch back to the production APR
```

Operational deltas: logs are `apr-app.log`/`apr-llama.log`, the quit signal is
`apr-quit`, and the arguments are packaged (read-only; a package rebuild is
needed to change them). `env.txt` plus optional `apr-tune.txt` still apply.
`settings.json` has `auto_load=false`, so start production with `prod.mjs
start` after a console reboot. Never run two titles at once (port 8081).
`original` and `huihui` select a running title without changing the boot default.
