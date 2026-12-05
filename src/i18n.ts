// UI strings (0.5.20): jellyfin-web's own translations (src/strings/<lang>.json, GPL-2.0), reduced at
// build time to the keys the app uses (tools/i18n-sync.mjs, i18n/keys.json). English is bundled
// (i18n-en.ts); the active language is a small dist/i18n/<lang>.js (global SamsungMapleFinI18n) loaded before the first screen. Missing keys fall back to English per key.
// Debug-only texts (play info panel, logs, flags) stay English and do not go through t().
import { config } from './config';
import { EN } from './i18n-en';
import { GLYPHS, LANGS } from './i18n-langs';

const I = { dict: null as { [k: string]: string } | null, lang: 'en' };

/** t('resumeAt', '12:34') -> "Resume from 12:34" in the active language */
export function t(key: string, a0?: string | number, a1?: string | number): string {
  let s = I.dict && I.dict[key] !== undefined ? I.dict[key] : EN[key];
  if (s === undefined) return key;
  if (a0 !== undefined) s = s.replace('{0}', String(a0));
  if (a1 !== undefined) s = s.replace('{1}', String(a1));
  return s;
}

export function uiLang(): string {
  return I.lang;
}

/**
 * Samsung 2010 menu-language numbers (TVMW.GetLanguage(); widget manager
 * WMCommon/Plugin/Define.js LANGUAGE_*: 18 = POL verified on the TV) -> ISO 639 codes
 */
const TV_LANGS: { [n: string]: string } = {
  0: 'ko', 1: 'en', 2: 'es', 3: 'fr', 4: 'pt', 6: 'hr', 7: 'cs', 8: 'da', 9: 'nl', 10: 'fi', 11: 'fr', 12: 'de', 13: 'el',
  14: 'hu', 15: 'it', 16: 'nb', 17: 'en', 18: 'pl', 19: 'pt', 20: 'ro', 21: 'ru', 22: 'sr', 23: 'sk', 24: 'es', 25: 'sv',
  26: 'tr', 27: 'zh-cn', 28: 'zh-hk', 29: 'zh-tw', 30: 'ja', 32: 'zh-cn', 34: 'hi', 35: 'et', 37: 'lt', 38: 'ar', 39: 'fa',
  42: 'ca', 44: 'th', 45: 'he', 46: 'id', 47: 'vi', 48: 'ur', 49: 'af', 59: 'fa', 62: 'lv', 63: 'sl',
};

/** shipped language for a raw TV / setting value ('pl', 'pl-PL', 'POL', 'en-US', '18' ...) */
export function pickLang(raw: string): string {
  const num = /^\d+$/.test(String(raw || '')) ? TV_LANGS[String(raw)] : undefined;
  const r = (num || String(raw || '')).toLowerCase().replace('_', '-');
  if (!r) return 'en';
  const three: { [k: string]: string } = { pol: 'pl', eng: 'en', ger: 'de', deu: 'de', fre: 'fr', fra: 'fr', spa: 'es', ita: 'it', rus: 'ru', cze: 'cs', ces: 'cs', hun: 'hu', dut: 'nl', nld: 'nl', swe: 'sv', fin: 'fi', dan: 'da', nor: 'nb', por: 'pt', tur: 'tr', gre: 'el', ell: 'el', ukr: 'uk', slo: 'sk', slk: 'sk', rum: 'ro', ron: 'ro', bul: 'bg-bg', hrv: 'hr', srp: 'sr', slv: 'sl-si', lav: 'lv', est: 'et' };
  const base = three[r] || r;
  if (LANGS.indexOf(base) >= 0) return base;
  const short = base.split('-')[0];
  if (LANGS.indexOf(short) >= 0) return short;
  for (let i = 0; i < LANGS.length; i++) if (LANGS[i].split('-')[0] === short) return LANGS[i];
  return 'en';
}

/** the version the shell loaded (the server's number changes with every upload), else the app's */
function servedVersion(): string {
  const sh = (window as unknown as { SamsungMapleFinShell?: { running?: string } }).SamsungMapleFinShell;
  return (sh && sh.running) || config.version;
}

/** load dist/i18n/<lang>.js (script tag, async); done() always called (en = bundled) */
export function loadLang(lang: string, baseDir: string, done: (ok: boolean) => void): void {
  if (GLYPHS[lang] !== undefined && (GLYPHS[lang]) < 90) {
    // the TV font cannot draw this script (boxes): English instead
    I.lang = 'en';
    I.dict = null;
    done(false);
    return;
  }
  I.lang = lang;
  if (lang === 'en' || lang === 'en-us') {
    I.dict = null;
    done(true);
    return;
  }
  const w = window as unknown as { SamsungMapleFinI18n?: { [k: string]: string } | undefined };
  // a previous language file set the global: clear it so the poll waits for the new one
  w.SamsungMapleFinI18n = undefined;
  let finished = false;
  const finish = function (ok: boolean) {
    if (finished) return;
    finished = true;
    const d = w.SamsungMapleFinI18n;
    if (ok && d) I.dict = d;
    else I.lang = 'en';
    done(ok && !!d);
  };
  try {
    const sc = document.createElement('script');
    sc.type = 'text/javascript';
    (sc as unknown as { onload: () => void }).onload = function () {
      finish(true);
    };
    (sc as unknown as { onerror: () => void }).onerror = function () {
      finish(false);
    };
    // from the server plugin: the version in the URL (the plugin caches files for a day; a new app
    // version got the old language file without its new texts -> English). Not for file:// (widget)
    // eslint-disable-next-line no-restricted-syntax -- a <script> element, not an image
    sc.src = baseDir + 'i18n/' + lang + '.js' + (/^https?:/.test(baseDir) ? '?v=' + servedVersion() : '');
    document.getElementsByTagName('head')[0].appendChild(sc);
  } catch (e) {
    finish(false);
    return;
  }
  // Maple's onload is unreliable: poll the global, give up after 2.5 s
  let n = 0;
  const poll = function () {
    if (finished) return;
    if (w.SamsungMapleFinI18n) finish(true);
    else if (++n > 25) finish(false);
    else setTimeout(poll, 100);
  };
  setTimeout(poll, 100);
}

/** endonyms for the language setting (data, not translations); scripts the TV font lacks: English names */
export const LANG_NAMES: { [k: string]: string } = {
  en: 'English', pl: 'Polski', de: 'Deutsch', fr: 'Français', es: 'Español', it: 'Italiano', nl: 'Nederlands', cs: 'Čeština',
  sk: 'Slovenčina', ru: 'Русский', uk: 'Українська', pt: 'Português',
  'pt-br': 'Português (Brasil)', sv: 'Svenska', da: 'Dansk', nb: 'Norsk', fi: 'Suomi', hu: 'Magyar', ro: 'Română', tr: 'Türkçe',
  el: 'Ελληνικά', ja: 'Japanese', ko: 'Korean', 'zh-cn': 'Chinese',
  af: 'Afrikaans', ar: 'Arabic', as: 'Assamese', 'be-by': 'Беларуская', 'bg-bg': 'Български', bn: 'Bengali', 'bn-bd': 'Bengali (Bangladesh)',
  ca: 'Català', ch: 'Chamoru', cy: 'Cymraeg', 'en-gb': 'English (UK)', eo: 'Esperanto', 'es-419': 'Español (Latinoamérica)',
  'es-ar': 'Español (Argentina)', 'es-do': 'Español (Rep. Dominicana)', 'es-mx': 'Español (México)', et: 'Eesti', eu: 'Euskara',
  fa: 'Persian', fil: 'Filipino', fo: 'Føroyskt', 'fr-ca': 'Français (Canada)', ga: 'Gaeilge', gl: 'Galego', gsw: 'Schwiizertüütsch',
  gu: 'Gujarati', he: 'Hebrew', 'hi-in': 'Hindi', hr: 'Hrvatski', hy: 'Armenian', id: 'Bahasa Indonesia', 'is-is': 'Íslenska',
  jbo: 'Lojban', ka: 'Georgian', kab: 'Taqbaylit', kk: 'Kazakh', kn: 'Kannada', kw: 'Kernewek', ky: 'Кыргызча', 'lt-lt': 'Lietuvių',
  lv: 'Latviešu', mg: 'Malagasy', mk: 'Македонски', ml: 'Malayalam', mn: 'Монгол', mr: 'Marathi', ms: 'Bahasa Melayu', mt: 'Malti',
  my: 'Burmese', ne: 'Nepali', nn: 'Norsk nynorsk', pa: 'Punjabi', pr: 'Pirate', 'pt-pt': 'Português (Portugal)', si: 'Sinhala',
  'sl-si': 'Slovenščina', so: 'Soomaali', sq: 'Shqip', sr: 'Српски', ta: 'Tamil', te: 'Telugu', th: 'Thai', ug: 'Uyghur', 'ur-pk': 'Urdu',
  uz: "O'zbekcha", vi: 'Vietnamese', 'zh-hk': 'Chinese (Hong Kong)', 'zh-tw': 'Chinese (Taiwan)', zu: 'isiZulu',
  ab: 'Abkhaz', 'ar-sa': 'Arabic (Saudi Arabia)', az: 'Azerbaijani', br: 'Brezhoneg', bs: 'Bosanski', ckb: 'Central Kurdish',
  dv: 'Dhivehi', 'en-us': 'English (US)', 'he-il': 'Hebrew (Israel)', ht: 'Kreyòl ayisyen', lb: 'Lëtzebuergesch', mi: 'Māori',
  nds: 'Plattdüütsch', oc: 'Occitan', sw: 'Kiswahili',
};

export function langName(code: string): string {
  return LANG_NAMES[code] || code.toUpperCase();
}

export { GLYPHS, LANGS };
