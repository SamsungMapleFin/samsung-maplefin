/* hwshim.so - LD_PRELOAD for the Samsung C650 (SDP92 Valencia) exeDSP under qemu-arm user mode.
 * Fakes device nodes (/dev/sam/*, /dev/sdp_i2c*, /dev/ttyS*, /dev/mem, ...), logs every ioctl,
 * and backs /dev/mem mmaps with a sparse "physical memory" file so that the same physical
 * address always aliases the same bytes (host tools can then read the OSD planes from it).
 */
#include "mini.h"

#define MAXFD 1024
static char *fdname[MAXFD];
static int (*r_open)(const char*,int,...);
static int (*r_close)(int);
static int (*r_ioctl)(int,unsigned long,...);
static ssize_t (*r_read)(int,void*,size_t);
static ssize_t (*r_write)(int,const void*,size_t);
static int logfd = -1, physfd = -1;
static volatile int lk;
static void lock(void){ while(__sync_lock_test_and_set(&lk,1)) usleep(10);} static void unlock(void){ __sync_lock_release(&lk);}
static void install_crash(void);

#define __NR_mmap2 192
#define __NR_ftruncate64 194
#define __NR_open 5
#define __NR_write 4
#define __NR_gettid 224

static void init(void) {
  if (r_open) return;
  r_open = dlsym(RTLD_NEXT, "open"); r_close = dlsym(RTLD_NEXT, "close");
  r_ioctl = dlsym(RTLD_NEXT, "ioctl"); r_read = dlsym(RTLD_NEXT, "read"); r_write = dlsym(RTLD_NEXT, "write");
  const char *lp = getenv("HWSHIM_LOG"); if (!lp) lp = "/.out/hw.log";
  logfd = syscall(__NR_open, lp, O_WRONLY|O_CREAT|O_APPEND, 0644);
  if (!getenv("HWSHIM_NOCRASH")) install_crash();
}
static void L(const char *fmt, ...) {
  char b[1024]; va_list ap; va_start(ap, fmt);
  int n = snprintf(b, 32, "[%ld] ", syscall(__NR_gettid));
  n += vsnprintf(b+n, sizeof b - n, fmt, ap); va_end(ap);
  if (n > (int)sizeof b - 1) n = sizeof b - 1;
  syscall(__NR_write, logfd, b, n);
}
static int is_fake(const char *p) {
  static const char *pre[] = {"/dev/sam/", "/dev/sdp_i2c", "/dev/ttyS", "/dev/mem", "/dev/egd-pool",
    "/dev/bml", "/dev/stl", "/dev/srandom", "/dev/tfsr", "/dev/sda", "/dev/scsi", "/dev/fb", "/dev/input", "/dev/snd", "/dev/dsp", 0};
  if (!p) return 0;
  for (int i = 0; pre[i]; i++) if (!strncmp(p, pre[i], strlen(pre[i]))) return 1;
  return 0;
}
static int phys(void) {
  if (physfd < 0) {
    const char *pp = getenv("HWSHIM_PHYS"); if (!pp) pp = "/.state/physmem";
    physfd = syscall(__NR_open, pp, O_RDWR|O_CREAT|0400000, 0644);
    syscall(__NR_ftruncate64, physfd, 0, 0x0, 0x1); /* 4 GiB sparse (r1 pad, lo, hi) */
  }
  return physfd;
}
static int fake_open(const char *p) {
  int fd = r_open("/dev/null", O_RDWR);
  if (fd >= 0 && fd < MAXFD) { free(fdname[fd]); fdname[fd] = strdup(p); }
  L("OPEN %s -> fd %d (fake)\n", p, fd);
  return fd;
}
int open(const char *p, int fl, ...) {
  va_list ap; va_start(ap, fl); int mode = va_arg(ap, int); va_end(ap);
  init();
  if (p && strstr(p, "__mark")) L("JSMARK %s\n", strrchr(p, '/') ? strrchr(p, '/') + 1 : p);
  if (is_fake(p)) return fake_open(p);
  return r_open(p, fl, mode);
}
int open64(const char *p, int fl, ...) {
  va_list ap; va_start(ap, fl); int mode = va_arg(ap, int); va_end(ap);
  init();
  if (p && strstr(p, "__mark")) L("JSMARK %s\n", strrchr(p, '/') ? strrchr(p, '/') + 1 : p);
  if (is_fake(p)) return fake_open(p);
  return r_open(p, fl | 0400000, mode);
}
int close(int fd) {
  init();
  if (fd >= 0 && fd < MAXFD && fdname[fd]) { L("CLOSE %s fd %d\n", fdname[fd], fd); free(fdname[fd]); fdname[fd] = 0; }
  return r_close(fd);
}
static void hexd(char *o, const uint8_t *p, int n) {
  static const char hx[] = "0123456789abcdef";
  for (int i = 0; i < n; i++) { *o++ = hx[p[i]>>4]; *o++ = hx[p[i]&15]; if ((i&3)==3) *o++=' '; }
  *o = 0;
}
/* hook for per-device ioctl emulation; returns 1 if handled */
#include "hwdev.h"

int ioctl(int fd, unsigned long cmd, ...) {
  va_list ap; va_start(ap, cmd); void *arg = va_arg(ap, void*); va_end(ap);
  init();
  if (fd < 0 || fd >= MAXFD || !fdname[fd]) return r_ioctl(fd, cmd, arg);
  unsigned dir = cmd >> 30, sz = (cmd >> 16) & 0x3fff, typ = (cmd >> 8) & 0xff, nr = cmd & 0xff;
  char hb[3*256+8] = ""; int n = sz > 256 ? 256 : sz;
  if (!sz) n = 32; /* untyped ioctl: peek at 32 bytes behind the pointer */
  unsigned ua = (unsigned)arg;
  int ok = arg && ua > 0x10000 && ua < 0xff000000u;
  if (ok && n) hexd(hb, arg, n);
  int ret = 0;
  lock();
  int handled = dev_ioctl(fdname[fd], fd, cmd, arg, &ret);
  unlock();
  static unsigned short seen[1024];
  if (++seen[(fd * 131 + cmd) & 1023] > 30 && !getenv("HWSHIM_VERBOSE")) return ret; /* rate-limit repetitive ioctls */
  char ha[3*256+8] = "";
  if (ok && n && ((dir & 2) || !sz)) hexd(ha, arg, n);
  L("IOCTL %s cmd=%08lx [dir%u '%c' nr=%u sz=%u] arg=%08x in={%s}%s%s%s ret=%d%s\n", fdname[fd], cmd, dir,
    typ >= 32 && typ < 127 ? typ : '?', nr, sz, ua, hb, (dir&2)||!sz ? " out={" : "", ha, (dir&2)||!sz ? "}" : "", ret, handled ? " (emu)" : "");
  return ret;
}
ssize_t read(int fd, void *b, size_t n) {
  init();
  if (fd >= 0 && fd < MAXFD && fdname[fd]) { ssize_t r = dev_read(fdname[fd], fd, b, n); return r; }
  return r_read(fd, b, n);
}
ssize_t write(int fd, const void *b, size_t n) {
  init();
  if (fd >= 0 && fd < MAXFD && fdname[fd]) {
    char hb[3*64+8]; hexd(hb, b, n > 64 ? 64 : n);
    if (!strcmp(fdname[fd], "/dev/ttyS0")) micom_write(b, n);
    L("WRITE %s n=%u {%s}\n", fdname[fd], n, hb); return n;
  }
  return r_write(fd, b, n);
}
static void *do_mmap(void *a, size_t len, int prot, int fl, int fd, unsigned long long off) {
  init();
  if (fd >= 0 && fd < MAXFD && fdname[fd]) {
    void *r;
    if (!strcmp(fdname[fd], "/dev/mem") || !strncmp(fdname[fd], "/dev/egd", 8) || !strncmp(fdname[fd], "/dev/sam/", 9)) {
      unsigned long long base = off;
      if (strcmp(fdname[fd], "/dev/mem")) base = 0xC0000000ull + off; /* driver-specific windows: park high */
      r = (void*)syscall(__NR_mmap2, a, len, prot, (fl & ~0x3) | 1 /*SHARED*/, phys(), (unsigned)(base >> 12));
    } else r = (void*)syscall(__NR_mmap2, a, len, prot, (fl & ~0x3) | 0x22, -1, 0);
    L("MMAP %s off=%08llx len=%08x prot=%x flags=%x -> %p\n", fdname[fd], off, len, prot, fl, r);
    return r;
  }
  return (void*)syscall(__NR_mmap2, a, len, prot, fl, fd, (unsigned)(off >> 12));
}
void *mmap(void *a, size_t len, int prot, int fl, int fd, off_t off) { return do_mmap(a, len, prot, fl, fd, (unsigned)off); }
void *mmap64(void *a, size_t len, int prot, int fl, int fd, off64_t off) { return do_mmap(a, len, prot, fl, fd, off); }

/* ---- crash reporter: log PC/LR/regs + maps on SIGSEGV/SIGBUS/SIGILL ---- */
struct k_sigaction_ { void (*h)(int, void*, void*); unsigned long mask[32]; int flags; void (*rest)(void); };
int sigaction(int, const void*, void*);
static void crash(int sig, void *si, void *uc) {
  unsigned *r = (unsigned*)((char*)uc + 32);
  L("CRASH sig=%d pc=%08x lr=%08x sp=%08x fault=%08x\n", sig, r[15], r[14], r[13], r[17]);
  L("  r0=%08x r1=%08x r2=%08x r3=%08x r4=%08x r5=%08x r6=%08x r7=%08x r8=%08x r9=%08x r10=%08x fp=%08x ip=%08x\n",
    r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12]);
  unsigned *sp = (unsigned*)r[13];
  for (int i = 0; i < 64; i += 8) L("  sp+%02x: %08x %08x %08x %08x %08x %08x %08x %08x\n", i*4, sp[i],sp[i+1],sp[i+2],sp[i+3],sp[i+4],sp[i+5],sp[i+6],sp[i+7]);
  { char bt[1024]; int k = 0; k += snprintf(bt, 64, "  stack code ptrs:");
    for (int i = 0; i < 512 && k < 1000; i++) { unsigned v = sp[i]; if (v > 0x8000 && v < 0x3581000) k += snprintf(bt + k, 1024 - k, " %x", v); }
    L("%s\n", bt); }
  int fd = r_open("/proc/self/maps", O_RDONLY); char b[4096]; int n;
  int mf = syscall(__NR_open, "/.out/crash-maps.txt", O_WRONLY|O_CREAT|O_TRUNC, 0644);
  while ((n = r_read(fd, b, sizeof b)) > 0) syscall(__NR_write, mf, b, n);
  (void)si;
  if (syscall(__NR_gettid) != syscall(20) && !getenv("HWSHIM_CRASH_EXIT")) {
    L("  -> parking crashed worker thread forever (main thread continues)\n");
    for (;;) sleep(1000);
  }
  syscall(248 /*exit_group*/, 139);
}
static int (*r_sigaction)(int, const void*, void*);
static int fatal(int s) { return s == 11 || s == 7 || s == 4; }
static int my_sigaction(int s, const void *a, void *o) {
  if (!r_sigaction) r_sigaction = dlsym(RTLD_NEXT, "sigaction");
  if (a && fatal(s) && ((struct k_sigaction_*)a)->h != crash) { L("app sigaction(%d) ignored\n", s); return 0; }
  return r_sigaction(s, a, o);
}
void (*signal(int s, void (*h)(int)))(int) {
  static void *(*r_signal)(int, void*); if (!r_signal) r_signal = dlsym(RTLD_NEXT, "signal");
  if (fatal(s)) { L("app signal(%d) ignored\n", s); return 0; }
  return (void(*)(int))r_signal(s, h);
}
void (*__sysv_signal(int s, void (*h)(int)))(int) { return signal(s, h); }
static void install_crash(void) {
  struct k_sigaction_ sa; memset(&sa, 0, sizeof sa); sa.h = crash; sa.flags = 4;
  my_sigaction(11, &sa, 0); my_sigaction(7, &sa, 0); my_sigaction(4, &sa, 0);
  L("hwshim loaded\n");
}

/* ---- robustness: tolerate NULL mutexes (subsystems whose init never ran because the hardware is fake) ---- */
int pthread_mutex_lock(void *m) {
  static int (*r)(void*); if (!r) r = dlsym(RTLD_NEXT, "pthread_mutex_lock");
  if ((unsigned)m < 0x1000) { static int n; if (n++ < 20) L("NULL mutex lock (caller %p)\n", __builtin_return_address(0)); return 22; }
  return r(m);
}
int pthread_mutex_unlock(void *m) {
  static int (*r)(void*); if (!r) r = dlsym(RTLD_NEXT, "pthread_mutex_unlock");
  if ((unsigned)m < 0x1000) return 22;
  return r(m);
}

/* ---- sampler: HWSHIM_SAMPLE=<sec> logs the main thread's PC + stack code pointers periodically ---- */
static void sample_h(int sig, void *si, void *uc) {
  (void)sig; (void)si;
  unsigned *r = (unsigned*)((char*)uc + 32), *sp = (unsigned*)r[13];
  char bt[1100]; int k = snprintf(bt, 100, "SAMPLE main pc=%08x lr=%08x :", r[15], r[14]);
  for (int i = 0; i < 400 && k < 1000; i++) { unsigned v = sp[i]; if (v > 0x8000 && v < 0x3581000) k += snprintf(bt + k, 1100 - k, " %x", v); }
  L("%s\n", bt);
}
static void *sampler(void *a) {
  int sec = (int)a; long pid = syscall(20 /*getpid*/);
  for (;;) { sleep(sec); syscall(268 /*tgkill*/, pid, pid, 28); }
  return 0;
}
#include "appmode.h"
__attribute__((constructor)) static void app_ctor(void) {
  if (getenv("HWSHIM_APP")) { init(); appmode_setup(); }
}
__attribute__((constructor)) static void sample_ctor(void) {
  char *e = getenv("HWSHIM_SAMPLE"); if (!e) return;
  init();
  struct k_sigaction_ sa; memset(&sa, 0, sizeof sa); sa.h = sample_h; sa.flags = 4 | 0x10000000 /*RESTART*/;
  my_sigaction(28, &sa, 0);
  pthread_t t; pthread_create(&t, 0, sampler, (void*)atoi(e));
}
