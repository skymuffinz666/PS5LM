# Repo cleanup pass — 2026-12-10 (@hermes)

What changed in `D:\AIProjects\PS5LM` and why. Commit history is the authority;
this doc is the map.

## Done

1. **Version control.** `git init` (branch `main`) + baseline commit of the whole
   working tree *as it was*, so every later change is a reviewable diff.
   - `.gitignore`: logs (`*.log`, `variant-logs/`), archives + extracted/deployed
     trees (`*.zip`, `ps5lm-app-v0.11.0/`, `deploy-159/`, `deploy-cd/`,
     `deploy-v0.11.1/`), `models/` (~26 GB, re-pullable). `.sha256` sidecars stay
     tracked so the ignored zips remain pinned. `backup-*/` dirs are deliberately
     tracked (small canonical args/env readbacks).
   - `.gitattributes`: `* text=auto` + binary marks, so CRLF/LF churn stops.
   - Repo-local identity is `skymuffinz666 <skymuffinz666@users.noreply.github.com>`
     — change with `git config user.name/user.email` if you want something else.
   - NOTE: this repo is the *working directory's* history. The fork/upstream repo
     lives separately in WSL (`~/PS5LM` in Ubuntu, remotes `fork`/upstream) —
     don't conflate the two; nothing here pushes anywhere by itself.

2. **Warmup wired into restart** (findings §14.3 owed item). `restart-app.ps1`
   now runs `warmup.js` as step 5 after the server is UP and the log is clean.
   Warmup failure warns but does not fail the restart (server is already up).

3. **Host centralization (start).** `config/ps5lm-config.ps1` is the single
   source of truth for `192.168.1.44` / ports 8888 / 8081. `restart-app.ps1`
   dot-sources it; `warmup.js` honors a `PS5LM_HOST` env override.
   **Remaining:** ~25 other `.ps1`/`.sh`/`.js` files still hardcode the IP —
   migrate them opportunistically (dot-source the config file / pass the env
   var); don't big-bang it, these scripts are battle-tested as-is.

4. **Bench JSONs subfoldered.** All 34 `bench-*.json` moved to `bench/`.
   Readers/writers updated in: `adopt-kv4.js`, `bench-159.js`, `bench-mtp.js`,
   `confirm-ub256.js`, `depth-bench.js`, `depth-proper.js`, `final-combo.js`,
   `proper-depth-driver.js`, `recover-cd.js`, `sprint-ngram-ub256.js`,
   `sprint-ub-nmax.js` (all `node --check` clean).

5. **GitHub-token boilerplate deduped.** Correction to the cleanup suggestion:
   the `publish*.ps1`/`push*.ps1` + `.sh` "pairs" are *not* duplicates — each
   `.ps1` fetches the PAT via `git credential fill` and writes it to
   `%TEMP%\ps5lm-ghtok.txt`, then the `.sh` side (WSL) consumes that file.
   The real duplication was the ~8-line credential block copy-pasted across
   9 `.ps1` files → extracted to `gh-token.ps1` (dot-source it; sets `$tok`,
   `$tokFile`, `$user`, exits 1 if no stored credential). All 9 updated,
   PowerShell parse-checked. The `.sh` contract (token temp file) is unchanged.

## Verification performed

- `git log` shows baseline + cleanup commits; `git status` clean afterwards.
- All touched `.js`: `node --check` pass. All touched `.ps1`: PowerShell
  parser pass; `config/ps5lm-config.ps1` dot-source verified.
- No `git credential fill` remains outside `gh-token.ps1`.

## Suggested next (not done here)

- Fold `probe-health.ps1` / `watch-server.ps1` onto `config/ps5lm-config.ps1`
  as the first migration batch (they're the most-rerun scripts).
- Decide whether `variant-logs/` summaries worth keeping get committed as CSVs
  instead of raw logs (currently ignored).
