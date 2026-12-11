#!/usr/bin/env python3
# Patch llama-moe-cache.cpp: LLAMA_MOE_CACHE_STATS env -> log_stats also writes
# its lines to a plain-text file (bypasses the log callback, which is torn down
# before the cache destructor runs).
import sys

P = '/home/skylar/PS5LM/third_party/llama.cpp/src/llama-moe-cache.cpp'
src = open(P).read()
orig = src

def rep(old, new, n=1):
    global src
    c = src.count(old)
    assert c == n, f'anchor found {c}x (want {n}): {old[:70]!r}'
    src = src.replace(old, new, n)

# 1) include
rep('#include <cstdio>\n', '#include <cstdio>\n#include <cstdarg>\n')

# 2) member
rep('    FILE * trace = nullptr;\n',
    '    FILE * trace = nullptr;\n    FILE * stats_out = nullptr;\n')

# 3) helper before log_stats
rep('    void log_stats() const {\n',
    '''    void stats_printf(const char * fmt, ...) const {
        if (stats_out != nullptr) {
            va_list ap;
            va_start(ap, fmt);
            vfprintf(stats_out, fmt, ap);
            va_end(ap);
        }
    }

    void log_stats() const {
''')

# 4) constructor: open stats file next to the trace
rep('''            write_trace_header(split_sum);
        }
''',
    '''            write_trace_header(split_sum);
        }
        if (const char * spath = getenv("LLAMA_MOE_CACHE_STATS"); spath != nullptr && *spath != '\\0') {
            stats_out = fopen(spath, "w");
            if (stats_out == nullptr) {
                throw std::runtime_error(std::string("failed to open the MoE cache stats file ") + spath);
            }
        }
''')

# 5) log lambda: capture this + mirror
rep('''        auto log = [](const char * name, const stats & st) {
            const size_t n = st.hits + st.misses;
            if (n == 0) {
                return;
            }
            LLAMA_LOG_INFO("llama_moe_cache: %s: hits = %zu, misses = %zu (%zu on the CPU), hit rate = %.2f%%, uploaded = %.2f MiB\\n",
                name, st.hits, st.misses, st.cpu, 100.0*st.hits/n, st.bytes/1024.0/1024.0);
        };
''',
    '''        auto log = [this](const char * name, const stats & st) {
            const size_t n = st.hits + st.misses;
            if (n == 0) {
                return;
            }
            LLAMA_LOG_INFO("llama_moe_cache: %s: hits = %zu, misses = %zu (%zu on the CPU), hit rate = %.2f%%, uploaded = %.2f MiB\\n",
                name, st.hits, st.misses, st.cpu, 100.0*st.hits/n, st.bytes/1024.0/1024.0);
            stats_printf("llama_moe_cache: %s: hits = %zu, misses = %zu (%zu on the CPU), hit rate = %.2f%%, uploaded = %.2f MiB\\n",
                name, st.hits, st.misses, st.cpu, 100.0*st.hits/n, st.bytes/1024.0/1024.0);
        };
''')

# 6) large batches
rep('''            LLAMA_LOG_INFO("llama_moe_cache: large batches: %zu experts copied from the cache, %.2f MiB\\n", stats_copy.hits, stats_copy.bytes/1024.0/1024.0);
''',
    '''            LLAMA_LOG_INFO("llama_moe_cache: large batches: %zu experts copied from the cache, %.2f MiB\\n", stats_copy.hits, stats_copy.bytes/1024.0/1024.0);
            stats_printf("llama_moe_cache: large batches: %zu experts copied from the cache, %.2f MiB\\n", stats_copy.hits, stats_copy.bytes/1024.0/1024.0);
''')

# 7) shadow router (anchor: full call, unique format string)
rep('''            LLAMA_LOG_INFO("llama_moe_cache: shadow router (K=%d): eval_layers=%llu, miss_layers=%llu, full_cover=%llu (%.1f%%), miss_recall@K=%llu/%llu (%.1f%%), @4=%.1f%%, @8=%.1f%%, @24=%.1f%%, raw_top10_overlap=%.1f%%\\n",
                shadow_k,
                (unsigned long long) shadow_eval_layers,
                (unsigned long long) shadow_miss_layers,
                (unsigned long long) shadow_full_cover,
                shadow_miss_layers > 0 ? 100.0 * shadow_full_cover / shadow_miss_layers : 0.0,
                (unsigned long long) shadow_hit_k, (unsigned long long) shadow_miss_total,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_k / shadow_miss_total : 0.0,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_4 / shadow_miss_total : 0.0,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_8 / shadow_miss_total : 0.0,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_24 / shadow_miss_total : 0.0,
                shadow_all_total > 0 ? 100.0 * shadow_all_top10 / shadow_all_total : 0.0);
''',
    '''            LLAMA_LOG_INFO("llama_moe_cache: shadow router (K=%d): eval_layers=%llu, miss_layers=%llu, full_cover=%llu (%.1f%%), miss_recall@K=%llu/%llu (%.1f%%), @4=%.1f%%, @8=%.1f%%, @24=%.1f%%, raw_top10_overlap=%.1f%%\\n",
                shadow_k,
                (unsigned long long) shadow_eval_layers,
                (unsigned long long) shadow_miss_layers,
                (unsigned long long) shadow_full_cover,
                shadow_miss_layers > 0 ? 100.0 * shadow_full_cover / shadow_miss_layers : 0.0,
                (unsigned long long) shadow_hit_k, (unsigned long long) shadow_miss_total,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_k / shadow_miss_total : 0.0,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_4 / shadow_miss_total : 0.0,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_8 / shadow_miss_total : 0.0,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_24 / shadow_miss_total : 0.0,
                shadow_all_total > 0 ? 100.0 * shadow_all_top10 / shadow_all_total : 0.0);
            stats_printf("llama_moe_cache: shadow router (K=%d): eval_layers=%llu, miss_layers=%llu, full_cover=%llu (%.1f%%), miss_recall@K=%llu/%llu (%.1f%%), @4=%.1f%%, @8=%.1f%%, @24=%.1f%%, raw_top10_overlap=%.1f%%\\n",
                shadow_k,
                (unsigned long long) shadow_eval_layers,
                (unsigned long long) shadow_miss_layers,
                (unsigned long long) shadow_full_cover,
                shadow_miss_layers > 0 ? 100.0 * shadow_full_cover / shadow_miss_layers : 0.0,
                (unsigned long long) shadow_hit_k, (unsigned long long) shadow_miss_total,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_k / shadow_miss_total : 0.0,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_4 / shadow_miss_total : 0.0,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_8 / shadow_miss_total : 0.0,
                shadow_miss_total > 0 ? 100.0 * shadow_hit_24 / shadow_miss_total : 0.0,
                shadow_all_total > 0 ? 100.0 * shadow_all_top10 / shadow_all_total : 0.0);
''')

# 8) read from file
rep('''                stats_file.t_us > 0 ? stats_file.bytes/1024.0/1024.0/(stats_file.t_us/1e6) : 0.0);
''',
    '''                stats_file.t_us > 0 ? stats_file.bytes/1024.0/1024.0/(stats_file.t_us/1e6) : 0.0);
            stats_printf("llama_moe_cache: read from file: %zu calls, %zu ranges, %.2f MiB in %.2f ms (%.2f MiB/s)\\n",
                stats_file.calls, stats_file.ranges, stats_file.bytes/1024.0/1024.0, stats_file.t_us/1000.0,
                stats_file.t_us > 0 ? stats_file.bytes/1024.0/1024.0/(stats_file.t_us/1e6) : 0.0);
''')

# 9) PS5 APR (anchor: full call, unique format string)
rep('''                LLAMA_LOG_INFO("llama_moe_cache: PS5 APR: prefetch hits = %llu/%llu ranges (%.1f%%, %.2f/%.2f MiB), pf_wait = %.2f ms, sync_apr = %.2f ms (%.2f MiB/s)\\n",
                    (unsigned long long) hr, (unsigned long long) tot_r,
                    tot_r > 0 ? 100.0 * hr / tot_r : 0.0,
                    hb / 1048576.0, (hb + mb) / 1048576.0,
                    pw / 1000.0, su / 1000.0,
                    su > 0 ? (mb / 1048576.0) / (su / 1e6) : 0.0);
''',
    '''                LLAMA_LOG_INFO("llama_moe_cache: PS5 APR: prefetch hits = %llu/%llu ranges (%.1f%%, %.2f/%.2f MiB), pf_wait = %.2f ms, sync_apr = %.2f ms (%.2f MiB/s)\\n",
                    (unsigned long long) hr, (unsigned long long) tot_r,
                    tot_r > 0 ? 100.0 * hr / tot_r : 0.0,
                    hb / 1048576.0, (hb + mb) / 1048576.0,
                    pw / 1000.0, su / 1000.0,
                    su > 0 ? (mb / 1048576.0) / (su / 1e6) : 0.0);
                stats_printf("llama_moe_cache: PS5 APR: prefetch hits = %llu/%llu ranges (%.1f%%, %.2f/%.2f MiB), pf_wait = %.2f ms, sync_apr = %.2f ms (%.2f MiB/s)\\n",
                    (unsigned long long) hr, (unsigned long long) tot_r,
                    tot_r > 0 ? 100.0 * hr / tot_r : 0.0,
                    hb / 1048576.0, (hb + mb) / 1048576.0,
                    pw / 1000.0, su / 1000.0,
                    su > 0 ? (mb / 1048576.0) / (su / 1e6) : 0.0);
''')

# 10) destructor close
rep('''        if (trace != nullptr) {
            fclose(trace);
        }
''',
    '''        if (trace != nullptr) {
            fclose(trace);
        }
        if (stats_out != nullptr) {
            fclose(stats_out);
        }
''')

open(P, 'w').write(src)
print('patched OK,', len(orig), '->', len(src), 'chars')
