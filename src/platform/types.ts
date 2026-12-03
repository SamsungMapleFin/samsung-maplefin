// Platform abstraction: the app only talks to these interfaces. Two implementations:
//  - samsung.ts  : real 2010 Samsung (Maple 5.1) widget APIs + native Player plugin
//  - emulator.ts : desktop browser, <video> (+ mpegts.js for TS), keyboard as remote

export type Key =
  | 'up' | 'down' | 'left' | 'right' | 'enter' | 'back' | 'exit'
  | 'play' | 'pause' | 'stop' | 'ff' | 'rw'
  | 'red' | 'green' | 'yellow' | 'blue' | 'info' | 'tools'
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';

/** 'render' OnRenderError, 'notfound' OnStreamNotFound, 'play' Play() returned -1, 'network'
 *  OnConnectionFailed / OnNetworkDisconnected */
export type PlayerErrorKind = 'render' | 'notfound' | 'play' | 'network';

export interface PlayerEvents {
  onTime(ms: number): void;
  onDuration(ms: number): void;
  onBuffering(active: boolean): void;
  onEnded(): void;
  /** code: native render error (1 container, 2 video, 3 audio, 4 resolution) when known;
   *  kind: where it came from (a decode-side failure may be cured by a video encode, a network one not) */
  onError(message: string, code?: number, kind?: PlayerErrorKind): void;
}

export interface PlayHint {
  /** container of the stream ('ts', 'mp4', 'm3u8', ...): the emulator needs it, the TV sniffs */
  container?: string;
  /** display aspect ratio (width / height) of the video, from the server's media info */
  aspect?: number;
}

export interface Player {
  /** startSec > 0 -> resume at that position (Samsung ResumePlay) */
  play(url: string, startSec: number, hint?: PlayHint): void;
  pause(): void;
  resume(): void;
  stop(): void;
  /** relative seek in seconds (only meaningful for direct-play / seekable streams) */
  jump(sec: number): void;
  setEvents(ev: PlayerEvents): void;
  /** show/hide the video plane (UI is drawn over it) */
  setVisible(on: boolean): void;
  /** the video's area on the screen (last SetDisplayArea), null when unknown */
  area?(): { x: number; y: number; w: number; h: number } | null;
}

/**
 * Full-screen backdrop on the video plane UNDER the (transparent) UI: Samsung ImageViewer plugin
 * (hardware decode, no Maple repaint cost); emulator: an <img> behind the canvases.
 * Shares the plane with the video Player: hide() before playback.
 */
export interface Backdrop {
  /**
   * onFail: the backend cannot show it -> the UI draws the image itself;
   * onDone: the image is decoded/shown (next call allowed) - callers serialize on it
   */
  show(url: string, onFail: () => void, onDone: () => void): void;
  hide(): void;
}

export interface Storage {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

/** native text entry (Samsung IME); the app falls back to its on-screen keyboard otherwise */
export interface TextInputOpts {
  /** screen rect of the input field (the TV keypad is placed next to it) */
  x: number;
  y: number;
  w: number;
  h: number;
  value: string;
  password: boolean;
  /** OK / Enter on the IME: final text */
  onDone(value: string): void;
  /** RETURN: closed without a result */
  onCancel(): void;
  /** the IME cannot be used (not available / failed to start): use the fallback keyboard */
  onUnavailable(): void;
}

export interface Platform {
  name: 'samsung' | 'emulator';
  /** player understands url + '|COMPONENT=HLS' natively ('auto' picks 'plugin' only then) */
  nativeHls: boolean;
  /** receives every remote key; return true if the app handled it (blocks TV default action) */
  onKey(cb: (k: Key) => boolean): void;
  /**
   * raw key event from the focused key anchor (<a onkeydown="SamsungMapleFin.key(event)">), the only
   * place keys arrive on the TV; translated to Key and passed to the onKey callback
   */
  keyEvent(ev: { keyCode: number; preventDefault?: () => void }): void;
  /** keep the key anchor focused (call after any DOM change that could steal focus) */
  focusAnchor(): void;
  player: Player;
  backdrop: Backdrop;
  storage: Storage;
  deviceId(): string;
  deviceName(): string;
  ready(): void;
  exit(): void;
  /** the TV's own IPv4 address ('' if unknown): LAN discovery of Jellyfin servers */
  localIp(): string;
  /** raw UI language of the TV ('pl', 'en-US', 'POL' ... or '' if unknown) */
  uiLanguage(): string;
  /** TV screensaver on/off (off while a video plays) */
  screenSaver(on: boolean): void;
  /** start native text input; false when there is no native IME (-> on-screen keyboard) */
  textInput(o: TextInputOpts): boolean;
  /** close a running native text input (screen left) */
  textInputClose(): void;
}
