#!/bin/bash
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo '=== env knobs (getenv) ==='
grep -rhoE 'getenv\("[A-Z0-9_]+"\)' src common include 2>/dev/null | sort -u
echo '=== moe/stream/cache params ==='
grep -rnE '"--(moe|spec-ngram|spec-draft|ctxcp|cram)[a-z-]*"' common/arg.cpp src/llama.cpp 2>/dev/null | head -30
echo '=== ngram-mod knobs ==='
grep -rnE 'ngram.mod|ngram_mod|spec-ngram' common/arg.cpp 2>/dev/null | head -20
