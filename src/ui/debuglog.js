// src/ui/debuglog.js — in-game command log (Settings → Advanced → Command log).
//
// A ring buffer of everything the UI asks the engine to do and everything that
// comes back: dispatches, rejections, ignored inputs, timeline lifecycle, and
// uncaught page errors. Exists so a stuck game can be diagnosed from inside the
// game — open the log, read the last commands, copy them into a bug report.
//
// THIS MODULE IS A LEAF, AND THAT IS LOAD-BEARING: fx.js imports `dlog`,
// tooltip.js imports fx.js, the shell imports tooltip.js and the kit
// re-exports the shell — so this file may not import the kit, or the graph
// closes into a loop that tools/bundle.mjs evaluates in one order (tooltip
// before fx: `viewportLocalBox is not a function` in the shipped bundle).
// The chrome — the failure banner as the kit's Blocker, the viewer as a lg
// door — lives in ui/components/debugChrome.js and registers itself here
// through registerDebugChrome(); main.js imports that module once. Until it
// has, a banner still stands (plain DOM wearing the kit's classes) — a
// failure at boot must never wait for chrome.
//
// strings.js is itself a leaf (it imports only generated data), so this
// module stays one.
import { t } from './strings.js';
import { consoleRecorder } from './consoleLog.js';

export const MAX_ENTRIES = 300;
// A leaf the bundler inlines cannot import config, so the trace bounds live beside MAX_ENTRIES.
// The console caps any one entry at 8192 characters, so whole frames never grow unbounded.
export const TRACE_FRAMES = 20;
const FRAME_SEPARATOR = ' | ';
const STACK_LINE_BREAK = '\n';
const entries = [];

/** Append one entry: dlog('dispatch', 'playCard strike_3 -> e1', {events: 12}) */
export function dlog(kind, msg, data) {
  let detail = '';
  if (data !== undefined) {
    try {
      detail = typeof data === 'string' ? data : JSON.stringify(data);
    } catch (e) {
      detail = String(data);
    }
  }
  entries.push({ time: new Date(), kind, msg, detail });
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
  // Mirror into the session console so ignored taps sit beside the errors.
  // append, not console.debug: nothing extra prints to the devtools console.
  // ERROR lines are skipped: the window handlers append them to the console themselves.
  if (kind !== 'ERROR') try { consoleRecorder.append('debug', `[${kind}] ${msg}${detail ? ' ' + detail : ''}`); } catch (e) { /* never break a trace */ }
}

export function getEntries() {
  return entries;
}

// ---------------------------------------------------------------------------
// A CONTROL THAT STOPS WORKING TELLS SOMEONE
// ---------------------------------------------------------------------------
//
// The menu button died and the game said nothing. Measured on six channels at
// once: the TypeError is REAL and it IS emitted — CDP Runtime.exceptionThrown,
// a page `error` listener installed before navigation, the same listener
// installed after load, and the log below all carry it, identically over
// http:// and over the file:// bundle. Nothing swallows it and no listener is
// late. It is invisible to exactly two audiences, and they are the two that
// matter: THE PLAYER, who sees no change at all, and EVERY INSTRUMENT THIS
// HOUSE OWNS — not one tool in tools/ subscribes to an error channel.
//
// The game already captured it. This file has held the `error` listener below
// since long before anyone looked. THE RECORD WAS THERE THE WHOLE TIME, AND THE
// ONLY DOOR TO IT WAS THE THING THAT BROKE: mid-run, Settings → Advanced →
// Command log is reachable only through the overlay, because `onSettings` is
// handed to mountMap and mountCombat and read by neither. When the overlay is
// the control that died, the account of why it died is behind it.
//
// SO THE FIX IS NOT A FOURTH SUBSCRIBER. It is one banner, and the collapse is
// that it is the banner ALREADY IN THE TREE: main.js hand-built `.validation-
// banner` twice, for content validation and the surface join, and a third
// hand-built copy is exactly the defect I exist to catch. Both are gone; all
// three call failureBanner().
//
// AND IT IS WORTH MORE THAN A GUARD ON menuTabs() BECAUSE THE FAILURE IS NOW IN
// THE PAGE. tools/release-shots.mjs has ALWAYS scored a `.validation-banner` as
// a MISS. So it sees a throwing screen through an assertion it already had —
// and so does any other instrument that looks at a rendered page, with no
// subscription, no wiring, and nothing per-tool to rot. One report, two
// audiences.

const banners = new Map();

let chrome = null;
/** registerDebugChrome({ banner, door }) — the kit's pieces, handed in by ui/components/debugChrome.js. */
export function registerDebugChrome(impl) { chrome = impl; }

/** Copies text to the clipboard with a textarea fallback, flashing the button label briefly. */
async function copyTextWithFeedback(text, btn, fallbackNode = null) {
  let ok = false;
  try {
    if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch { /* fall through to execCommand fallback */ }
  if (!ok && typeof document !== 'undefined' && document.body && typeof document.execCommand === 'function') {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    if (area.style) {
      area.style.position = 'fixed';
      area.style.opacity = '0';
      area.style.pointerEvents = 'none';
    }
    document.body.appendChild(area);
    area.select?.();
    try { ok = Boolean(document.execCommand('copy')); } catch { ok = false; }
    area.remove?.();
  }
  if (!ok && fallbackNode && typeof document !== 'undefined' && typeof document.createRange === 'function' && typeof globalThis.getSelection === 'function') {
    const range = document.createRange();
    range.selectNodeContents(fallbackNode);
    const sel = globalThis.getSelection();
    sel?.removeAllRanges?.();
    sel?.addRange?.(range);
  }
  if (btn) {
    const restoreLabel = btn.dataset?.copyLabel || t('common.copy');
    btn.textContent = ok ? t('common.copied') : restoreLabel;
    if (ok && typeof setTimeout === 'function') {
      setTimeout(() => { btn.textContent = restoreLabel; }, 1500);
    }
  }
  return ok;
}

/** The banner without chrome: the same classes, plain DOM, for a failure before the chrome has loaded. */
function bareBanner({ title, body, onOpen }) {
  const node = document.createElement('div');
  node.className = 'as-blocker validation-banner';
  node.setAttribute('role', 'alert');
  if (node.style) {
    node.style.userSelect = 'text';
    node.style.webkitUserSelect = 'text';
  }
  const head = document.createElement('div');
  head.className = 'as-title-s';
  head.textContent = title;
  node.appendChild(head);
  for (const line of String(body).split('\n')) {
    const p = document.createElement('p');
    p.className = 'as-prose';
    p.textContent = line;
    node.appendChild(p);
  }
  const actions = document.createElement('div');
  actions.className = 'vb-actions';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'as-btn vb-copy';
  copy.textContent = t('common.copy');
  if (copy.dataset) copy.dataset.copyLabel = t('common.copy');
  copy.addEventListener('click', () => copyTextWithFeedback(`${title}\n${body}`, copy, node));
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'as-btn vb-log';
  open.textContent = t('settings.row.commandLog');
  open.addEventListener('click', onOpen);
  actions.appendChild(copy);
  actions.appendChild(open);
  node.appendChild(actions);
  const more = () => { const m = document.createElement('span'); m.className = 'as-flavor'; node.insertBefore(m, actions); return m; };
  return { el: node, head, open, copy, more };
}

// AND THE SCREEN IS FINITE — the half the dedupe does not cover. Deduping on
// the message string is right and it only reaches IDENTICAL messages; a message
// carrying a varying number ("reading 'card7'") never repeats, so N distinct
// failures are N banners, prepended down the page. Measured on the shipped
// bundle at 390x844, Text XL, six banners standing: THE TOPBAR SAT AT y=830.06
// IN AN 844 px VIEWPORT. The banner's own body sentence says "the game is still
// running", and there was fourteen pixels of it left to see.
//
// So the stack has a ceiling, and the overflow sentence is NOT a new idea: it
// is the one main.js already uses when the validation list is longer than the
// screen ("…and N more — all N are in the browser console.", #67, Sunna's D19).
// One truncation vocabulary in this game, not two. The door it names is the
// Command log rather than the console, because that is the door a PLAYER has.
//
// THREE is measured, not chosen: at the worst cell above three banners stand
// ~452 px tall, which leaves the topbar and the top of the map on screen. A
// fourth kind of failure becomes a number on the NEWEST banner — which is the
// topmost one, because these are prepended — and every one of them is still in
// the log that banner opens.
const MAX_BANNERS = 3;
const overflowed = new Set();

/**
 * failureBanner(key, title, body) → the banner element.
 *
 * One banner per distinct failure, DEDUPED BY KEY, because a person presses a
 * dead button more than once and three identical red blocks is not three facts.
 * A repeat bumps a count instead. Every banner carries the Command log door,
 * including the two boot checks, whose wording is unchanged.
 */
export function failureBanner(key, title, body) {
  if (typeof document === 'undefined' || !document.body) return null;
  const seen = banners.get(key);
  if (seen && seen.el.isConnected) {
    seen.n += 1;
    seen.head.textContent = `${title} (×${seen.n})`;
    return seen.el;
  }
  const standing = [...banners.values()].filter((b) => b.el.isConnected);
  if (standing.length >= MAX_BANNERS) {
    overflowed.add(key);
    const last = standing[standing.length - 1];
    if (!last.more) last.more = last.makeMore();
    const n = overflowed.size;
    last.more.textContent = ` · …and ${n} more kind${n === 1 ? '' : 's'} of failure — all of them are in the Command log.`;
    return last.el;
  }
  const built = (chrome ? chrome.banner : bareBanner)({ title, body, onOpen: () => openDebugLog() });
  // A failure before the first screen mounts must not sit under the static boot splash.
  document.getElementById?.('boot-splash')?.remove();
  if (built.el.dataset) built.el.dataset.failureKey = key; // lets a caller tell its own banner from an overflow stand-in
  document.body.prepend(built.el);
  banners.set(key, { el: built.el, head: built.head, open: built.open, makeMore: built.more, more: null, n: 1 });
  return built.el;
}

// Uncaught errors are invisible in most consoles players look at — capture them
// into the log so "it just stopped working" becomes a stack trace, AND raise the
// banner so it becomes something a player and an instrument can both see.
//
// `ev.message` is the filter, deliberately: an <img> that 404s is not a script
// error and must not raise this. Measured — a resource 404 was present in both
// the red and the green run and raised nothing.
//
// AND A NOTIFICATION IS NOT A FAILURE EITHER — the other half of the same
// filter, and the one a player actually met. `ResizeObserver loop completed
// with undelivered notifications` is not an exception: it is the browser
// saying it spent its frame budget delivering resize callbacks and will
// deliver the rest on the next frame. Layout settles, nothing threw, nothing
// was dropped, and the control the player pressed DID work. The spec routes
// it to `window.onerror` anyway, so this listener raised the red block — and
// the banner's own body sentence, "What you last pressed did not", was a
// false statement about a screen that was working.
//
// It arrives with no filename and no line, which is the `at :0` a player sees
// and the reason it cannot be traced to a file even if you wanted to: there
// is no throw site, because there was no throw.
//
// IT STAYS IN THE LOG. A burst of these is a real smell about layout churn
// and an instrument should be able to read it — so it is recorded as NOTICE
// and raises nothing. Anchored, not a substring search: a genuine failure
// that merely NAMES ResizeObserver ("Failed to construct 'ResizeObserver'")
// is a script error and must still raise the banner.
const RESIZE_OBSERVER_NOTICE =
  /^(?:Uncaught\s+)?ResizeObserver loop (?:completed with undelivered notifications|limit exceeded)\.?$/;

/** True for browser notifications routed to `error` that are not failures. */
export function isBenignPageNotice(message) {
  return RESIZE_OBSERVER_NOTICE.test(String(message ?? '').trim());
}

// Whole stack frames, never a cut mid-URL, so the failing line is always readable.
function traceOf(stack) {
  if (!stack) return '';
  return String(stack)
    .split(STACK_LINE_BREAK)
    .slice(0, TRACE_FRAMES)
    .join(FRAME_SEPARATOR);
}

if (typeof window !== 'undefined') {
  const where = (ev) => (ev.filename ? ` at ${String(ev.filename).split('/').pop()}:${ev.lineno}` : '');
  window.addEventListener('error', (ev) => {
    if (!ev.message) return;
    const message = String(ev.message);
    if (isBenignPageNotice(message)) {
      dlog('NOTICE', message);
      consoleRecorder.append('notice', message);
      return;
    }
    // The legacy error handler already reads the browser's (sometimes lazy)
    // stack. Read it once, then share the same bounded trace with both logs;
    // the general console formatter still never invokes arbitrary getters.
    const stack = ev.error && ev.error.stack;
    const trace = traceOf(stack);
    const location = where(ev);
    dlog('ERROR', message, trace);
    consoleRecorder.append('error', message + location, trace);
    failureBanner(`uncaught:${message}`, 'SOMETHING JUST STOPPED WORKING',
      `${message}${location}\nThe game is still running. What you last pressed did not.`);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev.reason;
    const msg = String((reason && reason.message) || reason || 'unhandled promise rejection');
    const stack = reason && reason.stack;
    const trace = traceOf(stack || reason);
    dlog('ERROR', 'unhandled promise rejection', trace);
    consoleRecorder.append('error', 'Unhandled promise rejection:', msg, trace);
    failureBanner(`rejection:${msg}`, 'SOMETHING JUST STOPPED WORKING',
      `${msg}\nThe game is still running. What you last asked for did not finish.`);
  });
}

function formatEntry(e) {
  const hh = String(e.time.getHours()).padStart(2, '0');
  const mm = String(e.time.getMinutes()).padStart(2, '0');
  const ss = String(e.time.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss} [${e.kind}] ${e.msg}${e.detail ? ' :: ' + e.detail : ''}`;
}

/** The whole log as copyable text (plus live engine/fx state header). */
export function logText() {
  const fx = typeof window !== 'undefined' && window.__fx ? JSON.stringify(window.__fx) : 'n/a';
  const c = typeof window !== 'undefined' ? window.__combat : null;
  const state = c ? `phase=${c.phase} result=${c.result} hand=${c.piles.hand.length} energy=${c.player.energy}` : 'no combat';
  const head = `AshenSpire command log — ${new Date().toISOString()}\nstate: ${state}\ntimelines: ${fx}\n---`;
  return [head, ...entries.map(formatEntry)].join('\n');
}

/** Open the log viewer modal (usable over the in-run overlay). */
export function openDebugLog() {
  if (chrome) return chrome.door();
  // No chrome registered: render a self-contained selectable panel with Copy and Close.
  const existing = document.getElementById?.('debug-log-fallback');
  existing?.remove?.();
  const panel = document.createElement('div');
  panel.id = 'debug-log-fallback';
  panel.className = 'as-blocker debug-log-fallback';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', t('settings.row.commandLog'));
  if (panel.style) {
    panel.style.userSelect = 'text';
    panel.style.webkitUserSelect = 'text';
  }
  const header = document.createElement('div');
  header.className = 'debug-log-fallback-head';
  const heading = document.createElement('span');
  heading.className = 'as-title-s';
  heading.textContent = t('settings.row.commandLog');
  const actions = document.createElement('div');
  actions.className = 'vb-actions';
  const pre = document.createElement('pre');
  pre.className = 'as-log debug-log-body';
  if (pre.style) {
    pre.style.userSelect = 'text';
    pre.style.webkitUserSelect = 'text';
  }
  pre.textContent = logText();
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'as-btn vb-copy';
  copy.textContent = t('common.copy');
  if (copy.dataset) copy.dataset.copyLabel = t('common.copy');
  copy.addEventListener('click', () => copyTextWithFeedback(pre.textContent || logText(), copy, pre));
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'as-btn vb-close';
  close.textContent = t('common.close');
  close.addEventListener('click', () => panel.remove?.());
  actions.appendChild(copy);
  actions.appendChild(close);
  header.appendChild(heading);
  header.appendChild(actions);
  panel.appendChild(header);
  panel.appendChild(pre);
  document.body.appendChild(panel);
  return panel;
}

/** The console door shares the registered chrome without closing the leaf import graph. */
// A screen may register one snapshot reader; opening the console first records
// its line, so a stuck turn comes with the input state at that moment. The
// reader returns a string (or null once its screen is gone). A snapshot error
// can never block opening the console.
let consoleSnapshot = null;
export function registerConsoleSnapshot(fn) {
  const own = typeof fn === 'function' ? fn : null;
  consoleSnapshot = own;
  // Clears only this reader, so a combat torn down after the next one mounted
  // cannot unregister its successor.
  return () => { if (consoleSnapshot === own) consoleSnapshot = null; };
}

export function openConsoleLog(options = {}) {
  try {
    const line = consoleSnapshot && consoleSnapshot();
    if (line) dlog('snapshot', line);
  } catch (e) { /* diagnostics only */ }
  return chrome?.consoleDoor?.(options) || null;
}
