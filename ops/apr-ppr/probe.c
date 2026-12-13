// Standalone title: test PS5LM's APR file-id gate before loading any weights.
// No command buffer or waits: a successful lookup is not a DMA benchmark.
#include <errno.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include "dma.h"

int sceKernelAprResolveFilepathsToIds(const char **, uint32_t, uint32_t *, uint32_t *);
int sceKernelAprGetFileSize(uint32_t, uint64_t *);
int sceKernelUsleep(uint32_t);

#define REPORT "apr-" RUN_ID ".txt"
static FILE *logs[3];

void record(const char *line) {
    for (size_t i = 0; i < sizeof(logs) / sizeof(*logs); ++i) {
        if (logs[i]) {
            fputs(line, logs[i]);
            fflush(logs[i]);
        }
    }
}

static uint32_t check(const char *path, const char *marker) {
    struct stat st;
    errno = 0;
    int sr = stat(path, &st);
    int se = errno;
    int match = -1;
    if (marker) {
        char buf[64];
        FILE *f = fopen(path, "rb");
        size_t n = strlen(marker);
        match = f && n <= sizeof(buf) && fread(buf, 1, n, f) == n && memcmp(buf, marker, n) == 0;
        if (f) fclose(f);
    }

    uint32_t id = UINT32_MAX, bad = UINT32_MAX;
    errno = 0;
    int rc = sceKernelAprResolveFilepathsToIds(&path, 1, &id, &bad);
    int err = errno;
    uint64_t size = 0;
    int size_rc = -1, size_err = 0;
    if (rc == 0 && id != UINT32_MAX) {
        errno = 0;
        size_rc = sceKernelAprGetFileSize(id, &size);
        size_err = errno;
    }
    char line[512];
    snprintf(line, sizeof(line),
             "%s stat=%lld stat_errno=%d marker=%d rc=%d errno=%d id=%#x bad=%u size_rc=%d size_errno=%d apr_size=%llu\n",
             path, sr == 0 ? (long long)st.st_size : -1LL, se, match,
             rc, err, id, bad, size_rc, size_err, (unsigned long long)size);
    record(line);
    return sr == 0 && match == 1 && st.st_size == DMA_FILE_SIZE && rc == 0 &&
           size_rc == 0 && size == DMA_FILE_SIZE ? id : UINT32_MAX;
}

static atomic_int finished;
static uint32_t dma_id;
static void *worker(void *unused) {
    (void)unused;
    int ok = run_dma(dma_id);
    record(ok ? "DMA PASS\nEND\n" : "DMA FAIL\nEND\n");
    atomic_store(&finished, 1);
    return NULL;
}

int main(void) {
    // The manager can collect the sandbox copies while this title is alive.
    logs[0] = fopen("/download0/" REPORT, "w");
    logs[1] = fopen("/system_tmp/" REPORT, "w");
    logs[2] = fopen("/data/PS5LM/" REPORT, "w");
    record("APR " RUN_ID "\n");
    check("/app0/models/apr.bin", RUN_ID ":model");
    check("/app0/apr_v8_probe.bin", RUN_ID ":small");
    check("/app0/eboot.bin", NULL);
    check("/app0/sce_module/libc.prx", NULL);
    check("/app0/models/no_such_file.bin", NULL);
    check("/data/PS5LM/env.txt", NULL);
    check("/download0/" REPORT, NULL);
    dma_id = check(DMA_PATH, RUN_ID ":dma");
    pthread_t thread;
    if (dma_id == UINT32_MAX || pthread_create(&thread, NULL, worker, NULL)) {
        record("DMA SKIPPED\nEND\n");
    } else {
        // The wait API has no timeout. Keep it off the title's main thread.
        for (int i = 0; i < 200 && !atomic_load(&finished); ++i) sceKernelUsleep(100000);
        if (!atomic_load(&finished)) {
            record("DMA TIMEOUT\nEND\n");
            sceKernelUsleep(3000000);
            return 1; // Let title teardown reclaim any still-pending buffers.
        }
        pthread_join(thread, NULL);
    }
    for (size_t i = 0; i < sizeof(logs) / sizeof(*logs); ++i) {
        if (logs[i]) fclose(logs[i]);
    }
    // Bounded lifetime even when the manager cannot reach any report.
    for (int i = 0; i < 5; ++i) sceKernelUsleep(1000000);
    return 0;
}
