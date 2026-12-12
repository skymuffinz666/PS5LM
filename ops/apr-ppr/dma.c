// Exercise the same command ABI, memory types and priority as ps5_apr_engine.
#include "dma.h"
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

typedef struct {
    uint16_t type, flags;
    uint32_t offset, num, size;
    void *buffer;
    uint64_t map, sg;
} Command;
int sceKernelAprSubmitCommandBufferAndGetId(Command *, uint32_t, uint32_t *);
int sceKernelAprWaitCommandBuffer(uint32_t);
uint64_t sceKernelGetProcessTime(void);
size_t sceKernelGetDirectMemorySize(void);
int sceKernelAllocateDirectMemory(int64_t, int64_t, size_t, size_t, int, int64_t *);
int sceKernelMapDirectMemory(void **, size_t, int, int, int64_t, size_t);
int sceKernelReleaseDirectMemory(int64_t, size_t);
int sceAmprCommandBufferConstructor(Command *);
int sceAmprAprCommandBufferConstructor(Command *, uint64_t *, uint64_t *);
int sceAmprCommandBufferSetBuffer(Command *, void *, uint32_t);
int sceAmprCommandBufferReset(Command *);
int sceAmprAprCommandBufferReadFile(Command *, uint64_t *, uint64_t *, uint32_t, void *, uint64_t, uint64_t);

enum { ALIGN = 2 << 20, PIECE = 256 << 10, COUNT = 16, BATCH = PIECE * COUNT, THREADS = 4, ROUNDS = 16 };
static int fd;
static Command cb;
static unsigned char *reference, *staging, *dest;
static size_t offsets[COUNT];
static pthread_barrier_t start, done;
static int errors[THREADS], stop;

static int fail(const char *name, int rc) {
    char line[160];
    snprintf(line, sizeof(line), "failure=%s rc=%d errno=%d\n", name, rc, errno);
    record(line);
    return 0;
}
#define CHECK(call) do { int rc_ = (call); if (rc_ != 0) return fail(#call, rc_); } while (0)

static int allocate(size_t bytes, int type, void **ptr, int64_t *phys) {
    CHECK(sceKernelAllocateDirectMemory(0, sceKernelGetDirectMemorySize(), bytes, ALIGN, type, phys));
    CHECK(sceKernelMapDirectMemory(ptr, bytes, 0xf3, 0, *phys, ALIGN));
    if (!*ptr) return fail("map", -1);
    memset(*ptr, 0, bytes);
    return 1;
}

// Keep one fd and the same four workers throughout. The barriers publish
// offsets to the workers and their completed reads back to the benchmark.
static void *reader(void *arg) {
    int index = (int)(intptr_t)arg;
    for (;;) {
        pthread_barrier_wait(&start);
        if (stop) return NULL;
        errors[index] = 0;
        for (int i = index; i < COUNT; i += THREADS) {
            ssize_t n = pread(fd, dest + i * PIECE, PIECE, offsets[i]);
            if (n != PIECE) errors[index] = n < 0 ? errno : EIO;
        }
        pthread_barrier_wait(&done);
    }
}

static int test(uint32_t file_id, int count) {
    for (int round = -1; round < ROUNDS; ++round) {
        for (int i = 0; i < count; ++i)
            offsets[i] = ((i * 17 + (round + 1) * 11) % (DMA_FILE_SIZE / PIECE)) * PIECE;
        uint64_t dma = 0, copy = 0, posix = 0;
        for (int pass = 0; pass < 2; ++pass) {
            int apr = (pass == (round & 1));
            // Poison both destinations so a missed transfer cannot pass on stale bytes.
            memset(dest, 0xa5, count * PIECE);
            if (apr) {
                memset(staging, 0x5a, count * PIECE);
                uint32_t sid = UINT32_MAX;
                uint64_t t0 = sceKernelGetProcessTime();
                CHECK(sceAmprCommandBufferReset(&cb));
                for (int i = 0; i < count; ++i)
                    CHECK(sceAmprAprCommandBufferReadFile(&cb, &cb.map, &cb.sg, file_id,
                                                         staging + i * PIECE, PIECE, offsets[i]));
                CHECK(sceKernelAprSubmitCommandBufferAndGetId(&cb, 1, &sid));
                if (sid == UINT32_MAX) return fail("submit-id", -1);
                if (round < 0) record("submitted; waiting\n");
                CHECK(sceKernelAprWaitCommandBuffer(sid));
                uint64_t t1 = sceKernelGetProcessTime();
                memcpy(dest, staging, count * PIECE);
                dma = t1 - t0;
                copy = sceKernelGetProcessTime() - t1;
            } else {
                uint64_t t0 = sceKernelGetProcessTime();
                if (count == 1) {
                    if (pread(fd, dest, PIECE, offsets[0]) != PIECE) return fail("pread", -1);
                } else {
                    pthread_barrier_wait(&start);
                    pthread_barrier_wait(&done);
                    for (int i = 0; i < THREADS; ++i)
                        if (errors[i]) return fail("pread-pool", errors[i]);
                }
                posix = sceKernelGetProcessTime() - t0;
            }
            for (int i = 0; i < count; ++i)
                if (memcmp(dest + i * PIECE, reference + offsets[i], PIECE))
                    return fail(apr ? "dma-bytes" : "pread-bytes", i);
        }
        if (round < 0) {
            record("warmup bytes verified\n");
            continue;
        }
        char line[160];
        snprintf(line, sizeof(line), "sample n=%d round=%d dma_us=%llu copy_us=%llu pread_us=%llu\n",
                 count, round, (unsigned long long)dma, (unsigned long long)copy, (unsigned long long)posix);
        record(line);
    }
    return 1;
}

int run_dma(uint32_t file_id) {
    int64_t cmd_phys, data_phys;
    void *cmd = NULL, *data = NULL;
    const size_t bytes = DMA_FILE_SIZE + 2 * BATCH;
    record("allocating command and data buffers\n");
    if (!allocate(ALIGN, 3, &cmd, &cmd_phys) || !allocate(bytes, 0, &data, &data_phys)) return 0;
    reference = data;
    staging = reference + DMA_FILE_SIZE;
    dest = staging + BATCH;
    fd = open(DMA_PATH, O_RDONLY);
    if (fd < 0) return fail("open", -1);
    for (int i = 0; i < DMA_FILE_SIZE; i += PIECE)
        if (pread(fd, reference + i, PIECE, i) != PIECE) return fail("reference", -1);
    record("reference ready\n");
    CHECK(sceAmprCommandBufferConstructor(&cb));
    CHECK(sceAmprAprCommandBufferConstructor(&cb, &cb.map, &cb.sg));
    CHECK(sceAmprCommandBufferSetBuffer(&cb, cmd, 256 << 10));
    if (!test(file_id, 1)) return 0;
    pthread_t readers[THREADS];
    CHECK(pthread_barrier_init(&start, NULL, THREADS + 1));
    CHECK(pthread_barrier_init(&done, NULL, THREADS + 1));
    for (int i = 0; i < THREADS; ++i)
        CHECK(pthread_create(&readers[i], NULL, reader, (void *)(intptr_t)i));
    if (!test(file_id, COUNT)) return 0;
    stop = 1;
    pthread_barrier_wait(&start);
    for (int i = 0; i < THREADS; ++i) pthread_join(readers[i], NULL);
    pthread_barrier_destroy(&start);
    pthread_barrier_destroy(&done);
    close(fd);
    // Only release after successful completion of all submitted reads. On
    // error, the short-lived diagnostic exits and the OS reclaims the buffers.
    CHECK(munmap(data, bytes));
    CHECK(sceKernelReleaseDirectMemory(data_phys, bytes));
    CHECK(munmap(cmd, ALIGN));
    CHECK(sceKernelReleaseDirectMemory(cmd_phys, ALIGN));
    return 1;
}
