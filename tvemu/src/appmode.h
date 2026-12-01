/* ---- APP MODE (HWSHIM_APP=<url>): skip the whole TV boot, bring up only Shadow (GUI toolkit) + Maple ----
 * exeDSP's real main() runs its prologue (PCList::Create), then calls the TV app main at 0x37144; we patch
 * that function to jump to emu_app_main().  The OSD "hardware" is replaced at the SPCScreen porting layer:
 *   s_GetScreen table (0x3c1a77c, 4 x 28-byte entries {?, u16 w @4, u16 h @8, pitch @0xc, buf @0x10, ...})
 *   is pre-filled with 960x540 ARGB8888 buffers (file-backed: /.out/screenN.bgra, readable live from the host);
 *   s_UpdateScreen -> emu_update (marks dirty; a dumper thread snapshots frames to /.out/screens/);
 *   SPCScreen::CreateImage/DestroyImage -> malloc'ed software surfaces. */
#define A_APPMAIN       0x00037144
#define A_SHADOW_INIT   0x00ffae30
#define A_SCREEN_TAB    0x03c1a77c
#define A_S_UPDATE      0x0106aac4
#define A_CREATEIMAGE   0x01067a98
#define A_DESTROYIMAGE  0x0106991c
#define A_IMG_LOCK      0x01065988
#define A_IMG_UNLOCK    0x01065994
#define A_DBG_INIT1     0x0017140c
#define A_DBG_INIT2     0x000410f0
#define SCR_W 960
#define SCR_H 540
int mprotect(void*, size_t, int);

static void patch_jump(unsigned addr, void *fn) {
  unsigned pg = addr & ~0xfffu;
  mprotect((void*)pg, 0x2000, 7);
  unsigned *p = (unsigned*)addr;
  p[0] = 0xe51ff004;            /* ldr pc, [pc, #-4] */
  p[1] = (unsigned)fn;
  __builtin___clear_cache((char*)p, (char*)(p + 2));
  mprotect((void*)pg, 0x2000, 5);
  L("PATCH %08x -> %p\n", addr, fn);
}

static void patch_word(unsigned addr, unsigned w) {
  unsigned pg = addr & ~0xfffu;
  mprotect((void*)pg, 0x2000, 7);
  *(unsigned*)addr = w; __builtin___clear_cache((char*)addr, (char*)addr + 4);
  mprotect((void*)pg, 0x2000, 5);
}
#define A_FASTBOOT_INIT_CALL 0x00a0611c  /* CFastBootBase ctor (static init!): "mov lr,pc; ldr pc,[r3,#8]" = CFastBoot::Initialize -> whole TV boot */
static uint8_t *scr_buf[4];
static volatile int scr_dirty[4]; static volatile unsigned scr_seq;
static uint8_t *map_out_file(const char *path, size_t n) {
  int fd = syscall(__NR_open, path, O_RDWR | O_CREAT | O_TRUNC, 0644);
  syscall(194, fd, 0, n, 0);
  return (uint8_t*)syscall(__NR_mmap2, 0, n, 3, 1, fd, 0);
}
/* per-screen resolutions from the firmware's own tables (0x37b0524/0x37b0510): OSD 960x540, 2x 720x576, 1280x720 */
static const int scr_w[4] = {960, 720, 960, 1280}, scr_h[4] = {540, 576, 540, 720};  /* screen 2 (Maple app plane) forced to 960x540 */
static void screens_init(void) {
  for (int i = 0; i < 4; i++) {
    char p[64]; snprintf(p, sizeof p, "/.out/screen%d.bgra", i);
    scr_buf[i] = map_out_file(p, scr_w[i] * scr_h[i] * 4);
    uint8_t *e = (uint8_t*)A_SCREEN_TAB + 28 * i;   /* layout as filled by s_GetScreen's own init path */
    *(int*)(e + 0) = i; *(int*)(e + 4) = scr_w[i]; *(int*)(e + 8) = scr_h[i];
    *(int*)(e + 0xc) = scr_w[i];                     /* pitch in pixels */
    *(uint8_t**)(e + 0x10) = scr_buf[i]; *(uint8_t*)(e + 0x14) = 1; *(int*)(e + 0x18) = i;
  }
}
/* research knobs: HWSHIM_UPDLOG=1 logs every screen update with a ms timestamp ("UPD <ms> s x,y wxh");
 * HWSHIM_FRAME_MS=<n> snapshots the app plane every n ms, quiet or not (frame file names carry the ms) */
static int upd_log = -1, frame_ms = -1;
static unsigned long emu_ms(void) { struct timeval tv; gettimeofday(&tv, 0); return (unsigned long)(tv.tv_sec % 1000000) * 1000UL + tv.tv_usec / 1000; } /* ms mod 1e9 (32-bit) */
static int emu_update(int s, int x, int y, int w, int h) {
  static int n;
  if (upd_log < 0) upd_log = getenv("HWSHIM_UPDLOG") ? 1 : 0;
  if (upd_log) L("UPD %lu %d %d,%d %dx%d\n", emu_ms(), s, x, y, w, h);
  else if (n++ < 50) L("s_UpdateScreen(%d, %d,%d %dx%d)\n", s, x, y, w, h);
  if (s >= 0 && s < 4) { scr_dirty[s] = 1; scr_seq++; }
  return 1;
}
static int emu_createimage(int w, int h, uint8_t *img) {
  if (!img || w <= 0 || h <= 0) return 0;
  memset(img, 0, 204);
  uint8_t *buf = calloc(w * h, 4);
  if (!buf) return 0;
  *(int*)(img + 0) = 1; *(int*)(img + 4) = w; *(int*)(img + 8) = h; *(int*)(img + 0xc) = w * 4;
  *(uint16_t*)(img + 16) = 1; *(uint16_t*)(img + 18) = 32;
  *(uint8_t**)(img + 0xb0) = buf; *(uint8_t**)(img + 0xb4) = buf;
  *(void**)(img + 0xc0) = buf;  /* non-NULL "HW handle" */
  *(unsigned*)(img + 0xc4) = A_IMG_LOCK; *(unsigned*)(img + 0xc8) = A_IMG_UNLOCK;
  return 1;
}
static int emu_destroyimage(uint8_t *img) {
  if (!img || !*(void**)(img + 0xb4)) return 0;
  free(*(void**)(img + 0xb4)); *(void**)(img + 0xb4) = 0; *(void**)(img + 0xc0) = 0; *(void**)(img + 0xb0) = 0;
  return 1;
}
/* dumper: snapshot a dirty screen once it has been quiet for 250 ms -> /.out/screens/NNNNN-sS.bgra;
 * a screen that keeps repainting (image loads, focus animation) is snapshot anyway after ~1 s */
static void mem_probe(void) {  /* Maple memory accounting: libCore gulImageMemUsage, libSui gulTotalMemUsage / gulMaxMemoryLimit */
  static unsigned *img, *tot, *max; static unsigned li = 1, lt = 1, lm = 1;
  if (!img) { img = dlsym(RTLD_DEFAULT, "gulImageMemUsage"); tot = dlsym(RTLD_DEFAULT, "gulTotalMemUsage"); max = dlsym(RTLD_DEFAULT, "gulMaxMemoryLimit"); }
  if (!img || !tot || !max) return;
  if (*img != li || *tot != lt || *max != lm) { li = *img; lt = *tot; lm = *max; L("MAPLEMEM image=%u total=%u max=%u\n", li, lt, lm); }
}
static void *dumper(void *a) {
  (void)a; unsigned last = 0; int frame = 0, busy = 0;
  syscall(39 /*mkdir*/, "/.out/screens", 0755);
  if (frame_ms < 0) { const char *f = getenv("HWSHIM_FRAME_MS"); frame_ms = f ? atoi(f) : 0; }
  while (frame_ms > 0) {  /* research mode: fixed-rate snapshots of the app plane (screen 2) */
    usleep(frame_ms * 1000);
    unsigned s0 = scr_seq; if (s0 == last) continue;
    last = s0;
    char p[96]; snprintf(p, sizeof p, "/.out/screens/%05d-s2-%dx%d.bgra.tmp", frame, scr_w[2], scr_h[2]);
    int fd = syscall(__NR_open, p, O_WRONLY | O_CREAT | O_TRUNC, 0644);
    syscall(__NR_write, fd, scr_buf[2], scr_w[2] * scr_h[2] * 4); r_close(fd);
    char q[96]; snprintf(q, sizeof q, "/.out/screens/%05d-s2-%dx%d.bgra", frame, scr_w[2], scr_h[2]);
    syscall(38 /*rename*/, p, q);
    L("FRAME %s at %lu\n", q, emu_ms()); frame++;
  }
  for (;;) {
    usleep(250000);
    mem_probe();
    unsigned s0 = scr_seq; if (s0 == last) continue;
    usleep(250000); if (scr_seq != s0 && ++busy < 4) continue;     /* still drawing */
    busy = 0;
    last = scr_seq;
    for (int i = 0; i < 4; i++) if (scr_dirty[i]) {
      scr_dirty[i] = 0;
      char p[96]; snprintf(p, sizeof p, "/.out/screens/%05d-s%d-%dx%d.bgra.tmp", frame, i, scr_w[i], scr_h[i]);
      int fd = syscall(__NR_open, p, O_WRONLY | O_CREAT | O_TRUNC, 0644);
      syscall(__NR_write, fd, scr_buf[i], scr_w[i] * scr_h[i] * 4); r_close(fd);
      char q[96]; snprintf(q, sizeof q, "/.out/screens/%05d-s%d-%dx%d.bgra", frame, i, scr_w[i], scr_h[i]);
      syscall(38 /*rename*/, p, q);
      L("FRAME %s\n", q); frame++;
    }
  }
  return 0;
}

/* "null device": an object whose every virtual method returns 0. The TV boot normally fills the SDAL device
 * registry at 0x384a1c0 (TDBuilder's TDa* objects); code such as CCDebug init calls into it, so empty slots get this. */
#define A_DEVREG 0x0384a1c0
static int null_method(void) { static int n; if (n++ < 30) L("null-device method called from %p\n", __builtin_return_address(0)); return 0; }
static void *null_vtbl[1024];
static void *null_obj[1024];
static void fill_devreg(void) {
  for (int i = 0; i < 1024; i++) null_vtbl[i] = (void*)null_method;
  null_obj[0] = null_vtbl;
  int n = 0;
  for (unsigned off = 0x10; off < 0x200; off += 4) {
    void **slot = (void**)(A_DEVREG + off);
    if (!*slot) { *slot = null_obj; n++; }
  }
  L("device registry: %d empty slots -> null device\n", n);
  /* HWSHIM_PLAYER=1 (research): globals the TV boot fills and the native player needs, as null devices */
  if (getenv("HWSHIM_PLAYER")) {
    static const unsigned g[] = { 0x038507a0 /* model/panel info (CPlatformInterface::GetPanelSize -> 0x2dd778) */ };
    for (unsigned i = 0; i < sizeof g / sizeof g[0]; i++) if (!*(void**)g[i]) { *(void**)g[i] = null_obj; L("player global %08x -> null device\n", g[i]); }
    /* TDBuilder's device table (TDi* getters at 0x2dcfcc.. read 0x3850824 + 0x48..): empty slots -> null device */
    int m = 0;
    for (unsigned off = 0x0; off < 0x200; off += 4) { void **slot = (void**)(0x03850824 + off); if (!*slot) { *slot = null_obj; m++; } }
    L("TDBuilder table 03850824: %d empty slots -> null device\n", m);
  }
}
/* ---- key injection: lines "KEY [type]" appended to /.out/keys.txt -> SysV msg to Shadow's SPCInput thread ----
 * queue = msgget(ftok("/", 'S')), msg = {long mtype; int type; int code; int flags}; type -7/-6 = remote key
 * (Shadow event 12/11, remote flag), -4/-3 = keyboard key. Codes = Samsung remote codes (remoconfig.info). */
int ftok(const char*, int); int msgget(int, int); int msgsnd(int, const void*, size_t, int);
static const struct { const char *n; int c; } keymap[] = {
  {"ENTER", 0}, {"UP", 2}, {"DOWN", 3}, {"LEFT", 4}, {"RIGHT", 5}, {"RETURN", 88}, {"EXIT", 45}, {"MENU", 1}, {"INFO", 31},
  {"RED", 108}, {"GREEN", 20}, {"YELLOW", 21}, {"BLUE", 22}, {"PLAY", 71}, {"PAUSE", 74}, {"STOP", 70}, {"FF", 72}, {"RW", 69},
  {"TOOLS", 75}, {"0", 17}, {"1", 101}, {"2", 98}, {"3", 6}, {"4", 8}, {"5", 9}, {"6", 10}, {"7", 12}, {"8", 13}, {"9", 14},
  {"VOLUP", 7}, {"VOLDOWN", 11}, {"MUTE", 15}, {"CHUP", 18}, {"CHDOWN", 16}, {0, 0}};
static int key_field = 2;  /* msg field carrying the key code: c (-> PTEvent+16); 1 = b, 3 = both */
static void send_raw(int type, int b, int c) {
  static int q = -1;
  if (q < 0) q = msgget(ftok("/", 'S'), 0);
  struct { long t; int a, b, c; } m = {1, type, b, c};
  int r = msgsnd(q, &m, 12, 0);
  L("KEY raw type=%d b=%d c=%d -> r=%d\n", type, b, c, r);
}
static void send_key(int type, int code) {
  static int q = -1;
  if (q < 0) q = msgget(ftok("/", 'S'), 0);
  struct { long t; int a, b, c; } m = {1, type, (key_field & 1) ? code : 0, (key_field & 2) ? code : 0};
  int r = msgsnd(q, &m, 12, 0);
  L("KEY type=%d code=%d -> msgsnd q=%d r=%d\n", type, code, q, r);
}
static void *key_thread(void *a) {
  (void)a; long off = 0; char buf[4096]; char line[128]; int ln = 0;
  for (;;) {
    usleep(50000);
    int fd = r_open("/.out/keys.txt", O_RDONLY);
    if (fd < 0) continue;
    struct { long x; } dummy; (void)dummy;
    syscall(19 /*lseek*/, fd, off, 0);
    int n = r_read(fd, buf, sizeof buf); r_close(fd);
    if (n <= 0) continue;
    off += n;
    for (int i = 0; i < n; i++) {
      if (buf[i] != '\n') { if (ln < 127) line[ln++] = buf[i]; continue; }
      line[ln] = 0; ln = 0;
      if (!strncmp(line, "RAW ", 4)) { int a = atoi(line + 4); char *p2 = strchr(line + 4, ' '); int b = p2 ? atoi(p2 + 1) : 0;
        char *p3 = p2 ? strchr(p2 + 1, ' ') : 0; int c = p3 ? atoi(p3 + 1) : 0; send_raw(a, b, c); continue; }
      if (!strncmp(line, "FIELD ", 6)) { key_field = atoi(line + 6); L("KEY field=%d\n", key_field); continue; }
      char *sp = strchr(line, ' '); int down = -7, up = -6;
      if (sp) { *sp = 0; if (!strcmp(sp + 1, "kbd")) { down = -4; up = -3; } }
      int code = -1;
      for (int k = 0; keymap[k].n; k++) if (!strcmp(keymap[k].n, line)) code = keymap[k].c;
      if (code < 0 && line[0] >= '0' && line[0] <= '9' && line[1]) code = atoi(line);   /* raw numeric code */
      if (code < 0) { L("KEY unknown '%s'\n", line); continue; }
      send_key(down, code); usleep(80000); send_key(up, code);
    }
  }
  return 0;
}
typedef void *(*fn_v)(void);
static void *sym(const char *n) { void *p = dlsym(RTLD_DEFAULT, n); if (!p) L("dlsym %s failed: %s\n", n, dlerror()); return p; }
static int jslog_fd = -1;
static void jslog(const char *kind, const char *m) {
  if (jslog_fd < 0) jslog_fd = syscall(__NR_open, "/.out/js.log", O_WRONLY | O_CREAT | O_TRUNC, 0644);
  char b[2048]; int n = snprintf(b, sizeof b, "%s %s\n", kind, m ? m : ""); if (n > (int)sizeof b - 1) n = sizeof b - 1;
  syscall(__NR_write, jslog_fd, b, n);
  L("%s %.300s\n", kind, m ? m : "");
}
static void alert_cb(char *m) { jslog("ALERT", m); }
static void jserr_cb(char *m) { jslog("JSERROR", m); }
static void err_cb(char *s, int c) { L("Maple error status: %s (%d)\n", s ? s : "", c); }

static int emu_app_main(void) {
  L("emu_app_main: TV boot skipped\n");
  /* helper threads are started here, not in the constructor (pthread_create before libpthread init crashes) */
  pthread_t t; pthread_create(&t, 0, dumper, 0);
  { int fd = syscall(__NR_open, "/.out/keys.txt", O_WRONLY | O_CREAT | O_TRUNC, 0666); r_close(fd); }
  pthread_t t2; pthread_create(&t2, 0, key_thread, 0);
  if (getenv("HWSHIM_DBGINIT")) ((void (*)(int, int))A_DBG_INIT1)(-1, -1);
  int ok = ((int (*)(void))A_SHADOW_INIT)();
  L("Shadow init -> %d\n", ok);
  if (!getenv("HWSHIM_NO_NULLDEV")) fill_devreg();
  const char *url = getenv("HWSHIM_APP");
  void *eng = ((fn_v)sym("_ZN18CApplicationEngine20getApplicationEngineEv"))();
  L("ApplicationEngine %p\n", eng);
  ((void (*)(void*, void*))sym("_ZN18CApplicationEngine18setJSAlertCallbackEPFvPcE"))(eng, alert_cb);
  ((void (*)(void*, void*))sym("_ZN18CApplicationEngine21setJSErrorMsgCallbackEPFvPcE"))(eng, jserr_cb);
  void *app = ((void *(*)(void*, const char*, const char*))sym("_ZN18CApplicationEngine17createApplicationEPKcS1_"))(eng,
      getenv("HWSHIM_APPNAME") ? getenv("HWSHIM_APPNAME") : "RUIBrowser",
      getenv("HWSHIM_APPCONF") ? getenv("HWSHIM_APPCONF") : "/mtd_cmmlib/RUIC/");
  L("createApplication -> %p\n", app);
  if (!app) for (;;) sleep(1000);
  ((void (*)(void*, void*))sym("_ZN12CApplication22setErrorStatusCallbackEPFvPciE"))(app, err_cb);
  ((int (*)(void*, const char*))sym("_ZN12CApplication8loadPageEPc"))(app, url);
  L("loadPage(%s) done\n", url);
  ((void (*)(void*))sym("_ZN12CApplication4showEv"))(app);
  ((void (*)(void*))sym("_ZN12CApplication5focusEv"))(app);
  L("show+focus done\n");
  for (;;) sleep(1000);
  return 0;
}
static void appmode_setup(void) {
  if (getenv("HWSHIM_LINEBUF")) setvbuf(stdout, 0, 1 /* _IOLBF */, 0);  /* firmware logs survive a SIGKILL */
  screens_init();
  patch_word(A_FASTBOOT_INIT_CALL, 0xe1a00000); patch_word(A_FASTBOOT_INIT_CALL + 4, 0xe1a00000); /* nop nop */
  patch_jump(A_APPMAIN, emu_app_main);
  patch_jump(A_S_UPDATE, emu_update);
  patch_jump(A_CREATEIMAGE, emu_createimage);
  patch_jump(A_DESTROYIMAGE, emu_destroyimage);

}
