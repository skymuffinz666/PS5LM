// Same foreground-user launch as ps5/app/launch_app.c, with a persistent result.
#include <stdint.h>
#include <stdio.h>

#ifndef TITLE_ID
#define TITLE_ID "PPSA99579"
#endif

typedef struct {
    uint32_t sz, user_id, app_opt;
    uint64_t crash_report;
    uint32_t check_flag;
} LncAppParam;
int sceUserServiceInitialize(void *);
int sceUserServiceGetForegroundUser(int *);
int sceLncUtilLaunchApp(const char *, const char **, LncAppParam *);

static void status(const char *stage, int rc) {
    FILE *f = fopen("/data/PS5LM/apr-" RUN_ID "-launch.txt", "a");
    if (f) {
        fprintf(f, "%s=%d (0x%08x)\n", stage, rc, (unsigned)rc);
        fclose(f);
    }
}

int main(void) {
    status("start", 0);
    status("init", sceUserServiceInitialize(NULL));
    int user = -1;
    int rc = sceUserServiceGetForegroundUser(&user);
    status("foreground", rc);
    if (rc != 0) return 1;
    LncAppParam p = { .sz = sizeof(p), .user_id = (uint32_t)user };
    rc = sceLncUtilLaunchApp(TITLE_ID, NULL, &p);
    status("launch", rc);
    return rc < 0;
}
