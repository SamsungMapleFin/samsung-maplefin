// Text entry for a field: the TV's native IME (platform.textInput, Samsung ime2.js / IMEShell)
// when available, otherwise the app's on-screen keyboard (osk.ts).
import { app, stopBackdropForVideo } from '../app';
import { config } from '../config';
import { log } from '../debug';
import { openOsk } from './osk';

export interface EditOpts {
  title: string;
  /** field rect on screen (the native input is placed exactly there) */
  x: number;
  y: number;
  w: number;
  h: number;
  value: string;
  password: boolean;
  onDone(v: string): void;
  onCancel(): void;
}

const TI = { gen: 0 };

export function editText(o: EditOpts): void {
  const gen = ++TI.gen;
  const fallback = function () {
    if (gen !== TI.gen) return;
    log('input', 'on-screen keyboard (no native IME)');
    openOsk({ title: o.title, value: o.value, password: o.password, onDone: o.onDone, onCancel: o.onCancel });
  };
  if (config.useIme) {
    // 0.5.12: loading ime2.js while the ImageViewer showed a backdrop reset the TV. If the IME is
    // ever re-enabled: ImageViewer off (Stop + ClearScreen) and a 5 s gap before the IME starts.
    stopBackdropForVideo();
    log('input', 'native IME in 5 s (ImageViewer stopped first)');
    setTimeout(function () {
      if (gen === TI.gen) startNative(o, gen, fallback);
    }, 5000);
    return;
  }
  fallback();
}

function startNative(o: EditOpts, gen: number, fallback: () => void): void {
  const started = app.platform.textInput({
    x: o.x,
    y: o.y,
    w: o.w,
    h: o.h,
    value: o.value,
    password: o.password,
    onDone: function (v: string) {
      if (gen === TI.gen) o.onDone(v);
    },
    onCancel: function () {
      if (gen === TI.gen) o.onCancel();
    },
    onUnavailable: fallback,
  });
  if (!started) fallback();
}

/** screen left while editing: drop pending callbacks, close the native IME */
export function cancelEdit(): void {
  TI.gen++;
  app.platform.textInputClose();
}
