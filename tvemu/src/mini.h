/* minimal libc declarations (no ARM sysroot headers available); ABI = glibc 2.5 ARM EABI */
#ifndef MINI_H
#define MINI_H
typedef unsigned int size_t; typedef int ssize_t; typedef long off_t; typedef long long off64_t;
typedef unsigned int uint32_t; typedef unsigned short uint16_t; typedef unsigned char uint8_t; typedef int int32_t;
typedef __builtin_va_list va_list;
#define va_start __builtin_va_start
#define va_end __builtin_va_end
#define va_arg __builtin_va_arg
#define NULL ((void*)0)
typedef struct _IO_FILE FILE;
extern FILE *stdout, *stderr, *stdin; int setvbuf(FILE*, char*, int, size_t);
int printf(const char*,...); int fprintf(FILE*,const char*,...); int snprintf(char*,size_t,const char*,...);
int vsnprintf(char*,size_t,const char*,va_list); int vfprintf(FILE*,const char*,va_list);
int fflush(FILE*); FILE*fopen(const char*,const char*); int fclose(FILE*); size_t fread(void*,size_t,size_t,FILE*);
size_t fwrite(const void*,size_t,size_t,FILE*); int fseek(FILE*,long,int); long ftell(FILE*); int fputs(const char*,FILE*);
void*malloc(size_t); void*calloc(size_t,size_t); void*realloc(void*,size_t); void free(void*);
void*memset(void*,int,size_t); void*memmove(void*,const void*,size_t); void*memcpy(void*,const void*,size_t); int memcmp(const void*,const void*,size_t);
size_t strlen(const char*); int strcmp(const char*,const char*); int strncmp(const char*,const char*,size_t);
char*strcpy(char*,const char*); char*strncpy(char*,const char*,size_t); char*strstr(const char*,const char*); char*strdup(const char*);
char*strchr(const char*,int); char*strrchr(const char*,int); char*getenv(const char*); int atoi(const char*);
unsigned long strtoul(const char*,char**,int);
void exit(int); void abort(void); int usleep(unsigned); unsigned sleep(unsigned);
int open(const char*,int,...); int close(int); ssize_t read(int,void*,size_t); ssize_t write(int,const void*,size_t);
int unlink(const char*); int mkdir(const char*,unsigned); int access(const char*,int);
long syscall(long,...); int*__errno_location(void);
#define errno (*__errno_location())
void*dlsym(void*,const char*); void*dlopen(const char*,int); char*dlerror(void);
#define RTLD_NEXT ((void*)-1l)
#define RTLD_DEFAULT ((void*)0)
#define RTLD_NOW 2
#define RTLD_GLOBAL 0x100
#define RTLD_LAZY 1
typedef unsigned long pthread_t; int pthread_create(pthread_t*,const void*,void*(*)(void*),void*);
typedef struct { int x[6]; } pthread_mutex_t;
#define PTHREAD_MUTEX_INITIALIZER {{0}}
struct timeval { long tv_sec, tv_usec; }; int gettimeofday(struct timeval*,void*);
#define O_RDONLY 0
#define O_WRONLY 1
#define O_RDWR 2
#define O_CREAT 0100
#define O_TRUNC 01000
#define O_APPEND 02000
#endif
