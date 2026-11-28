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
