/* per-device emulation; grows as we learn the protocol from hw.log + disassembly (see README) */
#define __NR_mmap2_ 192

/* ---- I2C (/dev/sdp_i2cN): Samsung "Chelsea" driver ----
 * ioctl 1 = write, 2 / 0x11 / 0x12 = read variants. arg -> struct:
 *  u8 chip; u8 mode; u16 khz; u16 ?; u16 pad; u32 len; u8 *subaddr; u8 *data; u8 sublen;
 * Model: every (bus, chip) is a 64 KiB register file persisted in /.state/i2c/<bus>-<chip>.bin;
 * reads return what was written (so write-verify loops pass), EEPROM (0xa0..) persists NVRAM. */
struct i2creq { uint8_t chip, mode; uint16_t khz, x, pad; uint32_t len; uint8_t *sub, *data; uint8_t sublen; };
static uint8_t *i2cmem[5][128];
static uint8_t *i2c_dev(int bus, int chip) {
  if (bus < 0 || bus > 4) bus = 0;
  chip = (chip >> 1) & 127;
  if (!i2cmem[bus][chip]) {
    char p[64]; snprintf(p, sizeof p, "/.state/i2c/%d-%02x.bin", bus, chip << 1);
    int fd = syscall(__NR_open, p, O_RDWR | O_CREAT, 0644);
    syscall(194 /*ftruncate64*/, fd, 0, 0x10000, 0);
    i2cmem[bus][chip] = (uint8_t*)syscall(__NR_mmap2_, 0, 0x10000, 3, 1 /*SHARED*/, fd, 0);
  }
  return i2cmem[bus][chip];
}
static int i2c_ioctl(const char *dev, unsigned long cmd, struct i2creq *r) {
  int bus = dev[12] - '0';
  uint8_t *m = i2c_dev(bus, r->chip);
  unsigned a = 0;
  for (int i = 0; i < r->sublen && i < 4 && r->sub; i++) a = (a << 8) | r->sub[i];
  if (cmd == 2) a = 0; /* plain read without sub-address */
  for (unsigned i = 0; i < r->len && r->data; i++) {
    if (cmd == 1) m[(a + i) & 0xffff] = r->data[i]; else r->data[i] = m[(a + i) & 0xffff];
  }
  return 0;
}

/* ---- GPIO (/dev/sam/gpio0): 0x4a SetOut, 0x4b GetIn, 0x4c ?; arg = { params*, int result } ---- */
static int dev_ioctl(const char *dev, int fd, unsigned long cmd, void *arg, int *ret) {
  (void)fd; *ret = 0;
  unsigned ua = (unsigned)arg; int ptr = ua > 0x10000 && ua < 0xff000000u;
  if (!strncmp(dev, "/dev/sdp_i2c", 12) && ptr && (cmd == 1 || cmd == 2 || cmd == 0x11 || cmd == 0x12)) {
    *ret = i2c_ioctl(dev, cmd, arg); return 1;
  }
  if (!strcmp(dev, "/dev/sam/gpio0") && ptr && cmd >= 0x4a && cmd <= 0x4c) { ((int*)arg)[1] = 0; return 1; }
  return 0;
}
/* ---- micom (/dev/ttyS0): frames are  ff ff CMD d0 d1 d2 d3 d4 SUM  (SUM = byte sum of CMD..d4).
 * The receive dispatcher (vtable slot 0x78 = SetAck(cmd, data)) treats any frame whose CMD equals the
 * sent one as its ACK, so we echo every frame back with zero data. */
static uint8_t micq[4096]; static volatile int micq_n;
static void micom_write(const uint8_t *b, size_t n) {
  if (n < 9 || b[0] != 0xff || b[1] != 0xff) return;
  uint8_t r[9] = {0xff, 0xff, b[2], 0, 0, 0, 0, 0, b[2]};
  lock(); if (micq_n + 9 <= (int)sizeof micq) { memcpy(micq + micq_n, r, 9); micq_n += 9; } unlock();
}
static ssize_t dev_read(const char *dev, int fd, void *b, size_t n) {
  (void)fd;
  if (!strcmp(dev, "/dev/ttyS0")) {
    for (int t = 0; t < 20 && !micq_n; t++) usleep(5000);
    lock(); int k = micq_n < (int)n ? micq_n : (int)n; memcpy(b, micq, k); memmove(micq, micq + k, micq_n - k); micq_n -= k; unlock();
    return k;
  }
  if (!strncmp(dev, "/dev/ttyS", 9)) { usleep(100000); return 0; }
  memset(b, 0, n); return n;
}
