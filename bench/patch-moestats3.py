#!/usr/bin/env python3
# Patch 3: fflush in stats_printf + mid-run log_stats() after the shadow-live line.
P = '/home/skylar/PS5LM/third_party/llama.cpp/src/llama-moe-cache.cpp'
src = open(P).read()

# 1) fflush after every stats write
a1 = '''            vfprintf(stats_out, fmt, ap);
            va_end(ap);
        }
    }'''
assert src.count(a1) == 1, 'stats_printf anchor not unique'
src = src.replace(a1, '''            vfprintf(stats_out, fmt, ap);
            va_end(ap);
            fflush(stats_out);
        }
    }''', 1)

# 2) mid-run log_stats() inside the shadow-live gate
a2 = '''                            shadow_all_total > 0 ? 100.0 * shadow_all_top10 / shadow_all_total : 0.0);
                    }
                }
                shadow_prev_il = -1;'''
assert src.count(a2) == 1, 'shadow-live anchor not unique'
src = src.replace(a2, '''                            shadow_all_total > 0 ? 100.0 * shadow_all_top10 / shadow_all_total : 0.0);
                        log_stats();
                    }
                }
                shadow_prev_il = -1;''', 1)

open(P, 'w').write(src)
print('patch 3 applied (fflush + mid-run log_stats)')
