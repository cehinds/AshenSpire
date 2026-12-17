// src/ui/bootArt.js — the web edition's art loading, as the player sees it
// (docs/EXTERNAL-ASSETS-PLAN.md §3, *The loading screen*, step 5).
//
// THE CRITICAL SET. While the startup gate waits for its first press, the
// loader (src/ui/assetPacks.js) fetches the indexes; once they have loaded, the
// files the gate and the title need first are warmed: the "AS Lore" faces and
// the title backdrops. The set is listed in content/config
// (`presentation.startupGate.components.artLoading.critical`), never typed
// here. Warming never blocks anything: a press before it finishes goes to the
// title, where a late backdrop or face swaps in as it arrives (the CSS already
// names them; `font-display: swap` is set).
//
// THE LINE. One status line beside the gate (its own component,
// src/ui/components/bootArtStatus.js, never one of the gate's parts: SPEC §7.1)
// says where the load is: "Loading art…"
// while the indexes load, "Loading art · 12 of 19" while the set warms, nothing
// once it is done, and a sentence when the load failed (the title then offers
// Retry). The words are rows of games/ashenspire/content/uiStrings.csv. The line is a
// polite live region kept aria-busy while it counts, so a screen reader hears
// the outcome rather than every tick; with Reduced motion it does not pulse.
//
// A single file and the source tree pin no packs: the phase stays `off` and
// the gate draws no line at all, exactly as before step 5.

import { uiConfig } from '../config/generated/ui.js';
import { packsPinned } from './assetPacks.js';
import { UiShortText, UiFullText } from './strings.js';

function isObject(value)
{
  return value !== null && typeof value === 'object';
}

function isPositiveNumber(value)
{
  return Number.isFinite(value) && value > 0;
}

// A missing or malformed startupGate key fails at load, naming the key, not later as NaN.
function requireConfig(path, value, isValid)
{
  if (!isValid(value))
  {
    throw new Error(`bootArt: ui config ${path} is missing or invalid (${JSON.stringify(value)})`);
  }
  return value;
}

const LOADING = uiConfig.presentation.startupGate;
const BEHAVIOR_PATH = 'presentation.startupGate.behavior.artLoading';
const ART_LOADING_BEHAVIOR = requireConfig(BEHAVIOR_PATH, LOADING?.behavior?.artLoading, isObject);
// Each phase's line: the state it paints and its uiStrings row; null draws no line.
const PHASE_LINES = requireConfig(
  `${BEHAVIOR_PATH}.phaseLines`,
  ART_LOADING_BEHAVIOR.phaseLines,
  isObject,
);
const PHASE = Object.freeze(
  {
    OFF: 'off',
    INDEX: 'index',
    WARMING: 'warming',
    DONE: 'done',
    FAILED: 'failed',
  },
);
const LINE_LOADING = 'loading';
const ART_LOADED = 'loaded';
const ANY_ORIENTATION = 'any';
const PORTRAIT = 'portrait';
const LANDSCAPE = 'landscape';
const PORTRAIT_QUERY = '(orientation: portrait)';
const TEXT_BY_FORM = Object.freeze(
  {
    short: UiShortText,
    full: UiFullText,
  },
);
/**
 * The files the gate and the title need first, in content/config's order:
 * { id, orientation } with orientation 'any', 'portrait' or 'landscape'. A
 * backdrop the stylesheets swap by orientation (the entrance hall and its
 * phone cut, kit.css `@media (orientation: portrait)`) is tagged, so a screen
 * warms only the one its CSS will ask for.
 */
function criticalEntry(entry)
{
  const parsed = typeof entry === 'string'
    ? { id: entry, orientation: ANY_ORIENTATION }
    : { id: String(entry.id), orientation: entry.orientation || ANY_ORIENTATION };
  return Object.freeze(parsed);
}

export const CRITICAL_SET = Object.freeze(
  (LOADING.components.artLoading?.critical || []).map(criticalEntry),
);
/** How long the line may count before it is cleared; the files keep loading. */
export const CRITICAL_WAIT_MS = requireConfig(
  `${BEHAVIOR_PATH}.criticalWaitMs`,
  ART_LOADING_BEHAVIOR.criticalWaitMs,
  isPositiveNumber,
);
/**
 * A Retry's deadline (src/ui/artTier.js retryBuiltInArt). Nothing waits on a
 * Retry, so it is not the boot's BOOT_WAIT_MS: a link too slow to bring the art
 * index in 8 s must still be able to bring it on a Retry (review of #1471).
 */
export const RETRY_WAIT_MS = requireConfig(
  `${BEHAVIOR_PATH}.retryWaitMs`,
  ART_LOADING_BEHAVIOR.retryWaitMs,
  isPositiveNumber,
);

/** This screen's orientation, as the stylesheets' media queries read it. */
export function screenOrientation(win = globalThis) {
  try
  {
    const portrait = win.matchMedia?.(PORTRAIT_QUERY)?.matches;
    return portrait
      ? PORTRAIT
      : LANDSCAPE;
  }
  catch
  {
    return LANDSCAPE;
  }
}

/** The critical ids for one orientation: the untagged ones and those tagged for it. */
export function criticalIds(orientation = screenOrientation(), set = CRITICAL_SET) {
  const fitsScreen = (entry) => entry.orientation === ANY_ORIENTATION
    || entry.orientation === orientation;
  return set.filter(fitsScreen).map((entry) => entry.id);
}

/** The attribute every element that shows the line carries. */
export const BOOT_ART_ATTR = 'data-boot-art-status';

let phase = Object.freeze({ state: PHASE.OFF, done: 0, total: 0 });
let runId = 0;

/** Where the boot's art load is: off (nothing pinned), index, warming, done or failed. */
export function bootArtPhase() { return phase; }

/**
 * bootArtLine(phase) → null when the gate shows no line (nothing pinned), else
 * { state, text }: the words for that phase ('' once the set is done).
 */
export function bootArtLine(currentPhase = phase)
{
  if (!currentPhase)
  {
    return null;
  }
  const lineConfig = Object.hasOwn(PHASE_LINES, currentPhase.state)
    ? PHASE_LINES[currentPhase.state]
    : PHASE_LINES[PHASE.DONE];
  if (!lineConfig)
  {
    return null;
  }
  const text = lineConfig.string
    ? TEXT_BY_FORM[lineConfig.form](lineConfig.string, currentPhase)
    : '';
  return { state: lineConfig.state, text };
}

/** Write the line into every element that shows it. */
export function paintBootArt(doc = globalThis.document) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return;
  const line = bootArtLine();
  for (const el of doc.querySelectorAll(`[${BOOT_ART_ATTR}]`)) {
    el.textContent = line ? line.text : '';
    el.dataset.state = line ? line.state : PHASE.OFF;
    el.setAttribute('aria-busy', line && line.state === LINE_LOADING ? 'true' : 'false');
  }
}

function setPhase(next, doc) {
  phase = Object.freeze({ done: 0, total: 0, ...next });
  paintBootArt(doc);
}

function isFont(id) { return /\.woff2?$/i.test(String(id)); }

/** The default image warm-up: load and decode, settle either way. */
function loadImageDefault(url) {
  return new Promise((done) => {
    if (typeof Image !== 'function') { done(false); return; }
    const img = new Image();
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = url;
  });
}

/** The default face warm-up over http(s): the same url the @font-face rule names, into the HTTP cache. */
async function loadFontDefault(url) {
  try {
    const res = await globalThis.fetch(url);
    if (!res || !res.ok) return false;
    await res.arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

/**
 * warmCriticalSet({ ids, map, protocol, loadImage, loadFont, onProgress, waitMs })
 * → { done, total, failed }. Every id `map` (the built-in source) lists is
 * loaded once; an id it does not list (the common index failed, so no faces)
 * is not counted. Under file:// the faces are already FontFace objects from the
 * font sidecar (the loader added them before it published the source), so
 * they count as done without a request: a file:// page cannot load a face by
 * url(). Resolves when every file has settled, or after `waitMs`.
 */
export function warmCriticalSet({
  ids = criticalIds(), map, protocol = globalThis.location?.protocol,
  loadImage = loadImageDefault, loadFont = loadFontDefault, onProgress = () => {}, waitMs = CRITICAL_WAIT_MS,
} = {}) {
  const items = ids.filter((id) => map && typeof map.get === 'function' && typeof map.get(id) === 'string');
  const total = items.length;
  let done = 0;
  let failed = 0;
  const viaFile = String(protocol || '') === 'file:';
  return new Promise((finish) => {
    let over = false;
    const end = () => { if (!over) { over = true; clearTimeout(timer); finish({ done, total, failed }); } };
    const timer = setTimeout(end, waitMs);
    if (!total) { end(); return; }
    onProgress(done, total);
    for (const id of items) {
      const url = map.get(id);
      const load = isFont(id) ? (viaFile ? Promise.resolve(true) : loadFont(url)) : loadImage(url);
      Promise.resolve(load).then((ok) => ok, () => false).then((ok) => {
        if (over) return;
        done += 1;
        if (!ok) failed += 1;
        onProgress(done, total);
        if (done === total) end();
      });
    }
  });
}

/**
 * startBootArt({ settled, source, pinned, doc, warm }) — the gate's line for
 * one cold boot. `settled` is the boot load (startBuiltInArt's promise);
 * `source()` the map it published. Phase: index → (warming → done) | failed.
 * Returns a promise that settles when the line has nothing more to say.
 */
export function startBootArt(
  {
    settled,
    source,
    pinned = packsPinned(),
    doc = globalThis.document,
    warm = warmCriticalSet,
  } = {},
)
{
  const mine = ++runId;
  const isCurrentRun = () => mine === runId;
  const setCurrentPhase = (state) =>
  {
    if (isCurrentRun())
    {
      setPhase(state, doc);
    }
    return phase;
  };
  if (!pinned || !settled)
  {
    setPhase({ state: PHASE.OFF }, doc);
    return Promise.resolve(phase);
  }
  setPhase({ state: PHASE.INDEX }, doc);
  const warmAfterIndex = async (status) =>
  {
    if (!isCurrentRun())
    {
      return phase;
    }
    if (!status || status.state !== ART_LOADED)
    {
      return setCurrentPhase({ state: PHASE.FAILED });
    }
    const map = typeof source === 'function'
      ? source()
      : null;
    const onProgress = (done, total) => setCurrentPhase({ state: PHASE.WARMING, done, total });
    await warm({ map, onProgress });
    return setCurrentPhase({ state: PHASE.DONE });
  };
  const failIndex = () => setCurrentPhase({ state: PHASE.FAILED });
  return Promise.resolve(settled).then(warmAfterIndex, failIndex);
}

/**
 * bootArtRetried(status) — a Retry (src/ui/artTier.js retryBuiltInArt) settled:
 * a load that now succeeded clears a failed line; one that failed again keeps it.
 */
export function bootArtRetried(status, doc = globalThis.document) {
  if (phase.state === PHASE.OFF) return;
  runId += 1;
  const retriedState = status?.state === ART_LOADED
    ? PHASE.DONE
    : PHASE.FAILED;
  setPhase({ state: retriedState }, doc);
}

/** For tests: forget the line. */
export function resetBootArt() {
  runId += 1;
  phase = Object.freeze({ state: PHASE.OFF, done: 0, total: 0 });
}
