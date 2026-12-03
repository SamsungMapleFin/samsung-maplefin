// TV entry (bundled to dist/app.js as the global `SamsungMapleFin`). Loading the bundle has no side
// effects; tv/index.html calls SamsungMapleFin.boot() from body onload, and the key anchor calls
// SamsungMapleFin.key(event).
import './ui/app.css';
import { app } from './app';
import { boot as bootApp, debugCommand, keyEvent, mirrorChunk } from './main';
import { samsung } from './platform/samsung';
import { config } from './config';
import { streamEnv } from './jellyfin/stream';
import { cueIndex, cueLines, loadSubs, subsFocus } from './ui/subs';
import { applySubMethod, isTextSub } from './jellyfin/tracks';
import { subtitleProfiles } from './jellyfin/profile';
import { settings } from './settings';
import { recentLines } from './debug';
import { remoteState, startRemoteSync } from './remote';
import { playerInternals } from './ui/player';
import { markHomeStale } from './ui/home';

export function boot(): void {
  bootApp(samsung);
}

export function key(ev: { keyCode: number }): void {
  keyEvent(ev);
}

/** for remote eval: SamsungMapleFin.app.stack, SamsungMapleFin.cmd({cmd: 'mode', text: 'segments'}) ... */
/** subtitle engine for tests / remote debugging */
export const subs = { load: loadSubs, cueIndex: cueIndex, cueLines: cueLines, focus: subsFocus, applyMethod: applySubMethod, isText: isTextSub, profiles: subtitleProfiles, settings: settings };

/** the in-memory log (Settings -> Logs): tests read it to explain failures */
export { app, config, streamEnv, settings, debugCommand as cmd, mirrorChunk as mirror, recentLines as logs, remoteState, startRemoteSync as remoteStart, playerInternals as player, markHomeStale as homeStale };
