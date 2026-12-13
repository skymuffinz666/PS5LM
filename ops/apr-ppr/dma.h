#pragma once
#include <stdint.h>

#define DMA_PATH "/app0/models/dma.bin"
#define DMA_FILE_SIZE (16 * 1024 * 1024)

void record(const char *line);
int run_dma(uint32_t file_id);
