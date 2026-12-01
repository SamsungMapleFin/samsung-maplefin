// Emulator stand-in for $MANAGER_WIDGET/Common/API/Plugin.js: same method names, calls are no-ops/logged.
if (this.Common == null) { this.Common = new Object(); } if (this.Common.API == null) { this.Common.API = new Object(); }
Common.API.Plugin = function () {
  var names = ['registKey', 'unregistKey', 'registFullWidgetKey', 'registIMEKey', 'SetBannerState', 'setOnScreenSaver', 'setOffScreenSaver',
    'setOnIdleEvent', 'setOffIdleEvent', 'registAllKey', 'unregistAllKey', 'registPartWidgetKey', 'setOnFullScreen', 'setOffFullScreen'];
  for (var i = 0; i < names.length; i++) this[names[i]] = (function (n) { return function () { return 1; }; })(names[i]);
};
alert("[emu] Plugin.js end: " + typeof Common.API.Widget + " " + typeof Common.API.Plugin);
