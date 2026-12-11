#!/usr/bin/env python3
# Patch 2: unconditional counter dump at the top of log_stats (into stats_out).
P = '/home/skylar/PS5LM/third_party/llama.cpp/src/llama-moe-cache.cpp'
src = open(P).read()

anchor = '''    void log_stats() const {
        auto log = [this](const char * name, const stats & st) {
'''
assert src.count(anchor) == 1, 'anchor not unique'

dump = '''    void log_stats() const {
        if (stats_out != nullptr) {
            stats_printf("llama_moe_cache: DUMP small(h=%zu m=%zu c=%zu b=%zu) large(h=%zu m=%zu c=%zu b=%zu) copy(h=%zu b=%zu) file(calls=%zu ranges=%zu bytes=%zu t_us=%lld) prof(n=%lld t_copy=%lld t_ids=%lld t_gap=%lld t_scan=%lld t_plan=%lld t_map=%lld t_read=%lld t_up=%lld fills=%lld) shadow(eval=%llu miss=%llu cover=%llu hitk=%llu misstot=%llu) stream=%d trace=%p stats_out=%p\\n",
                stats_small.hits, stats_small.misses, stats_small.cpu, stats_small.bytes,
                stats_large.hits, stats_large.misses, stats_large.cpu, stats_large.bytes,
                stats_copy.hits, stats_copy.bytes,
                stats_file.calls, stats_file.ranges, stats_file.bytes, (long long) stats_file.t_us,
                (long long) prof.n, (long long) prof.t_copy, (long long) prof.t_ids, (long long) prof.t_gap,
                (long long) prof.t_scan, (long long) prof.t_plan, (long long) prof.t_map, (long long) prof.t_read, (long long) prof.t_up, (long long) prof.fills,
                (unsigned long long) shadow_eval_layers, (unsigned long long) shadow_miss_layers,
                (unsigned long long) shadow_full_cover, (unsigned long long) shadow_hit_k, (unsigned long long) shadow_miss_total,
                (int) stream, (void *) trace, (void *) stats_out);
        }
        auto log = [this](const char * name, const stats & st) {
'''
src = src.replace(anchor, dump, 1)
open(P, 'w').write(src)
print('dump patch applied')
