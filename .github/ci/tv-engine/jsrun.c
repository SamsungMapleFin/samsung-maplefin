/* jsrun - evaluate JS files in the TV's own SpiderMonkey ("JavaScript-C 1.6 pre-release 1 2006-04-04")
 * from /mtd_cmmlib/InfoLink/lib/libJs.so, under qemu-arm.  CLI mirrors the sm16 shell:
 *   jsrun [-f file.js | -e 'code' | file.js]...
 * Globals: print(...), load(file...), readFile(file), gc(), quit(code), version().
 * libJs.so needs these from its host (exeDSP): MEMManager_{Alloc,Calloc,Free,Realloc}, ji_GetTime{,zone}Offset.
 */
#include "mini.h"
typedef int JSBool; typedef unsigned int jsval; typedef unsigned int uintN;
typedef struct JSRuntime JSRuntime; typedef struct JSContext JSContext; typedef struct JSObject JSObject;
typedef struct JSString JSString; typedef struct JSFunction JSFunction;
typedef JSBool (*JSNative)(JSContext*, JSObject*, uintN, jsval*, jsval*);
typedef JSBool (*JSPropertyOp)(JSContext*, JSObject*, jsval, jsval*);
typedef struct { const char *filename; uintN lineno; const char *linebuf; const char *tokenptr; const void *uclinebuf, *uctokenptr; uintN flags, errorNumber; } JSErrorReport;
typedef struct JSClass {
  const char *name; unsigned flags;
  void *addProperty, *delProperty, *getProperty, *setProperty, *enumerate, *resolve, *convert, *finalize;
  void *getObjectOps, *checkAccess, *call, *construct, *xdrObject, *hasInstance, *mark, *reserveSlots;
} JSClass;
JSRuntime *JS_Init(unsigned); JSContext *JS_NewContext(JSRuntime*, size_t);
JSObject *JS_NewObject(JSContext*, JSClass*, JSObject*, JSObject*);
JSBool JS_InitStandardClasses(JSContext*, JSObject*);
JSFunction *JS_DefineFunction(JSContext*, JSObject*, const char*, JSNative, uintN, uintN);
JSBool JS_EvaluateScript(JSContext*, JSObject*, const char*, uintN, const char*, uintN, jsval*);
JSString *JS_ValueToString(JSContext*, jsval); char *JS_GetStringBytes(JSString*);
JSString *JS_NewStringCopyN(JSContext*, const char*, size_t);
void *JS_SetErrorReporter(JSContext*, void (*)(JSContext*, const char*, JSErrorReport*));
int JS_SetVersion(JSContext*, int); unsigned JS_SetOptions(JSContext*, unsigned);
JSBool JS_PropertyStub(JSContext*, JSObject*, jsval, jsval*); JSBool JS_EnumerateStub(JSContext*, JSObject*);
JSBool JS_ResolveStub(JSContext*, JSObject*, jsval); JSBool JS_ConvertStub(JSContext*, JSObject*, int, jsval*);
void JS_FinalizeStub(JSContext*, JSObject*); void JS_GC(JSContext*);
JSBool JS_IsExceptionPending(JSContext*); JSBool JS_ReportPendingException(JSContext*);
const char *JS_GetImplementationVersion(void);
#define JSVAL_VOID 0x80000001u
#define STRING_TO_JSVAL(s) ((jsval)(s) | 4)
#define JSCLASS_GLOBAL_FLAGS 0

/* --- host symbols libJs.so expects from exeDSP --- */
void *MEMManager_Alloc(size_t n) { return malloc(n); }
void *MEMManager_Calloc(size_t a, size_t b) { return calloc(a, b); }
void *MEMManager_Realloc(void *p, size_t n) { return realloc(p, n); }
void MEMManager_Free(void *p) { free(p); }
/* exact semantics unknown (local-time offsets for Date); 0 = UTC like a TV set to GMT */
long long ji_GetTimeOffset(void) { return 0; }
long long ji_GetTimezoneOffset(void) { return 0; }

static int failed;
static void reporter(JSContext *cx, const char *msg, JSErrorReport *r) {
  (void)cx;
  fprintf(stderr, "%s:%u: %s%s\n", r && r->filename ? r->filename : "<js>", r ? r->lineno : 0,
          r && (r->flags & 1) ? "warning: " : "", msg);
  if (r && r->linebuf) fprintf(stderr, "  %s\n", r->linebuf);
  if (!(r && (r->flags & 1))) failed = 1;
  fflush(stderr);
}
static char *slurp(const char *p, size_t *len) {
  FILE *f = fopen(p, "rb"); if (!f) return 0;
  fseek(f, 0, 2); long n = ftell(f); fseek(f, 0, 0);
  char *b = malloc(n + 1); b[fread(b, 1, n, f)] = 0; fclose(f); *len = n; return b;
}
static JSObject *glob;
static int run_src(JSContext *cx, const char *src, size_t n, const char *name) {
  jsval rv;
  if (!JS_EvaluateScript(cx, glob, src, n, name, 1, &rv)) {
    if (JS_IsExceptionPending(cx)) JS_ReportPendingException(cx);
    failed = 1; return 0;
  }
  return 1;
}
static int run_file(JSContext *cx, const char *p) {
  size_t n; char *s = slurp(p, &n);
  if (!s) { fprintf(stderr, "jsrun: cannot read %s\n", p); failed = 1; return 0; }
  int r = run_src(cx, s, n, p); free(s); return r;
}
static JSBool js_print(JSContext *cx, JSObject *o, uintN argc, jsval *argv, jsval *rv) {
  (void)o;
  for (uintN i = 0; i < argc; i++) { JSString *s = JS_ValueToString(cx, argv[i]); if (!s) return 0; printf("%s%s", i ? " " : "", JS_GetStringBytes(s)); }
  printf("\n"); fflush(stdout); *rv = JSVAL_VOID; return 1;
}
static JSBool js_load(JSContext *cx, JSObject *o, uintN argc, jsval *argv, jsval *rv) {
  (void)o;
  for (uintN i = 0; i < argc; i++) { JSString *s = JS_ValueToString(cx, argv[i]); if (!s || !run_file(cx, JS_GetStringBytes(s))) return 0; }
  *rv = JSVAL_VOID; return 1;
}
static JSBool js_readFile(JSContext *cx, JSObject *o, uintN argc, jsval *argv, jsval *rv) {
  (void)o; size_t n; if (argc < 1) return 0;
  char *b = slurp(JS_GetStringBytes(JS_ValueToString(cx, argv[0])), &n);
  if (!b) { *rv = JSVAL_VOID; return 1; }
  *rv = STRING_TO_JSVAL(JS_NewStringCopyN(cx, b, n)); free(b); return 1;
}
static JSBool js_gc(JSContext *cx, JSObject *o, uintN argc, jsval *argv, jsval *rv) { (void)o;(void)argc;(void)argv; JS_GC(cx); *rv = JSVAL_VOID; return 1; }
static JSBool js_quit(JSContext *cx, JSObject *o, uintN argc, jsval *argv, jsval *rv) {
  (void)cx;(void)o;(void)rv; fflush(stdout); exit(argc ? (int)((int)argv[0] >> 1) : 0); return 0;
}
static JSClass global_class = { "global", JSCLASS_GLOBAL_FLAGS,
  JS_PropertyStub, JS_PropertyStub, JS_PropertyStub, JS_PropertyStub, JS_EnumerateStub, JS_ResolveStub, JS_ConvertStub, JS_FinalizeStub,
  0,0,0,0,0,0,0,0 };

int main(int argc, char **argv) {
  JSRuntime *rt = JS_Init(64u << 20);
  JSContext *cx = JS_NewContext(rt, 8192);
  JS_SetErrorReporter(cx, reporter);
  glob = JS_NewObject(cx, &global_class, 0, 0);
  JS_InitStandardClasses(cx, glob);
  JS_DefineFunction(cx, glob, "print", js_print, 0, 0);
  JS_DefineFunction(cx, glob, "load", js_load, 1, 0);
  JS_DefineFunction(cx, glob, "readFile", js_readFile, 1, 0);
  JS_DefineFunction(cx, glob, "gc", js_gc, 0, 0);
  JS_DefineFunction(cx, glob, "quit", js_quit, 0, 0);
  for (int i = 1; i < argc; i++) {
    if (!strcmp(argv[i], "-f") && i + 1 < argc) { if (!run_file(cx, argv[++i])) break; }
    else if (!strcmp(argv[i], "-e") && i + 1 < argc) { const char *c = argv[++i]; if (!run_src(cx, c, strlen(c), "-e")) break; }
    else if (!run_file(cx, argv[i])) break;
  }
  fflush(stdout);
  return failed ? 3 : 0;
}
