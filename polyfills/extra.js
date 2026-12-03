/* tiny ES3-syntax polyfills for things es5-shim does not cover */
if (!Array.prototype.includes) {
  Array.prototype.includes = function (v) {
    for (var i = 0; i < this.length; i++) { if (this[i] === v || (v !== v && this[i] !== this[i])) return true; }
    return false;
  };
}
if (!String.prototype.includes) { String.prototype.includes = function (s, i) { return this.indexOf(s, i || 0) !== -1; }; }
if (!Object.assign) {
  Object.assign = function (t) {
    for (var i = 1; i < arguments.length; i++) { var s = arguments[i]; if (s != null) for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) t[k] = s[k]; }
    return t;
  };
}
/* Maple has no console: promise-polyfill's unhandled-rejection warning would throw a
   ReferenceError ("void 0 !== console" in its min build). Use `this`, not `window`: SM1.6 shell. */
if (typeof console === 'undefined') {
  this.console = { log: function () {}, warn: function () {}, error: function () {}, info: function () {} };
}

/* JSON.parse: json3 parses in pure JS. On the TV (TV 2026-12-03, 64 KB item JSON): json3 2235 ms, this
   162 ms, the same objects. json2's method: regexes check that the text is nothing but JSON, then the
   engine's own parser (eval) reads it. A reviver or a non-JSON text still goes to json3. Only when
   JSON.parse is not native (native is fast already). */
(function (g) {
  var J = g.JSON;
  if (!J || !J.parse || /\[native code\]/.test(String(J.parse))) return;
  var slow = J.parse;
  var rxEsc = /\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4})/g;
  var rxTok = /"[^"\\\n\r]*"|true|false|null|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?/g;
  var rxOpen = /(?:^|:|,)(?:\s*\[)+/g;
  var rxSafe = /^[\],:{}\s]*$/;
  var LS = String.fromCharCode(8232);
  var PS = String.fromCharCode(8233);
  function fastParse(t) {
    t = String(t);
    // JSON allows U+2028 / U+2029 in strings, JavaScript string literals do not
    if (t.indexOf(LS) >= 0) t = t.split(LS).join('\\' + 'u2028');
    if (t.indexOf(PS) >= 0) t = t.split(PS).join('\\' + 'u2029');
    if (rxSafe.test(t.replace(rxEsc, '@').replace(rxTok, ']').replace(rxOpen, ''))) return eval('(' + t + ')');
    return slow(t);
  }
  J.parse = function (text, reviver) {
    return reviver ? slow(text, reviver) : fastParse(text);
  };
})(this);
