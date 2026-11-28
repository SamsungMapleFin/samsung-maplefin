// One-time hint after login when the SamsungMapleFin server plugin is missing (smoother native
// HLS playback, fast resume, trickplay, app updates). Shown in the info panel; RETURN / OK closes it.
import { isLoggedIn, saveSettings, settings } from '../settings';
import { t } from '../i18n';
import { log } from '../debug';
import { openPlayInfo } from './playinfo';
import { wrap } from './text';

export const PLUGIN_REPO = 'https://samsungmaplefin.github.io/manifest.json';

export function pluginHint(found: boolean): void {
  if (found || settings.pluginHint || !isLoggedIn()) return;
  settings.pluginHint = true;
  saveSettings();
  log('hint', 'no server plugin: showing the one-time hint');
  setTimeout(function () {
    const lines = wrap(t('pluginHint', ''), 400, 12, 6); // the panel's value column: 412 px at 12 px
    const rows: [string, string][] = [];
    for (let i = 0; i < lines.length; i++) rows.push(['', lines[i]]);
    rows.push(['', '']);
    rows.push(['', PLUGIN_REPO]);
    openPlayInfo({ title: 'SamsungMapleFin', rows: function () { return rows; } });
  }, 2500);
}
