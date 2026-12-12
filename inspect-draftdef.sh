#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "=== --draft / draft-n-max default ==="
grep -nE '"--draft"|"--draft-max"|"--draft-n"|draft_max|n_max.*=|spec.*n_max' common/arg.cpp | head
echo "=== common.h draft params defaults ==="
grep -nE 'n_max|n_min|p_min' common/common.h | grep -i draft | head
grep -nB2 -A8 'struct common_params_speculative_draft' common/common.h | head -30
echo "=== draft-mtp: is n_max required or defaulted? ==="
grep -n 'draft' common/arg.cpp | grep -iE 'n_max|default|= [0-9]' | head
