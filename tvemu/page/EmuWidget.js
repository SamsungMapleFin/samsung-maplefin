// Emulator stand-in for $MANAGER_WIDGET/Common/API/Widget.js (the dumped manager copy is garbled).
alert("[emu] EmuWidget.js start");
if (this.Common == null) { this.Common = new Object(); }
if (this.Common.API == null) { this.Common.API = new Object(); }
alert("[emu] EmuWidget.js ns ok");
Common.API.Widget = function () {
  this.sendReadyEvent = function () { alert('[emu] Widget.sendReadyEvent'); };
  this.sendReturnEvent = function () { alert('[emu] Widget.sendReturnEvent'); };
  this.sendExitEvent = function () { alert('[emu] Widget.sendExitEvent'); };
  this.blockNavigation = function (e) { };
  this.putInnerHTML = function (el, html) { el.innerHTML = html; };
  this.checkReadyEvent = function () { return true; };
};
// (no `typeof curWidget` here: touching curWidget at all aborts the script in browser mode)
alert("[emu] EmuWidget.js end: " + typeof Common.API.Widget);
