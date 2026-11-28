// minimal browser stubs for the SpiderMonkey 1.6 shell
var window = this; var self = this;
var __timers = [];
function setTimeout(fn, ms) { __timers.push({fn: fn, ms: ms || 0, seq: __timers.length}); return __timers.length; }
function clearTimeout(){}
function setInterval(){ return 0; }
function __drain() { var n = 0; while (__timers.length && n < 10000) { __timers.sort(function(a,b){return a.ms-b.ms || a.seq-b.seq}); var t = __timers.shift(); t.fn(); n++; } }
var document = { getElementById: function(){ return { appendChild: function(){}, getAttribute: function(){ return null; } }; }, createElement: function(){ return { style: {} }; }, readyState: 'complete', addEventListener: function(){} , documentElement: {}, head: {appendChild:function(){}}, getElementsByTagName:function(){return [];}};
var navigator = { userAgent: 'Maple 5.1' }; var location = { href: 'file:///index.html' };
function log(s) { print(s); }
