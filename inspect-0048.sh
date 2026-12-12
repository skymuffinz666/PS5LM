#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "=== base struct virtual hooks region ==="
grep -n 'virtual bool get_state\|virtual void set_state\|can_defer_process\|virtual bool flush\|clear_deferred' common/speculative.cpp | head
echo "=== draft_mtp memcpy pending_h region ==="
grep -n 'std::memcpy(pending_h\[seq_id\].data(), data.data(), row_bytes);' common/speculative.cpp
echo "=== member declarations present (from applied hunks)? ==="
grep -n 'pending_h_dev_row\|last_h_dev_row\|deferred_verify\|pending_catchup\|deferred_h0_row' common/speculative.cpp | head -30
