// Emulator stand-in for $MANAGER_WIDGET/Common/API/TVKeyValue.js (the manager widget is not part of the
// firmware): the C-series remote key codes, as the widget manager defines them.
if (this.Common == null) { this.Common = new Object(); } if (this.Common.API == null) { this.Common.API = new Object(); }
Common.API.TVKeyValue = function () {
  this.KEY_LEFT = 4; this.KEY_RIGHT = 5; this.KEY_UP = 29460; this.KEY_DOWN = 29461; this.KEY_ENTER = 29443;
  this.KEY_RETURN = 88; this.KEY_EXIT = 45; this.KEY_PLAY = 71; this.KEY_PAUSE = 74; this.KEY_STOP = 70;
  this.KEY_FF = 72; this.KEY_RW = 69; this.KEY_RED = 108; this.KEY_GREEN = 20; this.KEY_YELLOW = 21; this.KEY_BLUE = 22;
  this.KEY_INFO = 31; this.KEY_MUTE = 27; this.KEY_VOL_UP = 7; this.KEY_VOL_DOWN = 11; this.KEY_TOOLS = 75;
  this.KEY_0 = 17; this.KEY_1 = 101; this.KEY_2 = 98; this.KEY_3 = 6; this.KEY_4 = 8; this.KEY_5 = 9; this.KEY_6 = 10;
  this.KEY_7 = 12; this.KEY_8 = 13; this.KEY_9 = 14;
};
