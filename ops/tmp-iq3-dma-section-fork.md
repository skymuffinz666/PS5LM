## IQ3 quant campaign: 2026-12-13 - verdict

- Same Huihui merge re-quantized one rung up (UD-IQ2_XXS -> UD-IQ3_XXS,
  pinned revision f7b1234e), built as PPSA99582 "PS5LM APR Uncensored IQ3"
  (run 3077b023c6bcef5b) with --moe-cache-mib trimmed 7168 -> 6656 to hold
  the 0.75 GiB pool floor against the +0.441 GiB resident growth. Shard 2
  is byte-identical to production, so the abliterated merge is preserved.
- Paired single-session gate apr-iq3-01 (seed 3662892709, evidence
  ../bench/apr-iq3-01.json): both arms ACTIVE 2/2, wave rc=0, no fallback,
  391/391 + tools + vision both arms; IQ3 pool free 0.91 GiB (the 6656
  trim validated the fit projection). Rates all regressed: prefill
  -30.6%, cold decode -26.6%, hot -20.4%, warm -17.3%, TTFT +18.5%
  (9894 -> 11723 ms). MoE thrash signature: cumulative pf_wait 9.4x,
  streamed expert volume 6.8x at similar hit rates - expert size against
  ~51% cache coverage dominates the cost.
- Quality at temperature 0: mixed, no clear gain. History recall hedged
  (worse); satire more direct (better); battery parity. Fails the
  adoption criterion (no rate regression + at least one improvement).
- Verdict: REJECT for production. PPSA99582 remains installed as a
  labeled option; switch with `node ops/apr-ppr/prod.mjs iq3`, restore
  with `prod.mjs huihui`. Production stays PPSA99581. Receipts:
  ../bench/apr-iq3-01.json and the six battery/screen files beside it.
