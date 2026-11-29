import { combatPacingChanges } from '../../model/autoCombatPolicy.js';
import { MarkSelected, RovingList } from '../selection.js';
import { settingsRowAvailable, activeSettingsProfile } from '../models/SettingsCapabilitiesModel.js';
import { SETTINGS_ROWS, UI_DEFAULTS, resolveGraceRefill, bindSettingsRowHooks } from '../models/SettingsRowsModel.js';
import { mountGameProfileSettings, readNewGameProfile } from '../components/gameProfileSelector.js';
import { previewPrologue } from './prologue.js';
import { openPrologueSceneEditor } from './prologueSceneEditor.js';
// src/ui/screens/settings.js — settings controls (SPEC §7)
//
// Rows are declarative and grouped into categories. `renderSettings` builds the
// controls into any container and wires change events, so the same controls
// back both the standalone modal (openSettings) and the in-run overlay's
// Settings tab. Each row declares its default so stored settings stay sparse.
// `onChange({key:value})` lets the orchestrator persist + apply immediately.

import { advancedSubgroups, AdvancedGroupModal, AdvancedRowTopic } from '../models/AdvancedSettingsGroups.js';
import { mountFlickPractice } from '../components/flickPractice.js';
import { settingsPreviewHtml, settingsPreviewShown, mountSettingsPreview } from '../components/settingsPreview.js';
import { openDebugLog } from '../debuglog.js';
import { effectsEnabled } from '../performance.js';
import { esc, attachTooltip } from '../components/tooltip.js';
import { wantsHighRes, artQualityStatus, pickHighResFolder, canPickFolder } from '../highResArt.js';
import { tierStatus, retryOffered, retryBuiltInArt, retryRunning } from '../artTier.js';
import { setTabRing, hasTabRing } from '../input.js';
import { renderAboutSection, renderChangelogSection } from './about.js';
import { AUDIO_DEFAULTS, resolveMusicEnabled } from '../audio.js';
import { openModal, button, settingRowOpenHtml, settingLabelStackHtml } from '../kit/index.js';
import { OpenConfirmationModal } from '../components/confirmationModal.js';
import { t, UiFullText } from '../strings.js';
import { settingsRowShowsHelp, stepCategory } from '../models/SettingsWorkspaceModel.js';
import {
  MarkStatusEvent,
  StatusEventAttribute,
  WatchSettingsRowHints,
} from '../settingsRowHint.js';
import { cardLevelsWithOverrides, cardSizingExport, cardSizingExportPath } from '../models/CardSizeModel.js';
import {
  ApplySeedPatch, BuildSeedPatch, CommitNumberRow, CreateSettingsDraftModel,
  ResolveNumberRow, TypedNumberRefusal,
} from '../models/SettingsDraftModel.js';
import { contentBundle } from '../../content/index.js';
import { pageDebug, promotionDebug, debugSwitch, setDebugEnabled } from '../buildChannel.js';
import { SETTINGS_DEFAULTS } from '../../content/settingsDefaults.js';
import { deckSettingsProblems } from '../../model/deckRules.js';
import { SEED_KEY, seedAfterChange } from '../../model/settingsDefaults.js';
import { renderSettingsSync } from '../components/settingsSync.js';
import { importOwnership, promotionProblem } from '../../model/settingsSync.js';
import { gateOpen } from '../../model/settingOverrides.js';
import { advancedConfigProblemRows, parseAdvancedConfigFile, isRetiredLegacySettingKey } from '../../model/advancedConfig.js';
import { CUSTOM_SCORING_STORAGE_KEY, SetCustomScoring } from '../../model/activeScoring.js';
import { saveAdvancedConfigFile, saveJsonFile } from '../services/saveJsonFile.js';
import {
  prologueScenePreset, prologueConfig, prologueSequence, prologueSlotPayload, prologueSlotChanges,
  prologueSettingKey, isPrologueSlot, prologueReorderChanges, prologueSceneCopy, prologueSceneClear,
  prologueFreeSlot, prologueStagedOrder, PROLOGUE_PREFIX, PROLOGUE_DEFAULTS,
} from '../../model/prologue.js';

const settingsDraft = CreateSettingsDraftModel();
export const offerUndo = (label, snapshot, seed = null) => settingsDraft.OfferUndo(label, snapshot, seed);
export const dropUndoOffer = () => settingsDraft.DropUndoOffer();
export const pendingUndo = (now = Date.now()) => settingsDraft.PendingUndo(now);
export const resetKeys = (settings, onChange, keys, label = 'Reset', { promoted = buildPromotion() } = {}) => settingsDraft.ResetKeys(settings, onChange, keys, label, { promoted });
export const seedPatch = BuildSeedPatch;
export const applySeedPatch = ApplySeedPatch;
export const resolveNumberRow = ResolveNumberRow;
export const typedNumberRefusal = TypedNumberRefusal;
export const commitNumberRow = CommitNumberRow;

// A CLIPBOARD WRITE OUTLIVES THE PANEL THAT STARTED IT, so the guard against a
// second export cannot live inside `renderSettings`. It did, and closing and
// reopening Settings handed the button a fresh `false` while the first write
// was still unsettled — two writes in flight again, free to land in either
// order, which is the one thing the guard exists to prevent. It belongs to the
// clipboard operation's lifetime, so it sits here.
//
// IT CARRIES NOTHING ELSE, AND THE REASON IS A CLAIM I GOT WRONG. It held the
// block and the settings bag that produced it, so a late landing could say
// whether that block was still the one on the sliders. I justified that with
// "there is ONE bag" — and there is not: `persistSettingsChange`
// (`src/main.js`) reassigns `activeSettings` from a fresh `saves.loadMeta()`
// on every change, and `loadMeta` returns a NEW object each call. A render
// therefore holds the bag it opened with, not the one in force later, so the
// comparison could report the opposite of the truth. A notice that cannot be
// made reliable should not be made at all, so the late landing now states only
// what is always true: the block on the clipboard is the one from that copy.
let exportWritePending = false;
// THE BAG IN FRONT OF THE USER, which is not the one a handler closed over.
// `persistSettingsChange` (`src/main.js`) reassigns `activeSettings` from a
// fresh `saves.loadMeta()` on every change, so each render opens with a
// DIFFERENT object: a panel writes into its own bag (`settings[key] = val`
// below) and therefore stays right about itself, while a handler left over
// from a CLOSED panel keeps reading a bag nobody writes to any more. Anything
// that asks "what do the sliders read NOW" has to ask the live panel, so the
// current render records itself here and the export's settlement reads this
// rather than its own closure.
let panelSettings = null;
// A NOTICE POSTED TO A CLOSED PANEL IS LOST, and the late clipboard landing is
// the only notice in this screen that can arrive after its panel has gone:
// `showSettingsNotice` finds no `[data-settings-host]` and returns. So the
// clipboard would be overwritten after the UI had said it was not, with the
// announcement that was supposed to cover exactly that dropped on the floor.
// It is held here instead and posted by the next render. The console gets it
// either way, because a panel that is never reopened must not swallow it.
let deferredCardSizeNotice = null;

// A row that holds no value of its own: a button, the fullscreen action, the
// opening's list editor. They are never exported and never reset, because
// there is nothing under their key to export or take away.
const CONTROL_ROW_TYPES = new Set(['button', 'action', 'sceneList']);

// Both Export buttons (Advanced and the Done prompt) write this same file: every stored setting.
function saveEveryStoredSetting(currentSettings)
{
  const includeKeys = SETTINGS_ROWS
    .filter((row) => !CONTROL_ROW_TYPES.has(row.type))
    .map((row) => row.key);
  return saveAdvancedConfigFile(currentSettings, {
    build: { contentVersion: contentBundle.version },
    includeKeys,
  });
}

/**
 * hiddenTuningKeys(settings, debug) → stored keys this build has no row for:
 * every row of a debug-only section (tuning or not — `creationAutoAdvance`, say),
 * and any `gameConfig.*` key no shown row carries. On a release build these
 * still apply, but nothing on screen can see or reset them — so the options
 * menu offers to clear them.
 */
// A dev or test build has every row even with Developer tools switched off
// (the switch only hides them), and boot seeds their promoted values there
// (promotionDebug), so nothing on it counts as hidden tuning to clear.
export function hiddenTuningKeys(settings = {}, debug = pageDebug() || promotionDebug()) {
  if (debug) return [];
  const hidden = releaseHidden();
  return Object.keys(settings).filter((key) => settings[key] !== undefined && hidden(key));
}

/** releaseHidden() → key => true when a release build shows no row for it. */
function releaseHidden() {
  const shown = new Set();
  const debugOnly = new Set();
  const advanced = categoryHandler('Advanced')?.rows || [];
  const releaseGroups = new Set(visibleAdvancedGroups(false).map((group) => group.id));
  for (const group of visibleAdvancedGroups(true)) {
    if (MOUNTED_ADVANCED_GROUPS[group.id]) continue;
    const into = releaseGroups.has(group.id) ? shown : debugOnly;
    for (const sub of cachedSubgroups(advanced, group.id)) for (const row of sub.rows) into.add(row.key);
  }
  for (const row of SETTINGS_ROWS) if (GENERAL_GROUPS.includes(row.cat) || row.cat === 'Accessibility' || row.modal) shown.add(row.key);
  return (key) => !shown.has(key) && (debugOnly.has(key) || key.startsWith('gameConfig.'));
}

/**
 * promotionFor(defaults, debug) → the promotion this build applies. A release
 * build never applies a value it has no row for (the player could neither see
 * nor reset it), so those keys are left out there — and a value an earlier
 * promotion seeded for one is withdrawn by the seed's own "dropped key" rule.
 */
export function promotionFor(defaults, debug = promotionDebug()) {
  if (debug) return defaults;
  const hidden = releaseHidden();
  const values = Object.fromEntries(Object.entries(defaults?.values || {}).filter(([key]) => !hidden(key)));
  return { ...defaults, values };
}

/**
 * buildPromotion(debug) → the promoted values this build applies: what a
 * Reset goes back to. On a release build that leaves out every row it does
 * not show, as boot does, so no Reset reinstalls hidden tuning.
 */
function buildPromotion(debug = promotionDebug()) {
  if (debug) return PROMOTED_DEFAULTS;
  return releasePromotion ??= Object.freeze(promotionFor(SETTINGS_DEFAULTS, false).values);
}
let releasePromotion = null;

/** The owner's promoted defaults, by setting key (tools/settings-defaults.mjs). */
const PROMOTED_DEFAULTS = Object.freeze({ ...(SETTINGS_DEFAULTS.values || {}) });

/** settingsRows() → every row this screen draws (the sync profile's key list). */
export function settingsRows() { return SETTINGS_ROWS; }

// The row table is data (models/SettingsRowsModel.js); the few lines it cannot
// compute without the live page or this screen's own resolvers come from here.
bindSettingsRowHooks({ musicEnabledCondition, artQualityHtml, appliedHtml, tapCostHtml, numberAppliedHtml });
export { resolveGraceRefill };


// ---- categories: a heading is DERIVED from what is under it (#78) ----------
//
// This used to be a hand-written list of six names, and `renderSettings` looked
// up `SETTINGS_ROWS.filter(r => r.cat === cat)`. A name in that list with no rows and no
// section rendered a LONE HEADING — the author did the data-driven thing and got
// a promise with nothing behind it, in silence.
//
// So the list is no longer authored. A category EXISTS because something is
// filed under it: a `cat:` on a row, or a section below. What stays authored is
// the ORDER, which is a design decision and not derivable — and a name in the
// order that nothing files under is a defect that fails by name at boot
// (assertSurfaces, src/ui/surfaces.js), not a heading over nothing.
//
// Adding a settings row under a brand-new category needs NO edit here: the
// heading appears, after the ordered ones, in the order its first row appears.
//
// SECTIONS are categories whose contents are code rather than rows.
// Profile is a title-screen route; Settings no longer duplicates that drawer.
// About carries the AI-use acknowledgement, rendered from its one home in
// src/content/aiDisclosure.js — the same text the store page shows (#69).
//
// `tip` IS THE ONE THING A SECTION HAS TO WRITE, and it is the honest edge of
// clause 7 on this screen. A category made of rows derives its tooltip from the
// rows filed under it — the author writes nothing. A section has no rows to
// read, so its one sentence is authored here, where its code already is. That
// is Law 0 clause 2 exactly: a section is a WORD, not a row, and a word costs
// an edit. Say it out loud rather than pretend the whole screen is free.
const SECTIONS = {
  Changelog: { mount: 'set-changelog-mount', needs: null,
    tip: 'Newest player-visible changes first.' },
  About: { mount: 'set-about-mount', needs: null,
    tip: 'Version, credits, and how AI was used to make this game.' },
};

const ADVANCED_GROUPS = Object.freeze([
  // ---- ONE HOME PER SETTING (owner, 2026-09-23) ----------------------------
  //
  // "a lot of the advanced settings have settings duplicated in multiple
  // sections making it hard to tell which does what." Sixteen tabs became
  // thirteen, read top to bottom as: the run's content (opening, character,
  // combat, hand, defence, rewards, equipment, world), then how it is drawn
  // (interface, battlefield, layout), then files and diagnostics.
  //
  //   Rules      gone — its skills, talents and XP went to Progression, its
  //              relic values to Equipment, rest / co-op / gauntlet / endless
  //              to World, costs and deck limits to Combat.
  //   Gameplay   gone — each preference joined the subject it changes.
  //   Tuning     gone — the swap-cost rule sits with the swap-cost numbers.
  //   Card size  folded into Layout with the wireframe and window sizes: every
  //              "how big is it drawn" control in one tab.
  //   Debug      folded into Import, export & debug.
  //
  // Where two rows still touch one quantity (the tier dial and each stat's
  // own tier; the legacy poise meter and the ratings breaks; the fallback hand
  // size and the hand rules) they now share a topic and the row note names
  // the winner. Rows that moved nothing are retired: off the screen, still
  // importable.
  //
  // A retired tab id resolves through `activeAdvancedGroup`, so a profile that
  // last had "Rules" open lands on the first tab rather than a blank panel.
  { id: 'Opening', label: t('settings.group.Opening'), tip: UiFullText('settings.group.Opening') },
  // Progression, Rewards, Equipment and World went with their rows (owner, 2026-11-20):
  // Core 2 drew none of them, and their values are authored content now.
  { id: 'Deck', label: t('settings.group.Deck'), tip: UiFullText('settings.group.Deck') },
  // The four Range rules moved here from General › Combat (owner, 2026-11-20): they change the
  // next run's rules, not how a fight looks.
  { id: 'Range', label: t('settings.group.Range'), tip: UiFullText('settings.group.Range') },
  // The four map rows, split from Interface (owner, 2026-11-20).
  { id: 'Map', label: t('settings.group.Map'), tip: UiFullText('settings.group.Map') },
  { id: 'Interface', label: t('settings.group.Interface'), tip: UiFullText('settings.group.Interface') },
  { id: 'Text', label: t('settings.group.Text'), tip: UiFullText('settings.group.Text') },
  { id: 'Export', label: t('settings.group.Export'), tip: UiFullText('settings.group.Export') },
  // Author and QA dials (owner, 2026-11-20): the wireframe choices, card sizes and their export,
  // the settings window and the creation shortcut. Dev and test builds only.
  { id: 'Developer', label: t('settings.group.Developer'), tip: UiFullText('settings.group.Developer') },
  { id: 'Sync', label: t('settings.group.Sync'), tip: UiFullText('settings.group.Sync') },
  { id: 'Changelog', label: t('settings.group.Changelog'), tip: UiFullText('settings.group.Changelog') },
  { id: 'About', label: t('settings.group.About'), tip: UiFullText('settings.group.About') },
]);

// ---- DEBUG-ONLY SECTIONS (owner, 2026-09-24) --------------------------------
// "most of the advanced features probably should be locked behind a debug flag
// that should only appear in dev and test builds. main should not have them."
// A release build keeps the player-facing parts of Advanced — how the map, HUD,
// cards and lore text look and confirm — plus Changelog and About. Every
// tuning, rules, layout, import/export, diagnostics and sync section is shown
// only where `pageDebug()` is true (src/ui/buildChannel.js says where that is).
// Stored values are untouched either way: hiding a section changes what is
// drawn, never what a profile holds.
// Deck (SPEC §14.1) is a player choice, not tuning: Play in deck order is its
// one row (the editor's limits are authored in content/deckRules.js). Range is dev and
// test only (owner, 2026-11-20): release players lose the four rows; the values stay.
export const RELEASE_ADVANCED_GROUP_IDS = Object.freeze(['Deck', 'Map', 'Interface', 'Text', 'Changelog', 'About']);
/** Groups with their own mounted panel instead of rows. */
const MOUNTED_ADVANCED_GROUPS = Object.freeze({ Changelog: 'set-changelog-mount', About: 'set-about-mount', Sync: 'set-sync-mount' });

/**
 * switchHtml({ label, on, key, attrs }) → a boolean setting as a real checkbox with role="switch" (owner,
 * 2026-10-26). The input is the control: native keyboard (Space), the browser's own checked state and a
 * visible focus ring on its track; the label text is read from the row, not from an aria-label copy.
 * `attrs` is already-escaped extra attributes (data-key, data-action, aria-describedby, disabled).
 */
function switchHtml({ label, on, attrs = '' }) {
  return `<label class="as-switch"><input type="checkbox" role="switch" class="as-switch-input toggle"${on ? ' checked' : ''}${attrs}>`
    + `<span class="as-switch-track" aria-hidden="true"><span class="knob"></span></span><span class="sr-only">${esc(stripTags(label))}</span></label>`;
}

/**
 * EffectsModalHtml(settings) → the Effects modal body (owner, 2026-11-19): the master
 * switch, then "Visual effects" (greyed while the master is off; the values are kept),
 * then "Fighter motion" and "Blur and shadows" (both independent of the master). Rows are the `modal: 'effects'`
 * rows of SETTINGS_ROWS drawn by settingsRowHtml, so they look and save like any row.
 */
export function EffectsModalHtml(settings) {
  const rows = SETTINGS_ROWS.filter((row) => row.modal === 'effects');
  const on = effectsEnabled(settings);
  const list = (shown) => `<div class="set-card-list">${shown.map((row) => settingsRowHtml(settings, row)).join('')}</div>`;
  const section = (id, heading, note, off) => {
    const shown = rows.filter((row) => row.modalSection === id);
    if (!shown.length) return '';
    return `<section class="set-topic set-effects-section" data-effects-section="${id}"${off ? ' data-off="1"' : ''}>`
      + `<h4 class="set-subsection-heading">${esc(heading)}</h4>${note ? `<p class="set-note">${esc(note)}</p>` : ''}${list(shown)}</section>`;
  };
  return list(rows.filter((row) => !row.modalSection))
    + section('visual', t('settings.effects.visual'), on ? '' : t('settings.effects.visualOff'), !on)
    + section('motion', t('settings.effects.motion'), t('settings.effects.motionNote'), false)
    + section('surface', t('settings.effects.surface'), t('settings.effects.surfaceNote'), false);
}

/**
 * OpenEffectsModal({ settings, onChange, opener }) — the modal the Combat › Effects
 * button opens, through the shared OpenSettingsGroupModal. The body redraws so the
 * greyed section and the button face follow the master switch.
 */
export function OpenEffectsModal({ settings, onChange, opener = document.activeElement }) {
  return OpenSettingsGroupModal({
    settings, onChange, opener,
    buttonKey: 'effectsMenu',
    title: t('settings.row.effects'),
    className: 'set-effects-modal',
    bodyClassName: 'set-body set-effects-body',
    bodyHtml: EffectsModalHtml,
    afterDraw: (host) => {
      host.querySelectorAll('[data-effects-section][data-off] :is(input, button, select)').forEach((control) => { control.disabled = true; });
    },
  });
}

// ---- settings-group modals (owner, 2026-11-20) -------------------------------
// A cluster of closely related rows can live behind one button row that opens
// its own window, like Effects. AdvancedGroupModal (models/AdvancedSettingsGroups.js)
// says which window a row lives in; the Advanced panel draws one button row in
// their place (SettingsGroupButtonRow), and search, reset, export and release
// visibility still see every row. The window wires switches, chips, drop-downs,
// number fields, text fields and the panel's own buttons (`wireButtons`).
const topicSection = (row) => { const id = AdvancedRowTopic(row); return { id, label: id }; };
const SETTINGS_GROUP_MODALS = Object.freeze({
  wireframes: Object.freeze({
    labelId: 'settings.groupModal.wireframes',
    // One section per catalogue family, keyed by its stable id and headed by its rewordable
    // label: two families that share a label stay two sections.
    section: (row) => ({ id: row.wireframeTopic || '', label: row.wireframeTopicLabel || row.wireframeTopic || '' }),
  }),
  cardSize: Object.freeze({ labelId: 'settings.groupModal.cardSize', section: null }),
  text: Object.freeze({ labelId: 'settings.group.Text', section: topicSection }),
  interface: Object.freeze({ labelId: 'settings.group.Interface', section: topicSection }),
  // Quoted: the bundler reads any line that starts with the word export as a module export.
  'export': Object.freeze({ labelId: 'settings.group.Export', section: topicSection }),
});

/** SettingsGroupRows(id) → the Advanced rows behind group modal `id`, in table order. */
export function SettingsGroupRows(id) {
  return SETTINGS_ROWS.filter((row) => row.cat === 'Advanced' && AdvancedGroupModal(row) === id);
}

/** SettingsGroupLabel(row) → the name of the window an Advanced row lives in, or '' when it is in the panel. */
export function SettingsGroupLabel(row) {
  const id = AdvancedGroupModal(row);
  return id && SETTINGS_GROUP_MODALS[id] ? t(SETTINGS_GROUP_MODALS[id].labelId) : '';
}

/** SettingsGroupButtonRow(id) → the button row that opens group modal `id`: its face says how many rows differ from default. */
export function SettingsGroupButtonRow(id) {
  const spec = SETTINGS_GROUP_MODALS[id];
  return {
    cat: 'Advanced', key: `groupModal.${id}`, type: 'button', label: t(spec.labelId), note: UiFullText(spec.labelId),
    btn: (settings = {}) => {
      const changed = SettingsGroupRows(id).filter((row) => rowModified(settings, row)).length;
      return changed ? t('settings.groupModal.changed', { count: changed }) : t('settings.groupModal.allDefault');
    },
  };
}

/** SettingsGroupModalHtml(settings, id) → the body of group modal `id`: its rows, sectioned by the spec's `section`. */
export function SettingsGroupModalHtml(settings, id) {
  const spec = SETTINGS_GROUP_MODALS[id];
  const sections = new Map();
  for (const row of SettingsGroupRows(id)) {
    const { id: sectionId, label } = spec.section ? spec.section(row) : { id: '', label: '' };
    if (!sections.has(sectionId)) sections.set(sectionId, { label, rows: [] });
    sections.get(sectionId).rows.push(row);
  }
  return [...sections].map(([sectionId, { label, rows }]) => `<section class="set-topic set-group-modal-section" data-group-section="${esc(sectionId)}">`
    + (label ? `<h4 class="set-subsection-heading">${esc(label)}</h4>` : '')
    + `<div class="set-card-list">${rows.map((row) => settingsRowHtml(settings, row)).join('')}</div></section>`).join('');
}

// The open settings windows, each as its redraw. Every one draws from the panel's own settings
// object, so after an import changes that object, redrawing shows the imported values.
const OPEN_SETTINGS_WINDOWS = new Set();
/** RegisterSettingsWindow(redraw) → unregister: an open settings window joins RedrawSettingsWindows. */
export function RegisterSettingsWindow(redraw) {
  OPEN_SETTINGS_WINDOWS.add(redraw);
  return () => OPEN_SETTINGS_WINDOWS.delete(redraw);
}
/** RedrawSettingsWindows() → how many open settings windows were redrawn. */
export function RedrawSettingsWindows() {
  for (const redraw of [...OPEN_SETTINGS_WINDOWS]) redraw();
  return OPEN_SETTINGS_WINDOWS.size;
}

/**
 * OpenSettingsGroupModal({ settings, onChange, opener, buttonKey, title, bodyHtml, ... }) — the one
 * helper behind every settings button that opens its own modal (Effects, the Advanced group modals).
 * Every change goes through the same `onChange` the Settings rows use (persistSettingsChange); the
 * body redraws, focus stays on the control used, the opening button's face follows, and closing
 * returns focus to that button (found again by `buttonKey` if the panel was redrawn meanwhile).
 */
export function OpenSettingsGroupModal({ settings, onChange, opener = document.activeElement, buttonKey, title, bodyHtml,
  className = 'set-group-modal', bodyClassName = 'set-body set-group-modal-body', afterDraw = null, wireButtons = null }) {
  let host = null;
  const refreshButton = () => {
    const row = rowByKey(buttonKey) || (buttonKey.startsWith('groupModal.') ? SettingsGroupButtonRow(buttonKey.slice('groupModal.'.length)) : null);
    if (!row || typeof row.btn !== 'function') return;
    document.querySelectorAll(`[data-btn="${CSS.escape(buttonKey)}"]`).forEach((btn) => { btn.textContent = row.btn(settings); });
  };
  const commit = (key, value) => {
    settings[key] = value;
    onChange({ [key]: value });
    draw(key, value);
  };
  const refusals = new Map();
  const paintRefusals = () => { if (host) paintConfigProblems(host, settings, [...refusals].map(([key, message]) => ({ keys: [key], message }))); };
  const draw = (focusKey = null, focusValue = null) => {
    if (!host) return;
    host.innerHTML = bodyHtml(settings);
    afterDraw?.(host);
    paintRefusals();
    host.querySelectorAll('.toggle[data-key]').forEach((box) => {
      box.addEventListener('change', () => commit(box.dataset.key, box.checked));
    });
    host.querySelectorAll('.choice[data-key]').forEach((btn) => {
      btn.addEventListener('click', () => commit(btn.dataset.key, btn.dataset.val));
    });
    host.querySelectorAll('.set-choice-select[data-key]').forEach((select) => {
      select.addEventListener('change', () => commit(select.dataset.key, select.value));
    });
    // Number fields commit as the panel's do: through commitNumberRow, on change or blur (never per
    // keystroke), and the steppers through wireStepper. The value is written back into every input
    // of the row; the body is not redrawn, so a held stepper keeps repeating.
    host.querySelectorAll('.num-wrap').forEach((wrap) => {
      const field = wrap.querySelector('.set-num');
      const row = field && rowByKey(field.dataset.key);
      if (!row) return;
      const commitNumber = (raw) => {
        const { value, refusal } = commitNumberRow(settings, row, raw);
        for (const input of wrap.querySelectorAll('input')) input.value = String(value);
        settings[row.key] = value;
        onChange({ [row.key]: value });
        // The clamp says so, as in the panel: the row shows why the typed number was not kept.
        if (refusal) refusals.set(row.key, refusal); else refusals.delete(row.key);
        paintRefusals();
        refreshButton();
      };
      field.addEventListener('change', () => commitNumber(field.value));
      field.addEventListener('blur', () => commitNumber(field.value));
      wireStepper(wrap, { read: () => resolveNumberRow(settings, row), commit: commitNumber, min: row.min, max: row.max, step: row.step ?? 1, stepFor: (v) => buttonStep(row, v) });
    });
    host.querySelectorAll('.set-text[data-key]').forEach((input) => {
      const commitText = () => {
        const value = input.value.trim();
        // A blur with nothing typed saves nothing, so a field cannot write back what it showed.
        if (value === (settings[input.dataset.key] ?? '')) return;
        settings[input.dataset.key] = value;
        onChange({ [input.dataset.key]: value });
        refreshButton();
      };
      input.addEventListener('change', commitText);
      input.addEventListener('blur', commitText);
    });
    host.querySelectorAll('[data-reset-key]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.resetKey;
        await resetKeys(settings, onChange, [key], `${stripTags(rowByKey(key)?.label || key)} reset`);
        draw(key);
      });
    });
    // The panel's own buttons (export, import, command log, copy card sizes) keep their one handler.
    wireButtons?.(host);
    refreshButton();
    if (focusKey) {
      // Focus stays on the control that was used: the clicked choice, else the row's first control.
      const rowSelector = `[data-row-key="${CSS.escape(focusKey)}"]`;
      const chosen = typeof focusValue === 'string' ? host.querySelector(`${rowSelector} [data-key][data-val="${CSS.escape(focusValue)}"]`) : null;
      (chosen || host.querySelector(`${rowSelector} [data-key]`))?.focus({ preventScroll: true });
    }
  };
  // An import redraws every open window with the panel (RedrawSettingsWindows), so no field still
  // shows, and could save back, a value the import replaced.
  const unregister = RegisterSettingsWindow(() => draw());
  return openModal({
    size: 'sm',
    className,
    title,
    bodyClassName,
    body: (node) => { host = node; draw(); },
    opener,
    onClose: () => {
      unregister();
      // The panel may have been redrawn while the modal was open; then the opener is gone and
      // focus goes back to the same button in the new panel.
      if (opener?.isConnected) return;
      setTimeout(() => document.querySelector(`[data-btn="${CSS.escape(buttonKey)}"]`)?.focus({ preventScroll: true }), 0);
    },
  });
}

/**
 * AdvancedTopicRowsHtml(settings, rows, groupId, topicId) → an Advanced topic's rows, with every
 * cluster behind a group modal drawn once, as its button row, where its first row would sit.
 */
export function AdvancedTopicRowsHtml(settings, rows, groupId, topicId) {
  const drawn = new Set();
  return rows.map((row) => {
    const id = AdvancedGroupModal(row);
    if (!id || !SETTINGS_GROUP_MODALS[id]) return settingsRowHtml(settings, compactAdvancedRow(row, groupId, topicId));
    if (drawn.has(id)) return '';
    drawn.add(id);
    return settingsRowHtml(settings, SettingsGroupButtonRow(id));
  }).join('');
}

/** OpenSettingsGroup({ id, settings, onChange, opener, wireButtons }) — opens Advanced group window `id`. */
export function OpenSettingsGroup({ id, settings, onChange, opener = document.activeElement, wireButtons = null }) {
  return OpenSettingsGroupModal({
    settings, onChange, opener, wireButtons,
    buttonKey: `groupModal.${id}`,
    title: t(SETTINGS_GROUP_MODALS[id].labelId),
    bodyHtml: (current) => SettingsGroupModalHtml(current, id),
  });
}

/**
 * developerSwitchHtml() → the Developer tools switch drawn above every
 * Advanced section: a toggle on dev, test and unrecognised builds, and nothing
 * at all on the 1.0 release builds, where the tools stay off (owner,
 * 2026-09-27).
 */
export function developerSwitchHtml(state = debugSwitch()) {
  if (state.hidden) return '';
  const label = 'Developer tools';
  return '<div class="as-row setting set-row set-developer-switch" data-row-key="developerTools">'
    + `<span class="as-labelstack"><span class="set-label-line"><span class="ls-label">${label}</span></span><span class="ls-hint set-note">${esc(state.note)}</span></span>`
    + `<span class="r-trail">${switchHtml({ label, on: state.on, attrs: ' data-developer-switch' })}</span></div>`;
}

/** visibleAdvancedGroups(debug) → the Advanced sections this build shows. */
export function visibleAdvancedGroups(debug = pageDebug(), profile = null, nextProfile = null) {
  const groups = debug ? ADVANCED_GROUPS : ADVANCED_GROUPS.filter((group) => RELEASE_ADVANCED_GROUP_IDS.includes(group.id));
  return profile ? groups.filter(group => MOUNTED_ADVANCED_GROUPS[group.id] || cachedSubgroups(SETTINGS_ROWS, group.id, profile, nextProfile).length) : groups;
}

/** The key the chosen category rides in. `meta.settings` is a free bag. */
const CAT_KEY = 'settingsCategory';
const ADVANCED_CAT_KEY = 'settingsAdvancedCategory';

/**
 * activeAdvancedGroup(settings) → the Advanced group actually on screen.
 *
 * ONE RESOLUTION, READ BY BOTH DOORS. The painter fell back to the first group
 * when the stored id no longer existed and never wrote the fallback back, so
 * "Class defaults" — a tab this change retired — stayed in the profile. The
 * reset button then read the RAW stored value, asked for the subgroups of a
 * group that is gone, got none, reset zero keys and said nothing. Anyone whose
 * last-open tab was that one met it on first launch of the new build.
 */
export const ADVANCED_GROUP_IDS = Object.freeze(ADVANCED_GROUPS.map((group) => group.id));

export function activeAdvancedGroup(settings, profile = null, nextProfile = null) {
  const stored = settings?.[ADVANCED_CAT_KEY];
  const shown = visibleAdvancedGroups(pageDebug(), profile, nextProfile);
  return shown.some((group) => group.id === stored) ? stored : shown[0].id;
}

/** storedAdvancedTopic(settings, groupId) → the topic id a tab opens on, or undefined for its first. */
export function storedAdvancedTopic(settings, groupId) {
  return settings?.[`settingsAdvancedSubgroup.${groupId}`];
}

export const CATEGORY_ORDER = ['General', 'Accessibility', 'Advanced'];

// The groups the General tab's first picker offers, in the order it offers
// them. ONE HOME: the tab's row filter, the picker, the stored-value migration
// and Reset-this-group all read this list, and a fifth group is one entry here
// plus a branch in `generalGroups`. They were four separate `['Display',
// 'Audio']` literals before Combat existed, which is four places for a fifth
// group to be forgotten in.
// Custom sections declare their stored keys for group reset and Reset all.
// Their controls own validation and persistence rather than ordinary row widgets.
export const CUSTOM_GENERAL_GROUPS = Object.freeze({
  'Game rules': Object.freeze(['newGameProfile', 'importedGameProfile']),
});
export const GENERAL_GROUPS = ['Display', 'Combat', 'Audio', ...Object.keys(CUSTOM_GENERAL_GROUPS)];

/** The General group a stored value names, or the first one. Never undefined:
 *  a bag written by an older build can hold a group this one dropped. */
export function generalGroup(settings) {
  return GENERAL_GROUPS.includes(settings?.settingsGeneralCategory)
    ? settings.settingsGeneralCategory : GENERAL_GROUPS[0];
}

// W1a names the first category Display, as its id already is. (It read "Game"
// from f17d9a2e; restoring that is one entry here.)
const CATEGORY_LABELS = { 'Game rules': t('gameProfile.settings.title') };

function categoryLabel(cat) {
  return CATEGORY_LABELS[cat] || cat;
}

/**
 * categoryHandler(cat) → what will render under that heading, or null.
 *
 * Null is the whole point: it is the difference between a heading with contents
 * and a heading with a promise. assertSurfaces() turns null into a named boot
 * failure; nothing here guesses.
 */
export function categoryHandler(cat) {
  // A `modal` row draws only inside its modal (the Effects button opens it), never in a list.
  if (cat === 'General') return { rows: SETTINGS_ROWS.filter(row => GENERAL_GROUPS.includes(row.cat) && !row.retired && !row.modal) };
  if (SECTIONS[cat]) return SECTIONS[cat];
  const rows = SETTINGS_ROWS.filter((r) => r.cat === cat && !r.retired && !r.modal);
  return rows.length ? { rows } : null;
}

/**
 * filedCategories() → every category something is actually FILED under: a row's
 * `cat`, or a SECTIONS key. The DERIVED half of this set.
 *
 * Exported because it is one of the set's two homes and surfaces.js now asks
 * each home for its own members rather than asking the set for a union (Vira,
 * re-gate of #78: a guard proven over one home must be re-proven when the set
 * gains a second — with one union, `CATEGORY_ORDER = []` left six categories,
 * a green verdict, and the only authored fact about this screen silently gone).
 * It is a read of the rows, not a copy of them: `settingsCategories()` below is
 * derived from it, so the two cannot drift.
 */
export function filedCategories() {
  return ['General', 'Accessibility', 'Advanced'];
}

/** Every category that exists, in the order it is drawn. Derived, one home. */
export function settingsCategories() {
  const found = filedCategories();
  // An authored name nothing files under is KEPT in place, not dropped: dropping
  // it is the silence again. It renders its own defect and assertSurfaces names
  // it. Anything filed under a name the order does not mention goes last.
  return [...CATEGORY_ORDER, ...found.filter((c) => !CATEGORY_ORDER.includes(c))];
}

/**
 * categoryTip(cat) → the sentence a tab says on hover AND on the pad's focus
 * cursor (Law 3 clause 4). DERIVED for a category of rows, authored for a
 * section.
 *
 * It answers the question the tabs create. Six names hide five sixths of the
 * screen, and the player's question stops being "what is under this heading"
 * and becomes "WHICH TAB HOLDS THE THING I CAME FOR". Counting the rows and
 * naming the first few of them answers exactly that, and it costs an author
 * nothing — the labels are already written, once, on the rows.
 *
 * Three labels, then an ellipsis: enough to recognise, short enough to finish.
 */
export function categoryTip(cat) {
  if (cat === 'Advanced') return pageDebug() ? 'Optional gameplay rules, tuning, diagnostics, sync, and the changelog.' : 'Map, HUD and card appearance, lore text, the changelog and About.';
  const h = categoryHandler(cat);
  if (!h) return `Nothing is filed under "${cat}".`;
  if (h.mount) return h.tip || `The ${cat} section.`;
  const labels = h.rows.map((r) => r.label);
  const n = labels.length;
  const shown = labels.slice(0, 3).join(', ');
  return `${n} setting${n === 1 ? '' : 's'} — ${shown}${n > 3 ? '…' : ''}`;
}

// Resolve a stored value against its default (defaults keep settings sparse).
function valueOf(settings, row) {
  if (row.resolve) return row.resolve(settings);
  return row.def ? settings[row.key] !== false : settings[row.key] === true;
}

export function musicEnabledCondition(settings = {}) {
  if (!resolveMusicEnabled(settings)) return 'Music off · sound effects unchanged.';
  if (settings.muteAudio === true) return 'Music on · all audio muted.';
  const volume = typeof settings.musicVolume === 'number'
    ? settings.musicVolume
    : AUDIO_DEFAULTS.musicVolume;
  return `Music on · volume ${volume}%.`;
}


const ARMAMENTS_PLACEMENT_KEY = 'armamentsPhonePlacement';
const ARMAMENTS_PRESENTATION_KEY = 'armamentsPresentation';

// A stored armaments choice stands only when balanceUi.json still lists it.
function resolveArmamentsChoice(settings, key)
{
  const setting = UI_DEFAULTS.armaments[key];
  const stored = settings[key];
  return setting.choices.includes(stored)
    ? stored
    : setting.def;
}

export function resolveArmamentsPresentation(settings = {})
{
  return resolveArmamentsChoice(settings, ARMAMENTS_PRESENTATION_KEY);
}

export function resolveArmamentsPhonePlacement(settings = {})
{
  return resolveArmamentsChoice(settings, ARMAMENTS_PLACEMENT_KEY);
}

function rowNote(settings, row) {
  return typeof row.note === 'function' ? row.note(settings) : row.note;
}

const FULLSCREEN_ROW_TEXT_ID = 'settings.row.fullscreen';
const FULLSCREEN_UNSUPPORTED_TEXT_ID = 'settings.fullscreen.unsupported';
const FULLSCREEN_REFUSED_TEXT_ID = 'settings.fullscreen.refused';

// A supported browser repeats the row's own note, so its hover text says it once.
function fullscreenStatusText(supported)
{
  return supported
    ? UiFullText(FULLSCREEN_ROW_TEXT_ID)
    : UiFullText(FULLSCREEN_UNSUPPORTED_TEXT_ID);
}

// Unsupported is drawn, not hover-only: it explains why the switch is off.
function unsupportedFullscreenStatusHtml(key)
{
  const id = `set-${esc(key)}-status`;
  const eventAttribute = StatusEventAttribute(true);
  const text = esc(fullscreenStatusText(false));
  return `<span class="ls-hint set-note" id="${id}" data-fullscreen-status`
    + ` aria-live="polite"${eventAttribute}>${text}</span>`;
}

// ---- A ROW THAT DOES NOTHING RIGHT NOW IS DISABLED, AND SAYS WHY ----------
//
// (owner, 2026-09-23: "Disable fields if toggle isn't on.") `gates` on a row
// (model/advancedConfig.js, model/startingStatConfig.js) name the switch that
// decides whether it takes effect. While any gate is closed the row's controls
// are disabled and a line under its label says which switch opens it; an
// override row also shows the value it is inheriting in place of its own, so
// the number on screen is always the number in force. Its own stored value is
// kept, and comes back when the switch does.
const GATED_ROWS = SETTINGS_ROWS.filter((row) => row.gates?.length);
const rowByKey = (key) => SETTINGS_ROWS.find((row) => row.key === key);

function inheritedValue(gate, settings) {
  if (gate.inherited) return gate.inherited(settings);
  if (!gate.inheritedKey) return undefined;
  const row = rowByKey(gate.inheritedKey);
  return Object.hasOwn(settings, gate.inheritedKey) ? settings[gate.inheritedKey] : row?.def;
}

export function gateSentence(gate, settings) {
  const switchRow = rowByKey(gate.key);
  const name = `“${switchRow?.label || gate.key}”`;
  if (gate.own) {
    const value = inheritedValue(gate, settings);
    const from = gate.inheritedKey ? `“${rowByKey(gate.inheritedKey)?.label || gate.inheritedKey}”` : 'the authored value × the multiplier';
    return `Following ${from}${value === undefined ? '' : ` (${value})`}. Turn on ${name} to set this one.`;
  }
  if (gate.when === false) return `Used only while ${name} is off.`;
  if (gate.when === undefined || gate.when === true) return `Used only while ${name} is on.`;
  const label = switchRow?.choiceLabels?.[gate.when] || gate.when;
  return `Used only while ${name} is set to ${String(label).toUpperCase()}.`;
}

export function closedGate(settings, row) {
  return (row.gates || []).find((gate) => !gateOpen(settings, gate, rowByKey)) || null;
}

// The number field remains the stepper's lock. Mirror only that field on its
// wrapper so CSS does not search every input mutation with a relational rule.
export function setSettingsControlDisabled(control, disabled) {
  control.disabled = !!disabled;
  control.setAttribute('aria-disabled', String(!!disabled));
  if (control.tagName !== 'INPUT' || control.type !== 'number') return;
  const stepper = control.closest('[data-stepper]');
  if (!stepper) return;
  const value = String(!!control.disabled);
  if (stepper.dataset.numberDisabled !== value) stepper.dataset.numberDisabled = value;
}

export function refreshGates(container, settings) {
  const controls = new Map();
  for (const el of container.querySelectorAll('[data-key]')) {
    if (!controls.has(el.dataset.key)) controls.set(el.dataset.key, []);
    controls.get(el.dataset.key).push(el);
  }
  for (const row of GATED_ROWS) {
    const els = controls.get(row.key);
    if (!els) continue;
    const closed = closedGate(settings, row);
    const inherited = closed?.own ? inheritedValue(closed, settings) : undefined;
    for (const el of els) {
      setSettingsControlDisabled(el, closed);
      if (el.tagName !== 'INPUT' || el.type === 'checkbox' || el.type === 'color') continue;
      if (closed && inherited !== undefined) {
        el.value = String(inherited);
        el.dataset.showingInherited = '1';
      } else if (!closed && el.dataset.showingInherited) {
        delete el.dataset.showingInherited;
        el.value = String(settings[row.key] ?? row.def);
      }
    }
    const wrapper = els[0].closest('.set-row');
    if (!wrapper) continue;
    wrapper.classList.toggle('set-row-gated', !!closed);
    let hint = wrapper.querySelector('.set-gate-note');
    if (closed) {
      if (!hint) {
        hint = (wrapper.ownerDocument || document).createElement('span');
        hint.className = 'ls-hint set-note set-gate-note';
        (wrapper.querySelector('.as-labelstack') || wrapper).append(hint);
      }
      hint.textContent = gateSentence(closed, settings);
      hint.hidden = false;
    } else if (hint) hint.hidden = true;
  }
}

function refreshConditionNotes(container, settings) {
  container.querySelectorAll('[data-setting-condition]').forEach((node) => {
    const row = SETTINGS_ROWS.find((candidate) => candidate.key === node.dataset.settingCondition);
    if (row) node.textContent = rowNote(settings, row);
  });
}

// Save data keeps legacy negative keys such as `muteAudio`; controls should
// still describe the positive effect players are choosing. Invert only here.
function controlOn(settings, row) {
  const storedOn = valueOf(settings, row);
  return row.positiveWhen === false ? !storedOn : storedOn;
}

/**
 * settingOn(settings, key) → is this boolean setting ON, given a sparse store?
 *
 * Exported because a default lives in exactly one place — the `def` field on the
 * row above — and everything else asks. Stored settings are sparse (an untouched
 * key is simply absent), so "is it on" is not `!!settings[key]`: it depends on
 * the default, and the polarity inverts with it. `def: false` must be read as
 * `=== true`; `def: true` must be read as `!== false`. Writing that test out by
 * hand at the point of use means the default is recorded twice, once here and
 * once as a comparison operator somewhere else — and the two are only ever
 * checked by a human noticing that the toggle in Settings disagrees with the
 * screen. That is the second copy this project keeps finding. This function is
 * the one home.
 *
 * NOT YET the one home for every toggle: applyDisplaySettings in src/main.js
 * still hand-writes the polarity for useSprites, reducedMotion, screenShake,
 * controlHints, colorblindSafe, reduceFlashes, readableHeadings, mapHeaderRelics
 * and mapHeaderSeed. Those are all still `def:`-agreeing today, and converting
 * them is a mechanical change I deliberately did not make in the same commit as
 * a default flip: one wrong polarity there silently changes a different default,
 * and nothing in the suite would catch it. Convert them when someone next has a
 * reason to touch that function, one at a time.
 */
export function settingOn(settings, key) {
  const row = SETTINGS_ROWS.find((r) => r.key === key);
  if (!row) throw new Error(`settingOn: no settings row named '${key}'`);
  return valueOf(settings || {}, row);
}

/**
 * compactRowLabel(label, topic) → the label with the leading subjects the tab
 * already names taken off.
 *
 * The row owns its full label; a tab is a heading, and a heading repeated in
 * every line beneath it is noise. "Reaver — Strength" under the Reaver tab is
 * "Strength"; "Levels · Enemy Scaling · HP — Per level" under Enemy scaling is
 * "HP — Per level". Nothing is invented and nothing is recased: this only ever
 * removes whole leading subjects, and only when they ARE the tab.
 *
 * A TAB NAME CAN SPAN SEVERAL SUBJECTS, and comparing one at a time missed
 * every such tab. `Equipment drops` is one heading over rows that read
 * "Equipment · Drops — Enabled": no single subject folds to "equipmentdrops",
 * so all nine rows said the tab's name back to it. Rules → Skill xp and
 * Rules → Skill class did the same. So a RUN of adjacent subjects is matched,
 * longest reach first, which subsumes the single-subject case.
 *
 * A tab that renames what it covers still matches nothing, by design: Rewards
 * → `Shop · Card prices` heads rows built from `shop.cardCost.*`, and "Card
 * prices" is not "Card Cost". Those keep their full label rather than have
 * this function guess.
 *
 * It never returns an empty label. A row whose every subject matches its tab
 * keeps its leaf, and a leaf that is itself blank keeps the whole label,
 * because a blank row is worse than a redundant one.
 */
export function compactRowLabel(label, topic) {
  const text = String(label || '');
  // The LAST em dash separates the leaf, so a leaf containing one of its own
  // ("Enter: Bulwark — impact override" under a two-part subject) still splits
  // where a reader would split it.
  const cut = text.lastIndexOf(' — ');
  if (cut < 0) return text;
  const leaf = text.slice(cut + 3);
  const subjects = text.slice(0, cut).split(/ · | — /);
  const fold = (value) => String(value).toLowerCase().replace(/[^a-z0-9]/g, '');
  const want = fold(topic);
  if (!want) return text;
  let matched = -1;
  for (let end = subjects.length - 1; end >= 0 && matched < 0; end -= 1) {
    for (let start = 0; start <= end; start += 1) {
      if (fold(subjects.slice(start, end + 1).join(' ')) === want) { matched = end; break; }
    }
  }
  if (matched < 0) return text;
  const kept = subjects.slice(matched + 1);
  if (kept.length) return `${kept.join(' · ')} — ${leaf}`;
  return leaf.trim() || text;
}

// ---- ONE GRAMMAR FOR EVERY VALUE (2026-09-24 revamp) -------------------------
//
// Owner: "easier to edit values with sliders direct input and buttons to
// increase and decrease. make it so that options are consistent for all
// buttons and have the standard expected options."
//
// Every number is now − · slider · field · + , and every row that holds a
// value carries the same two affordances: a dot when it differs from its
// default, and a Reset that puts that one row back. Nothing else about a row
// changed — the same keys, the same commit path, the same refusals.

/**
 * wireStepper(wrap, { read, commit, min, max, step, stepFor }) — the − and + buttons and
 * the slider of one stepper. A press steps once; holding repeats and speeds up.
 * The slider shows its value in the field while dragging and saves at most
 * every 120 ms, then once more when released, so a drag is not a save per pixel.
 */
function wireStepper(wrap, { read, commit, min, max, step, stepFor = null }) {
  const slider = wrap.querySelector('input[type="range"]');
  const field = wrap.querySelector('input[type="number"]');
  // Only floating-point noise is removed (0.1 + 0.2 → 0.3). A value off the
  // step grid (0.01 on a 0.05 step) steps from where it is, not to the grid.
  const round = (v) => Number(v.toFixed(10));
  const buttons = [...wrap.querySelectorAll('.set-step')];
  // A compact slider (sliderSpan) widens to hold any value committed outside
  // it — typed, stepped or loaded — so thumb and field never disagree.
  const fit = (v) => {
    if (!slider || !Number.isFinite(v)) return;
    if (v > Number(slider.max)) slider.max = String(Math.min(max, niceCeil(v * 1.5)));
    if (v < Number(slider.min)) slider.min = String(Math.max(min, -niceCeil(Math.abs(v) * 1.5)));
    slider.value = String(v);
  };
  const sync = () => {
    const v = read();
    fit(v);
    for (const b of buttons) b.disabled = Number(b.dataset.step) < 0 ? v <= min : v >= max;
  };
  // A gate or a hand rule disables the FIELD (it carries the key); the
  // buttons and slider follow it rather than keeping a second lock.
  const locked = () => !!field?.disabled;
  const stepOnce = (b, times = 1) => {
    if (locked()) return;
    // Step from what the field shows: a number typed but not yet committed
    // (a press does not blur the field) is the one the player means.
    const typed = field && field.value.trim() !== '' ? Number(field.value) : NaN;
    const base = Number.isFinite(typed) ? typed : read();
    // A row whose button step scales with its value (buttonStep) asks again
    // for the value it steps from, not the one it was drawn with.
    const by = (stepFor ? stepFor(base) : Number(b.dataset.stepBy)) || step;
    const next = Math.min(max, Math.max(min, round(base + Number(b.dataset.step) * by * times)));
    commit(next);
    sync();
  };
  for (const b of buttons) {
    let timer = null;
    let count = 0;
    const stop = () => { clearTimeout(timer); timer = null; count = 0; };
    b.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || b.disabled) return;
      event.preventDefault();
      stepOnce(b);
      const repeat = () => {
        count += 1;
        stepOnce(b, count > 15 ? 5 : 1);
        if (!b.disabled) timer = setTimeout(repeat, count > 5 ? 50 : 90);
      };
      timer = setTimeout(repeat, 380);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(type, stop);
    // Keyboard and switch access arrive as a click with no pointer (detail 0).
    b.addEventListener('click', (event) => { if (event.detail === 0) stepOnce(b); });
  }
  if (slider) {
    let pending = null;
    slider.addEventListener('input', () => {
      if (locked()) { slider.value = field.value; return; }
      if (field) field.value = slider.value;
      if (pending) return;
      pending = setTimeout(() => { pending = null; commit(slider.value); sync(); }, 120);
    });
    slider.addEventListener('change', () => { clearTimeout(pending); pending = null; if (!locked()) { commit(slider.value); sync(); } });
  }
  field?.addEventListener('change', sync);
}

/** markModified(container, settings, changes) — the dot and Reset follow each save. */
function markModified(container, settings, changes) {
  for (const [key, value] of Object.entries(changes || {})) {
    const row = rowByKey(key);
    if (!row) continue;
    const probe = { ...settings, [key]: value === undefined ? undefined : value ?? settings[key] };
    const on = rowModified(probe, row);
    container.querySelectorAll(`[data-row-key="${CSS.escape(key)}"]`).forEach((el) => {
      if (on) el.dataset.modified = 'true'; else delete el.dataset.modified;
      const reset = el.querySelector('.set-row-reset');
      if (reset) reset.hidden = !on;
    });
  }
}

/**
 * rowDefault(row) → the value Reset restores: the owner's promoted default
 * (src/content/settingsDefaults.js) when there is one, else the row's own.
 */
export function rowDefault(row, promoted = buildPromotion()) {
  if (row && Object.hasOwn(promoted, row.key)) return promoted[row.key];
  return row?.def;
}

/**
 * allResettableKeys(stored) → every stored key Reset all puts back, inert retired ones included.
 * With the stored settings it also takes every key of the retired legacy groups (the import door's
 * own predicate): they have no row to reset them, yet some are still read (recovery.<pool>.*).
 */
// Live keys with no Settings row (written elsewhere, e.g. the combat-tools grid toggle): Reset all
// still puts them back to their default.
const LIVE_HIDDEN_KEYS = ['gameConfig.presentation.showFormationGrid'];
export function allResettableKeys(stored = {}) {
  return SETTINGS_ROWS.filter(row => !CONTROL_ROW_TYPES.has(row.type)).map(row => row.key)
    .concat(Object.values(CUSTOM_GENERAL_GROUPS).flat())
    .concat(LIVE_HIDDEN_KEYS)
    .concat(Object.keys(stored || {}).filter(isRetiredLegacySettingKey));
}

/** confirmResetAll(onConfirm, returnFocusElement) — the danger confirmation both Reset-all doors open. */
export function confirmResetAll(onConfirm, returnFocusElement = document.activeElement) {
  return OpenConfirmationModal({
    title: t('settings.resetAll.title'),
    message: UiFullText('settings.resetAll.title'),
    confirmLabel: t('settings.resetAll.confirm'),
    cancelLabel: t('common.cancel'),
    tone: 'danger',
    onConfirm,
    returnFocusElement,
  });
}

const VALUE_ROW_TYPES = new Set(['number', 'range', 'choice', 'color', 'colorSwatch', 'text', 'textarea', undefined, 'toggle']);

/** rowModified(settings, row) → true when the stored value differs from the default. */
export function rowModified(settings, row, promoted = buildPromotion()) {
  if (!row || !VALUE_ROW_TYPES.has(row.type)) return false;
  const stored = settings?.[row.key];
  if (stored === undefined) return false;
  // A resolved row (Music, the "uses its own" switches) is changed when
  // setting its key back to its default (the promoted one if there is one,
  // else cleared) would change what it resolves to.
  if (row.resolve) {
    const base = Object.hasOwn(promoted, row.key) ? promoted[row.key] : undefined;
    return row.resolve(settings) !== row.resolve({ ...settings, [row.key]: base });
  }
  const def = rowDefault(row.defaultFor ? { ...row, def: row.defaultFor(settings) } : row, promoted);
  if (row.type === 'number' && typeof stored === 'number' && typeof def === 'number') return Math.abs(stored - def) > 1e-9;
  // A choice row reads an older build's stored word through `legacyChoices`
  // before drawing (renderRow), so it is compared the same way: a profile
  // still on the old spelling of the default is not "changed" (Codex, #1489).
  const current = row.type === 'choice' && row.legacyChoices && Object.hasOwn(row.legacyChoices, stored)
    ? row.legacyChoices[stored] : stored;
  return current !== def;
}

function resetButtonHtml(settings, r) {
  if (!VALUE_ROW_TYPES.has(r.type) || r.type === 'action') return '';
  const on = rowModified(settings, r);
  return `<button type="button" class="as-btn set-row-reset${r.type === 'number' ? ' set-num-reset' : ''}" data-reset-key="${esc(r.key)}"`
    + ` aria-label="Reset ${esc(stripTags(r.label))} to default" title="Reset to default"${on ? '' : ' hidden'}>Reset</button>`;
}

function stripTags(text) { return String(text ?? '').replace(/<[^>]*>/g, ''); }

/**
 * sliderSpan(row, value) → [min, max] for the slider. A row whose declared
 * range is huge (most tuning rows allow 0–999) gets a slider around its value
 * and default instead, so a drag moves in useful steps; the field and the
 * buttons still reach the whole declared range.
 */
export function sliderSpan(row, value) {
  const min = Number.isFinite(row.min) ? row.min : 0;
  const max = Number.isFinite(row.max) ? row.max : 100;
  const step = row.step ?? 1;
  // An authored design range wins: `sliderRange: [lo, hi]` on the row.
  if (Array.isArray(row.sliderRange) && row.sliderRange.length === 2) {
    const lo = Math.max(min, Math.min(Number(row.sliderRange[0]), Number(value)));
    const hi = Math.min(max, Math.max(Number(row.sliderRange[1]), Number(value)));
    if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) return [lo, hi];
  }
  if (row.slider || (max - min) / step <= 400) return [min, max];
  const anchor = Math.max(Math.abs(Number(value) || 0), Math.abs(Number(row.def) || 0), step * 10);
  const reach = niceCeil(anchor * 3);
  // A signed domain (−999…999) is centred too: both ends come in around the
  // value, each clamped to the declared range.
  const low = Math.max(min, -reach);
  return [low, Math.max(low + step, Math.min(max, reach))];
}

/** niceCeil(x) → the smallest 1, 2 or 5 × 10ⁿ at or above x. */
export function niceCeil(x) {
  if (!(x > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(x));
  const lead = x / power;
  return (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 5 ? 5 : 10) * power;
}

/** buttonStep(row, value) → how far − / + move one press. */
export function buttonStep(row, value = row.def) {
  const step = row.step ?? 1;
  if (row.buttonStep) return row.buttonStep;
  if (step >= 1 || row.integer) return Math.max(1, step);
  const size = Math.abs(Number(value) || Number(row.def) || 0);
  const coarse = size >= 20 ? 1 : size >= 2 ? 0.1 : 0.05;
  return Math.max(step, coarse);
}

function stepperHtml({ key, label, value, min, max, step, span, fieldClass, sliderClass, unit = '', inputMode = 'numeric', keyOnSlider = false, bStep, sliderStep = step }) {
  const name = esc(stripTags(label));
  const sliderValue = Math.min(Math.max(Number(value), span[0]), span[1]);
  return `<span class="set-stepper" data-stepper data-number-disabled="false">`
    + `<button type="button" class="as-btn set-step" data-step="-1" data-step-by="${bStep}" aria-label="Decrease ${name}"${value <= min ? ' disabled' : ''}>−</button>`
    + `<input type="range" class="${sliderClass}"${keyOnSlider ? ` data-key="${esc(key)}"` : ''} min="${span[0]}" max="${span[1]}" step="${sliderStep}" value="${sliderValue}" aria-label="${name} slider">`
    + `<input type="number" class="${fieldClass}" data-key="${esc(key)}" value="${value}" min="${min}" max="${max}" step="${step}" inputmode="${inputMode}" aria-label="${name}">`
    + (unit ? `<span class="set-unit" aria-hidden="true">${esc(unit)}</span>` : '')
    + `<button type="button" class="as-btn set-step" data-step="1" data-step-by="${bStep}" aria-label="Increase ${name}"${value >= max ? ' disabled' : ''}>+</button>`
    + `</span>`;
}

export function settingsRowHtml(settings, r, doc = globalThis.document) {
  // W1a: help only where the effect is not obvious. Condition and status lines
  // are feedback, and settingsRowShowsHelp always keeps them.
  const note = settingsRowShowsHelp(r) ? rowNote(settings, r) : '';
  const condition = typeof r.note === 'function'
    ? ` data-setting-condition="${esc(r.key)}" aria-live="polite"`
    : '';
  const status = r.type === 'action'
    ? ` id="set-${esc(r.key)}-status" data-fullscreen-status aria-live="polite"`
    : condition;
  // THE ROW IS THE KIT'S Row·setting: a LabelStack (what the setting does, and
  // one line on how — the note is that line, always visible, never behind a
  // disclosure) and the control in the trail. One grammar for every type.
  // The row's Reset sits beside the label, not inside it: the label ellipsises
  // (kit.css nowrap/overflow), and a long tuning label would clip the button.
  const stack = (extra = '') => settingLabelStackHtml({
    label: r.label,
    lead: '<span class="set-mod-dot" aria-hidden="true"></span>',
    afterLabel: resetButtonHtml(settings, r),
    hint: note,
    hintAttrs: status,
    extra,
  });
  const modified = rowModified(settings, r);
  const noteTitle = note
    ? ` title="${esc(stripTags(note))}"`
    : '';
  const rowOpen = (extraClass = '', attrs = '') => settingRowOpenHtml({
    key: r.key,
    extraClass,
    modified,
    attrs: `${noteTitle}${attrs}`,
  });
  if (r.type === 'color') {
    const value = /^#[0-9a-f]{6}$/i.test(settings[r.key] || '') ? settings[r.key] : r.def;
    return `${rowOpen()}${stack()}<span class="r-trail"><input type="color" class="set-color" data-key="${esc(r.key)}" value="${value}" aria-label="${esc(r.label)}"></span></div>`;
  }
  // ---- 'sceneList': THE OPENING AS A LIST, BECAUSE THAT IS WHAT IT IS ------
  //
  // Order was a number typed into a row per scene, which is workable at five
  // scenes and clumsy the moment there are nine: to move one scene you edit two
  // numbers, and nothing shows you the running order you are editing. The list
  // IS the running order — drag it, or use the arrows, and the `order` keys are
  // rewritten to match. Add / Duplicate / Remove work the empty slots the
  // settings file already names, so a scene the owner adds is still a scene the
  // importer can refuse a bad value for.
  if (r.type === 'sceneList') {
    const config = prologueConfig(settings);
    const playing = prologueSequence(config);
    // THE LIST IS THE STAGING, NOT "PLAYING, THEN THE REST". Listing the parked
    // scenes after the playing ones meant every edit renumbered them to the end
    // — switch a scene off, move anything, switch it back on, and it came back
    // last. A scene that is off keeps its place here and gets it back.
    const staged = prologueStagedOrder(config);
    const live = index => config.scenes[index].enabled !== false;
    const anyLive = staged.some(live);
    const free = prologueFreeSlot(config);
    const item = (index, at) => {
      const scene = config.scenes[index];
      const on = live(index);
      // Duplicate reads the scene it is beside, so the row that IS the next
      // free slot cannot be the source: it would be both sides of the copy.
      const canCopy = free && scene.id !== free;
      return `<li class="set-scene" draggable="true" data-scene="${esc(scene.id)}" data-live="${on ? '1' : '0'}">
        <span class="set-scene-grip" aria-hidden="true">⠿</span>
        <span class="set-scene-name">${esc(scene.name || scene.id)}${isPrologueSlot(scene) ? ' <em>(added)</em>' : ''}</span>
        <span class="set-scene-at">${on ? `${at + 1} / ${playing.length}` : 'not playing'}</span>
        <span class="set-scene-acts">
          <button type="button" class="as-btn" data-scene-move="up" data-scene-id="${esc(scene.id)}" aria-label="Move ${esc(scene.name)} earlier"${staged[0] === index ? ' disabled' : ''}>↑</button>
          <button type="button" class="as-btn" data-scene-move="down" data-scene-id="${esc(scene.id)}" aria-label="Move ${esc(scene.name)} later"${staged.at(-1) === index ? ' disabled' : ''}>↓</button>
          <button type="button" class="as-btn" data-scene-toggle="${esc(scene.id)}" aria-pressed="${on}">${on ? 'On' : 'Off'}</button>
          <button type="button" class="as-btn set-scene-edit" data-scene-edit="${esc(scene.id)}" aria-label="Edit ${esc(scene.name)} with live preview">Edit & preview</button>
          ${scene.character && scene.actor ? `<button type="button" class="as-btn set-scene-edit" data-scene-place="${esc(scene.id)}" aria-label="Place traveller in ${esc(scene.name)}">Place traveller</button>` : ''}
          <button type="button" class="as-btn" data-scene-copy="${esc(scene.id)}"${canCopy ? '' : ' disabled'}>Duplicate</button>
          ${isPrologueSlot(scene) ? `<button type="button" class="as-btn" data-scene-remove="${esc(scene.id)}">Remove</button>` : ''}
        </span>
      </li>`;
    };
    let at = -1;
    const list = staged.map(index => item(index, live(index) ? ++at : -1)).join('');
    const slotsLeft = config.scenes.filter(scene => isPrologueSlot(scene) && scene.enabled === false && !String(scene.text || '').trim()).length;
    return `${rowOpen('set-row-wide set-row-scenes')}${stack()}
      <div class="r-trail set-scene-trail">
        <ol class="set-scene-list" data-scene-list>${list}</ol>
        <div class="set-scene-tools">
          <button type="button" class="as-btn" data-scene-add${free ? '' : ' disabled'}>Add a scene</button>
          <button type="button" class="as-btn set-scene-edit" data-scene-edit="${esc(config.scenes[staged[0]]?.id || 'warmth')}">Open live scene editor</button>
          <span class="as-status">${slotsLeft} empty slot${slotsLeft === 1 ? '' : 's'} left</span>
          ${anyLive ? '' : '<span class="as-status set-scene-warn">Nothing is switched on, so the opening falls back to the five scenes it shipped with.</span>'}
        </div>
      </div></div>`;
  }
  // ---- 'presetSlot': a whole opening, parked under a name ------------------
  if (r.type === 'presetSlot') {
    const parkedName = typeof settings[r.nameKey] === 'string' && settings[r.nameKey].trim()
      ? settings[r.nameKey] : PROLOGUE_DEFAULTS.presets[r.presetId].name;
    const filled = typeof settings[r.key] === 'string' && settings[r.key].length > 2;
    return `${rowOpen('set-row-wide set-row-preset')}<span class="as-labelstack">
        <span class="ls-label">${esc(parkedName)}</span>
        <span class="ls-hint set-note">${filled ? 'Holds a saved opening.' : 'Empty.'} ${note}</span>
      </span>
      <span class="r-trail set-preset-acts">
        <button type="button" class="as-btn" data-preset-save="${esc(r.presetId)}">Save</button>
        <button type="button" class="as-btn" data-preset-load="${esc(r.presetId)}"${filled ? '' : ' disabled'}>Load</button>
        <button type="button" class="as-btn" data-preset-clear="${esc(r.presetId)}"${filled ? '' : ' disabled'}>Clear</button>
      </span></div>`;
  }
  // ---- 'colorSwatch': BOTH WAYS OF NAMING A COLOUR, ONE OF THEM FOLDED -----
  //
  // The swatches are the palette this game already paints with, so the common
  // answer is one tap. The wheel is every other colour, and it is DISCLOSED
  // rather than always open: a permanently mounted system colour input made a
  // one-line setting two lines tall on a phone, times every colour row the
  // opening now has. Both write the same key, and the swatch row shows which
  // one the stored value matches — including "none of them", which is itself
  // the answer to "did I pick this from the wheel?".
  if (r.type === 'colorSwatch') {
    const value = /^#[0-9a-f]{6}$/i.test(settings[r.key] || '') ? settings[r.key] : r.def;
    const chips = (r.swatches || []).map((color) => {
      const on = String(color).toLowerCase() === String(value).toLowerCase();
      return `<button type="button" class="as-swatch set-swatch${on ? ' on' : ''}" style="--swatch:${esc(color)}" data-key="${esc(r.key)}" data-color="${esc(color)}" aria-pressed="${on}" aria-label="${esc(color)}" title="${esc(color)}"></button>`;
    }).join('');
    return `${rowOpen('set-row-wide set-row-swatches')}${stack()}<span class="r-trail set-swatch-trail">
        <span class="as-swatches" role="group" aria-label="${esc(r.label)}">${chips}</span>
        <button type="button" class="as-btn set-wheel-toggle" data-wheel-toggle="${esc(r.key)}" aria-controls="set-wheel-${esc(r.key)}" aria-expanded="false">Colour wheel</button>
        <input type="color" id="set-wheel-${esc(r.key)}" class="set-color set-wheel" data-key="${esc(r.key)}" value="${value}" aria-label="${esc(r.label)} (colour wheel)" hidden>
      </span></div>`;
  }
  if (r.type === 'textarea') {
    const val = typeof settings[r.key] === 'string' ? settings[r.key] : r.def;
    return `${rowOpen('set-row-wide set-row-prologue')}${stack()}<span class="r-trail"><textarea class="set-prologue-text" data-key="${esc(r.key)}" maxlength="${r.maxLength}" aria-label="${esc(r.label)}">${esc(val)}</textarea></span></div>`;
  }
  if (r.type === 'text') {
    const val = typeof settings[r.key] === 'string' ? settings[r.key] : r.def;
    return `${rowOpen('set-row-wide')}
        ${stack()}
        <span class="r-trail"><input type="text" class="set-text" spellcheck="false" data-key="${esc(r.key)}" value="${(val || '').replace(/"/g, '&quot;')}" placeholder="${r.placeholder || ''}"></span>
      </div>`;
  }
  // ---- 'number': A FIELD HE TYPES INTO (Constantine, 2026-08-17). min/max
  // are the ROW's, so the domain lives in content and this markup states no
  // number of its own. The synced slider (Part B) is still held behind #181.
  if (r.type === 'number') {
    const val = resolveNumberRow(settings, r);
    const step = r.step ?? 1;
    const inputMode = r.integer === false ? 'decimal' : 'numeric';
    return `${rowOpen('set-row-wide set-row-number')}
        ${stack(appliedSlot(settings, r))}
        <span class="r-trail num-wrap">
          ${stepperHtml({ key: r.key, label: r.label, value: val, min: r.min, max: r.max, step, span: sliderSpan(r, val), fieldClass: 'set-num', sliderClass: 'set-num-slider', inputMode, bStep: buttonStep(r, val), unit: r.unit || '',
            // A fractional row's authored values need not sit on its step grid
            // (0.01 on a 0.05 step); `any` lets the thumb stand where the value is.
            sliderStep: r.integer === false || !Number.isInteger(step) ? 'any' : step })}
        </span>
        ${r.practice ? '<div class="flick-practice" data-flick-practice role="group" aria-label="Card flick practice"><span>Practice here: flick upward</span><output aria-live="polite">No cards or resources are spent.</output></div>' : ''}
      </div>`;
  }
  if (r.type === 'range') {
    const val = typeof settings[r.key] === 'number' ? settings[r.key] : r.def;
    return `${rowOpen('set-row-wide set-row-number')}
        ${stack()}
        <span class="r-trail range-wrap">
          ${stepperHtml({ key: r.key, label: r.label, value: val, min: 0, max: 100, step: 1, span: [0, 100], fieldClass: 'set-range-num', sliderClass: 'set-range', keyOnSlider: true, unit: '%', bStep: 5 })}
        </span>
      </div>`;
  }
  if (r.type === 'button') {
    return `${rowOpen()}
        ${stack()}
        <span class="r-trail"><button type="button" class="as-btn"${r.id ? ` id="${r.id}"` : ''} data-btn="${esc(r.key)}">${typeof r.btn === 'function' ? esc(r.btn(settings)) : r.btn || 'Open'}</button></span>
      </div>`;
  }
  if (r.type === 'choice') {
    const stored = r.legacyChoices?.[settings[r.key]] ?? settings[r.key];
    const cur = r.choices.includes(stored) ? stored : r.def;
    if (r.dropdown || r.choices.length > 3) {
      const options = r.choices.map(c => `<option value="${esc(c)}"${c === cur ? ' selected' : ''}${r.choiceDisabled?.(c) ? ' disabled' : ''}>${esc(r.choiceLabels?.[c] || c)}</option>`).join('');
      return `${rowOpen('set-row-dropdown')}${stack(appliedSlot(settings, r))}<span class="r-trail"><select class="set-choice-select" data-key="${esc(r.key)}" aria-label="${esc(r.label)}"${r.describedBy ? ` aria-describedby="${r.describedBy}"` : ''}>${options}</select></span></div>`;
    }
    const opts = r.choices
      .map((c) => `<button type="button" class="choice${c === cur ? ' on' : ''}" aria-pressed="${c === cur}" data-key="${esc(r.key)}" data-val="${c}"${r.choiceDisabled?.(c) ? ' disabled' : ''}>${r.choiceLabels?.[c] || c}</button>`)
      .join('');
    return `${rowOpen(r.slider ? 'set-row-wide' : '')}
        ${stack(appliedSlot(settings, r))}
        <span class="r-trail"><span class="as-seg choice-group"${r.resizesWhilePressed ? ' data-resizes-while-pressed="1"' : ''}>${opts}</span></span>
      </div>`;
  }
  if (r.type === 'action' && !fullscreenCapability(doc).supported) {
    return `${rowOpen('set-row-unavailable', ` data-action-row="${esc(r.key)}"`)}
      <span class="as-labelstack">
        <span class="ls-label">${esc(r.label)}</span>
        <span class="ls-hint set-note">${note}</span>
        ${unsupportedFullscreenStatusHtml(r.key)}
      </span>
      <span class="r-trail">${switchHtml({ label: r.label, on: false, attrs: ` data-key="${esc(r.key)}" data-action="1" aria-describedby="set-${esc(r.key)}-status" disabled` })}</span>
    </div>`;
  }
  const on = r.type === 'action' ? isFullscreen(doc) : controlOn(settings, r);
  return `${rowOpen()}
      ${stack()}
      <span class="r-trail">${switchHtml({ label: r.label, on, attrs: ` data-key="${esc(r.key)}"${r.type === 'action' ? ` data-action="1" aria-describedby="set-${esc(r.key)}-status"` : ''}` })}</span>
    </div>`;
}

// ---- the line under a row that says what the choice actually means ---------
//
// `applied:` USED TO BE `true` AND MEANT ONE FUNCTION. One row had it, and
// `rowHtml` called `appliedHtml` by name — a flag whose only legal value stood
// for a function the flag could not name. The second row that wants a line
// under it (Minimum tap size) would have made that an `if` per key, which is
// exactly the shape Law 1 clause 3 forbids one layer down: `if (key === …)`
// deciding behaviour that the row could have declared.
//
// So the field HOLDS THE FUNCTION. That is Law 0 clause 2 said honestly — a
// row that wants a derived line under it is data, and the derivation is a word,
// authored in code, joined here by the row that asks for it. It is the same
// declaration/handler join `src/ui/surfaces.js` makes for navigable sets, at
// one row's scale.
//
// THE SLOT IS ALWAYS RENDERED, even when the line is empty. A function may
// legitimately say nothing (Minimum tap size is SILENT at 44 — Sunna: "a state
// that needs no words needs silence"), and a slot that only exists while it has
// something to say is a slot `refreshApplied` cannot find the moment it starts
// having something to say. Empty div, no padding, no margin: zero height, no
// stylesheet change.
function appliedSlot(settings, r) {
  if (!r.applied) return '';
  return `<div class="set-applied-slot" data-applied="${r.key}">${r.applied(settings, r) || ''}</div>`;
}

/**
 * resolveTapSize(settings) → { px, stored, bad }
 *
 * THE ONE HOME FOR "what tap floor is in force", asked by the settings row and
 * by applyTapSize() in src/main.js. The closed set and the default are read off
 * the row, which reads them off `balance.ui.tapSize` — so the four numbers are
 * written once, in content, and nothing here restates them.
 *
 * `bad` IS THE POINT, and it is Law 1 clause 5. A sparse store is normal — an
 * untouched key is simply absent, and absent resolves to the default with
 * nothing to report. A key that is PRESENT and not in the closed set is bad
 * data: a hand-edited save, an older build's value, a restored profile from a
 * tree where the set was different. It still has to render something, so it
 * renders the default — but it must not do that SILENTLY, which is the failure
 * that gets called "the setting doesn't stick". `bad` is what lets both callers
 * say so: main.js writes it into the command log by name, and the row prints
 * the rejected value where the choice is made.
 */
/**
 * settingsRow(key) → the declared row, for anything that needs its DOMAIN rather
 * than its value. Exported so a test asserts against the row the screen actually
 * renders instead of a second copy of its bounds.
 */
export function settingsRow(key) {
  const row = SETTINGS_ROWS.find((r) => r.key === key);
  if (!row) throw new Error(`settingsRow: no settings row named '${key}'`);
  return row;
}

/**
 * settingsImportRows() → the rows the import door is handed as
 * `additionalRows`, the same array both import buttons pass. Exported so a
 * test imports a real exported file through exactly what the screen uses.
 */
export function settingsImportRows() {
  return SETTINGS_ROWS;
}


/**
 * The `applied` line for ANY `number` row — SILENT WHEN THE PROMISE IS KEPT,
 * which is Sunna's rule and is why this is not just a readout: "a line that says
 * the same thing every time you open the screen is not a warning, it is
 * decoration with a worried face."
 *
 * It speaks only when what he typed is NOT what the game will use, which is the
 * one case a typed field creates and a ladder never could.
 */
function numberAppliedHtml(settings, row) {
  const stored = (settings || {})[row.key];
  if (stored === undefined || stored === null || stored === '') return '';
  const used = resolveNumberRow(settings, row);
  if (String(stored).trim() === String(used)) return '';
  return `<p class="set-note set-applied">Using <b>${used}</b> (${row.min} to ${row.max}, whole numbers).</p>`;
}

export function resolveTapSize(settings) {
  const row = SETTINGS_ROWS.find((r) => r.key === 'tapFloor');
  const def = Number(row.def);
  const stored = (settings || {}).tapFloor;
  if (stored === undefined || stored === null || stored === '') {
    return { px: def, stored: null, bad: false };
  }
  const s = String(stored);
  if (row.choices.includes(s)) return { px: Number(s), stored: s, bad: false };
  return { px: def, stored: s, bad: true };
}

// THE COST LINE. Sunna's ruling, and it is her own rule from the day before
// aimed at her own proposal: "a line that says the same thing every time you
// open the screen is not a warning, it is decoration with a worried face." So
// the NOTE is constant and carries no percentages, and THIS line appears only
// below the largest size, and changes with the value chosen.
//
// THE PERCENTAGES ARE NOT WRITTEN HERE. `balance.ui.tapSize.missRate` carries
// one entry per size that has research behind it — 44 and 24, the two points
// WCAG gives us — and this function prints a number only where an entry exists.
// 36 and 30 get the sentence and no statistic, because interpolating between
// two measured points would be fabricating one, and a fabricated number in a
// player-facing line is the worst place this house could put one.
//
// The leading "NN px —" is the one thing I added to Sunna's wording: the
// dispatch asks the line to NAME THE VALUE CHOSEN, and without it 36 and 30
// render the identical sentence — a line that does not change when the setting
// does, which is the test she set for it. Her sentence is untouched underneath.
function tapCostHtml(settings) {
  const { px, stored, bad } = resolveTapSize(settings);
  const sizes = UI_DEFAULTS.tapSize.sizes;
  const max = Math.max(...sizes);
  // Bad data is loud HERE too, not only in the log: the player who typed 32
  // into a save file is the one person who needs to be told 32 is not a size.
  const badLine = bad
    ? `<p class="set-applied limited">Stored value ${esc(String(stored))} is not one of `
      + `${esc(sizes.join(', '))}. Using ${px}.</p>`
    : '';
  if (px >= max) return badLine;
  const rate = UI_DEFAULTS.tapSize.missRate;
  const here = rate[px];
  const there = rate[max];
  const tail = here && there
    ? `: about ${here} misses here, against ${there} at ${max}`
    : '';
  return `${badLine}<p class="set-applied">${px} px is below the size a fingertip`
    + ` reliably hits${tail}.</p>`;
}

// EldenSpire#26 — SHOW THE VALUE ACTUALLY APPLIED.
//
// Clamping the named sizes without this makes the control a liar: pick XL on a
// 1200x730 window and the fit path holds it at 1.00, so the button lights up
// and nothing on screen changes. balance.js records that exact complaint
// landing once before, when Auto "looked dead" — a setting that bricks the
// fight is a trap, one that silently shrinks is a liar, and only the pair is
// neither. The clamp is Constantine's ruling; this half is why it is safe.
//
// IT READS --ui-zoom RATHER THAN RECOMPUTING THE FIT. main.js already resolved
// it and wrote it to <html>; asking the same question a second way is how the
// tablet lockout happened (#24), and a readout that disagrees with the screen
// is worse than no readout. The requested value comes from the same balance
// data main.js caps against, so "limited" is a comparison of one computed
// number against one authored one, not of two computations.
/**
 * The Art quality row's live lines: which built-in tier is on screen (or why
 * Light and High do nothing in this copy), then, for Local high-res, where the
 * high-res art came from and the folder button.
 */
function artQualityHtml(settings) {
  // Retry (step 5) is drawn hidden and shown while the load has failed; the
  // live line and the button are rewritten together (artTier.js showTierStatus).
  // A slot rebuilt while a Retry runs (Settings opened mid-retry, or
  // refreshApplied) draws the button busy from the shared in-flight flag.
  const busy = retryRunning() ? ' aria-disabled="true" aria-busy="true"' : '';
  const retry = `<button type="button" class="as-btn" data-art-retry aria-describedby="set-artQuality-tier"${retryOffered() ? '' : ' hidden'}${busy}>${esc(t('art.retry'))}</button>`;
  // A failed load is an event: its line stays drawn beside Retry.
  const failedAttribute = StatusEventAttribute(retryOffered());
  const tier = `<span class="ls-hint set-note" id="set-artQuality-tier" data-art-tier-status`
    + ` aria-live="polite"${failedAttribute}>${esc(tierStatus(settings))}</span> ${retry}`;
  if (!wantsHighRes(settings)) return tier;
  return `${tier} ${artFolderHtml(settings)}`;
}

function artFolderHtml(settings) {
  const status = `<span class="ls-hint set-note" data-art-status aria-live="polite">${esc(artQualityStatus())}</span>`;
  // Phone browsers have no folder picker: a plain file picker hands over names
  // without the folder path, so no file could be matched to an asset id.
  return canPickFolder()
    ? `${status} <button type="button" class="as-btn" data-art-folder>Choose folder…</button>`
    : `${status} <span class="ls-hint set-note">Choosing a folder needs a desktop browser.</span>`;
}

function appliedHtml(settings) {
  if (typeof document === 'undefined') return '';
  const applied = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom'));
  if (!applied) return '';
  const key = String(settings.uiScale == null ? 'auto' : settings.uiScale).toLowerCase();
  const asked = UI_DEFAULTS.uiScale.named[key];
  const shown = `${applied.toFixed(2)}\u00d7`;
  // A hundredth of slack: the fit path rounds to two decimals, so an exact
  // grant can miss by 0.004 and must not be reported as a limit.
  const limited = asked != null && applied < asked - 0.005;
  // "your screen", not "this window". Shown on three phone shapes, where a
  // window is not a thing the player has; "your screen" is true on both.
  // Sunna's, and the row's own note carries the same noun for the same reason.
  //
  // THE HINT IS UNCONDITIONAL, and that is the decision rather than an
  // oversight. Its job is to reach one person: the player who sets XL BECAUSE
  // SHE CANNOT READ THE GAME, gets 0.82x and a polite explanation, and is not
  // helped at all — the clamp fixes reachability and does nothing for
  // legibility, and the player who most needs XL is the one on the smallest
  // screen. Every condition I drafted for showing it (limited-only, named-size
  // only, L-and-XL-only) had a screen where she asks for bigger, is refused or
  // under-served, and is told nothing. A five-word pointer to a sibling control
  // cannot be wrong; a condition deciding when she deserves to see it can, and
  // this week has been a week of conditions that were. Wording is Sunna's.
  // `data-applied` lives on the SLOT now (appliedSlot, above), not on this
  // paragraph — one row, one slot, one key, whether or not the line has
  // anything to say this frame. A selector of `[data-applied="uiScale"]` still
  // resolves; it lands on the wrapper instead of the paragraph inside it.
  return `<p class="set-applied${limited ? ' limited' : ''}">`
    + (limited
      ? `Showing ${shown}, the largest that fits your screen (${key.toUpperCase()} is ${asked.toFixed(2)}\u00d7)`
      : `Showing ${shown}`)
    + ` <span class="set-applied-hint">For bigger text, try Text size.</span>`
    + `</p>`;
}

// Re-read after the orchestrator has applied the change, and on resize, because
// Auto's applied value moves with the window while the chosen setting does not.
//
// EVERY SLOT ON THE PANEL, not a named one. It used to replace the uiScale
// paragraph by selector, which meant the second row with a derived line under
// it would need this function to learn its key. It reads the slots the panel
// actually drew and asks each row's own function — so a third row costs nothing
// here, and a line that is EMPTY this frame (Minimum tap size at 44) still has
// a slot to come back into. Refilling rather than replacing is what makes the
// empty case work at all.
function refreshApplied(container, settings) {
  container.querySelectorAll('[data-applied]').forEach((slot) => {
    const row = SETTINGS_ROWS.find((r) => r.key === slot.dataset.applied);
    if (!row || !row.applied) return;
    slot.innerHTML = row.applied(settings, row) || '';
  });
}

/**
 * paintConfigProblems(container, settings) → the problem sentences, deduped.
 *
 * A REFUSAL IS ADDRESSED TO A ROW (owner, 2026-09-20 — "the new game assign
 * and standard loadout don't seem to change on a new game despite having the
 * values change in the settings"). The game was refusing his creation pool and
 * saying so in one line at the top of Settings, four screens away from the
 * twenty class cells and the pool row it was about; from where he sat the dial
 * simply did nothing.
 *
 * Same seam as `refreshApplied` above: this reads the rows the panel actually
 * drew and asks the model which keys are in trouble, so a new row costs
 * nothing here. The line is REMOVED when the row is fine — a warning that is
 * always on is decoration with a worried face (Sunna, and `numberAppliedHtml`
 * lives by the same rule).
 */
export function paintConfigProblems(container, settings, extra = []) {
  // `extra` carries the refusals the MODEL cannot see, because the value never
  // reached it: a typed number the field clamped on its way in (see
  // `typedNumberRefusal`). Same shape, same painting, same dedupe.
  // The Shops refusals (SPEC §14.2) arrive through advancedConfigProblemRows.
  const entries = [...advancedConfigProblemRows(contentBundle, settings), ...deckSettingsProblems(settings), ...extra];
  const byKey = new Map();
  for (const entry of entries) {
    for (const key of entry.keys || []) {
      if (!byKey.has(key)) byKey.set(key, []);
      const messages = byKey.get(key);
      if (!messages.includes(entry.message)) messages.push(entry.message);
    }
  }
  const painted = new Set();
  container.querySelectorAll('.set-row [data-key]').forEach((control) => {
    const row = control.closest('.set-row');
    if (!row || painted.has(row)) return;
    painted.add(row);
    const stack = row.querySelector('.as-labelstack') || row;
    const existing = stack.querySelector('[data-row-problem]');
    const messages = byKey.get(control.dataset.key) || [];
    if (!messages.length) {
      existing?.remove();
      delete row.dataset.refused;
      return;
    }
    const slot = existing || stack.appendChild(container.ownerDocument.createElement('p'));
    slot.className = 'set-note set-applied limited';
    slot.dataset.rowProblem = '';
    slot.setAttribute('role', 'status');
    slot.textContent = messages.join(' ');
    row.dataset.refused = '';
  });
  const seen = new Set();
  return entries.map((entry) => entry.message).filter((message) => !seen.has(message) && seen.add(message));
}

/**
 * anchorPressed(container, btn, wasAt) — keep the pressed control where the
 * finger left it.
 *
 * SUNNA'S FLOOR, and it is a property this build has to satisfy rather than a
 * nicety: *a control that changes layout must still be under the finger that
 * changed it.* Minimum tap size is the case that produced the rule — its own
 * chips are floored by the value it sets, and so is every floored control above
 * it, so choosing a smaller size lifts the whole row up the page and the finger
 * ends on empty background. Measured before this existed: pressing 36 moved the
 * chip 36.4 device px, and 3 of 4 transitions left the chip behind.
 *
 * THE MECHANISM IS HERS: give the difference back through the scrolling pane's
 * `scrollTop`, so nothing about the layout is faked and no element is moved.
 *
 * THE BOUNDARY IS HERS TOO AND SHE STATED IT UNPROMPTED: at `scrollTop 0` with
 * SHRINKING content there is nothing to give back — you cannot scroll above the
 * top of a pane. That is not a bug in this function, it is the arithmetic, and
 * it is exactly where the 44 and 36 steps land when the panel is already at the
 * top. This function reports nothing; `underfinger.mjs` measures which
 * transitions it rescues and which fall in that hole, and the residual is handed
 * back rather than papered over.
 *
 * Applied to EVERY choice row, not to this one by name. A row that changes no
 * layout produces a delta of zero and pays nothing — cheaper than a list of
 * which keys move the page, and a list is a second copy of a fact the layout
 * already knows.
 */
function anchorPressed(container, btn, wasAt) {
  if (typeof document === 'undefined' || !btn.isConnected) return;
  const delta = btn.getBoundingClientRect().top - wasAt;
  if (!delta) return;
  // The nearest ancestor that can actually scroll. Asked of the live boxes, not
  // assumed to be `.set-panel`: both doors mount this container differently and
  // the modal scrolls at a different level than the in-run overlay.
  for (let el = btn.parentElement; el; el = el.parentElement) {
    const canScroll = el.scrollHeight > el.clientHeight + 1;
    if (canScroll) {
      const before = el.scrollTop;
      el.scrollTop = before + delta;
      // It moved as far as it could, which may be zero. Whatever is left is the
      // hole Sunna named, and it belongs to the measurement, not to a retry.
      if (el.scrollTop !== before) return;
    }
    if (el === container) break;
  }
}

export function fullscreenCapability(doc = globalThis.document) {
  const root = doc && doc.documentElement;
  const request = root && (root.requestFullscreen || root.webkitRequestFullscreen);
  const exit = doc && (doc.exitFullscreen || doc.webkitExitFullscreen);
  const enabled = doc && (doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled);
  return {
    supported: !!(root && request && exit && enabled !== false),
    root,
    enter: request,
    request,
    exit,
  };
}

export function isFullscreen(doc = globalThis.document) {
  return !!(doc && (doc.fullscreenElement || doc.webkitFullscreenElement));
}

export async function toggleFullscreen(doc = globalThis.document) {
  const capability = fullscreenCapability(doc);
  if (!capability.supported) return { ok: false, reason: 'unsupported' };
  try {
    if (isFullscreen(doc)) await capability.exit.call(doc);
    else await capability.request.call(doc.documentElement);
    return { ok: true, active: isFullscreen(doc), reason: '' };
  } catch (error) {
    return {
      ok: false,
      reason: 'refused',
      message: 'The browser refused fullscreen. Try Safari’s Share menu → Add to Home Screen, then launch the saved game icon.',
      error: error && error.message ? error.message : String(error || 'Fullscreen request refused.'),
    };
  }
}

/** The categories that will actually DRAW, given whether a save manager exists.
 *  A section that needs `saves` and has none renders nothing, so it must not
 *  get a tab either — a tab onto an empty panel is the lone heading with a
 *  bigger promise. This is the one place `saves` narrows the set. */
function shownCategories(saves) {
  return settingsCategories().filter((cat) => {
    const h = categoryHandler(cat);
    return !(h && h.needs === 'saves' && !saves);
  });
}

// THE TOPIC IS A ROW FIELD (Settings tidy, 2026-11-20). Each General and
// Accessibility row names its titled section with `topic`; this table turns the
// id into the heading. It replaced a long key regex here, so a new row now says
// where it sits instead of matching a pattern by luck. "Effects & pacing" used
// to catch the Combat rows too; those are `cat: 'Combat'` now, and Title screen
// is named for the one thing it holds.
const SETTINGS_TOPIC_LABELS = Object.freeze({
  interface: () => 'Interface',
  titleScreen: () => 'Title screen',
  map: () => t('settings.group.Map'),
  hud: () => 'HUD',
  autoCombat: () => t('settings.topic.autoCombat'),
  animation: () => 'Animation & effects',
  combatLog: () => t('combat.log.title'),
  armaments: () => 'Armaments',
  audio: () => 'Audio',
  tooltips: () => 'Tooltips',
  touchGestures: () => 'Touch gestures',
  readability: () => 'Readability',
  motionColour: () => 'Motion & colour',
});

/** SettingsTopicIds() → every topic id a row may name (tests hold each row to it). */
export function SettingsTopicIds() {
  return Object.keys(SETTINGS_TOPIC_LABELS);
}

/** The topics one General group is drawn in, as Map(label -> rows).
 *
 * EXPORTED so the Combat group's shape is asserted rather than described: the
 * report that created it ("no good section to customize combat, combat
 * animation") is a claim about which NAME holds which ROW, and that claim is
 * only worth anything if something reads it back. */
export function generalGroups(category, profile = null, nextProfile = null) {
  if (Object.hasOwn(CUSTOM_GENERAL_GROUPS, category)) return new Map([[categoryLabel(category), CUSTOM_GENERAL_GROUPS[category].map(key => ({ key }))]]);
  const groups = new Map();
  for (const row of categoryHandler(category).rows.filter(row => settingsRowAvailable(row, profile, nextProfile))) {
    const label = SETTINGS_TOPIC_LABELS[row.topic]?.() ?? categoryLabel(category);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(row);
  }
  // Auto combat and pacing is what a player reaches for first in Combat (owner, 2026-10-26).
  const first = t('settings.topic.autoCombat');
  if (category === 'Combat' && groups.has(first)) return new Map([[first, groups.get(first)], ...groups]);
  return groups;
}

/**
 * compactAdvancedRow(row, groupId, subgroupId) → the row as the Advanced panel
 * draws it, where the panel's own tab already carries part of the row's name.
 *
 * EXPORTED SO IT CAN BE ASSERTED. It was an anonymous block inside the render
 * expression, which meant the one line that decides whether a generated
 * balance row keeps its description was reachable only by rendering the whole
 * panel — so a change putting the old 'Applies to a new run.' boilerplate back
 * could pass every test in the repo (Copilot, #1243). It is a pure function of
 * the row and its two tab ids now, and tests/advanced-config.test.mjs holds it.
 */
export function compactAdvancedRow(row, groupId, subgroupId) {
  // SHORTEN WHAT THE TAB ALREADY SAYS — and only that. The label itself has
  // ONE home (`leafRows` in model/advancedConfig.js); a branch here used to
  // rebuild every generated balance row's label out of `row.key`, splitting
  // camelCase without capitalising it, which is how "hand Max" and "levels ·
  // player Starting Level" came to sit two rows under "HP — base amount" in
  // one menu. That is gone. What is left is presentation: under a tab named
  // "Enemy scaling", a row called "Levels · Enemy Scaling · HP — Per Level"
  // says the tab's own name back to the reader, and the class tabs have always
  // compacted that away. Now every tab does.
  const compact = { ...row, label: compactRowLabel(row.label, subgroupId) };
  // EVERY OTHER ROW KEEPS ITS OWN NOTE. A generated balance row's used to be
  // replaced here with 'Applies to a new run.' — the same five words under
  // all 325 of them — and each now carries the sentence written beside its
  // number in content/balance.js, closing clause included.
  return compact;
}

function visibleAdvancedSubgroups(rows, groupId) {
  const groups = advancedSubgroups(rows, groupId);
  // The scene editor owns per-scene values and shows their actual effect beside
  // the painting. Keeping another 70-plus controls under each scene tab meant
  // the inactive private staging looked editable while changing nothing.
  if (groupId !== 'Opening') return groups;
  return groups.filter(group => !group.rows.some(row => row.prologuePath?.[0] === 'scenes'));
}

// ---- search: EVERY section at once (2026-09-24 revamp) ----------------------
//
// Find used to filter the rows of the Advanced section already open, so a
// setting under another tab answered "0 of 212" — and to have anything to
// filter, every one of Advanced's ~3,000 rows had to be in the page, hidden.
// That page was the slowness: opening Advanced built and wired all of them.
// Now a query draws its matches, from every section this build shows, and
// nothing else; a section draws only the topic that is open.
const SEARCH_LIMIT = 120;
const subgroupCache = new Map();
function cachedSubgroups(rows, groupId, profile = null, nextProfile = null) {
  const key = `${groupId}:${profile?.hash || ''}:${nextProfile?.hash || ''}`;
  if (!subgroupCache.has(key)) subgroupCache.set(key, visibleAdvancedSubgroups(rows.filter(row => row.cat === 'Advanced' && settingsRowAvailable(row, profile, nextProfile)), groupId));
  return subgroupCache.get(key);
}

/**
 * settingsSearchHits(query, debug, settings) → [{ row, where }] across every
 * shown section. With `settings`, a row the hand rules currently hide (the
 * fixed-draw rows while drawing to a hand size) is not a hit: it would be
 * counted, and reset, without being on screen.
 */
export function settingsSearchHits(query, debug = pageDebug(), settings = null, { changedOnly = false, profile = null, nextProfile = null } = {}) {
  nextProfile ||= readNewGameProfile(settings || {}, profile || undefined);
  const q = String(query || '').trim().toLocaleLowerCase();
  if (!q && !changedOnly) return [];
  const words = q ? q.split(/\s+/) : [];
  const hit = (row) => {
    if (!settingsRowAvailable(row, profile, nextProfile)) return false;
    if (changedOnly && !rowModified(settings, row)) return false;
    const hay = `${row.label || ''} ${typeof row.note === 'string' ? row.note : ''} ${row.key || ''}`.toLocaleLowerCase();
    return words.every((word) => hay.includes(word));
  };
  const hits = [];
  for (const row of SETTINGS_ROWS) {
    if (row.retired || row.modal || !(GENERAL_GROUPS.includes(row.cat) || row.cat === 'Accessibility')) continue;
    if (hit(row)) hits.push({ row, where: row.cat === 'Accessibility' ? 'Accessibility' : `General › ${row.cat}` });
  }
  // The Effects modal's rows are found too, filed under the button that opens them.
  for (const row of SETTINGS_ROWS) if (row.modal === 'effects' && hit(row)) hits.push({ row, where: `General › Combat › ${t('settings.row.effects')}` });
  const advanced = categoryHandler('Advanced')?.rows || [];
  for (const group of visibleAdvancedGroups(debug, profile, nextProfile)) {
    if (MOUNTED_ADVANCED_GROUPS[group.id]) continue;
    for (const sub of cachedSubgroups(advanced, group.id, profile, nextProfile)) {
      // A row in a settings-group window is found too, filed as "group › window".
      for (const row of sub.rows) if (hit(row)) hits.push({ row, where: SettingsGroupLabel(row) ? `${group.label} › ${SettingsGroupLabel(row)}` : `${group.label} › ${sub.label}` });
    }
  }
  return hits;
}

function searchResultsHtml(settings, query, changedOnly = false, profile = null, nextProfile = null) {
  const hits = settingsSearchHits(query, pageDebug(), settings, { changedOnly, profile, nextProfile });
  if (!hits.length) {
    return `<p class="set-note set-search-empty" data-search-results="0">${changedOnly
      ? (query ? `No changed setting matches “${esc(query)}”.` : 'Nothing is changed: every setting is at its default.')
      : `No setting matches “${esc(query)}”.`}</p>`;
  }
  let where = null;
  const shown = hits.slice(0, SEARCH_LIMIT);
  const body = shown.map(({ row, where: at }) => {
    const heading = at !== where ? `<h4 class="set-subsection-heading set-search-where">${esc(at)}</h4>` : '';
    where = at;
    return heading + settingsRowHtml(settings, row);
  }).join('');
  const more = hits.length > shown.length ? `<p class="set-note">${hits.length - shown.length} more. Add a word to narrow the search.</p>` : '';
  const lead = changedOnly ? 'Every setting you have changed, from every section.' : 'Results from every section.';
  const noun = changedOnly ? `${hits.length} changed` : `${hits.length} match${hits.length === 1 ? '' : 'es'}`;
  return `<div class="set-group-summary"><span>${lead}</span><output data-config-count aria-live="polite">${noun}</output></div>`
    + `<div class="set-card-list" data-search-results="${hits.length}">${body}</div>${more}`;
}

/** categoryHtml(cat, settings, …) → one pane's markup (exported for tests). */
// ---- the More toggle (owner, 2026-11-20) ------------------------------------
// A topic's `more: true` rows (the millisecond pacing dials) sit behind one
// collapsed "More" toggle at the end of the topic. Open or closed is remembered
// on this device only; with no storage it starts closed every time.
const MORE_STORAGE_PREFIX = 'ashenspire.settings.more.';
function moreStorage() { try { return globalThis.localStorage || null; } catch { return null; } }
/** SettingsMoreOpen(topic) → true when this device last left the topic's More toggle open. */
export function SettingsMoreOpen(topic) {
  try { return moreStorage()?.getItem(MORE_STORAGE_PREFIX + topic) === '1'; } catch { return false; }
}
function rememberMoreOpen(topic, open) {
  try { moreStorage()?.setItem(MORE_STORAGE_PREFIX + topic, open ? '1' : '0'); } catch { /* storage refused: it stays closed next time */ }
}
/** SettingsMoreHtml(settings, rows) → the collapsed "More" toggle holding `rows`, or '' when there are none. */
export function SettingsMoreHtml(settings, rows) {
  if (!rows.length) return '';
  const topic = rows[0].topic || 'more';
  return `<details class="set-more" data-more-topic="${esc(topic)}"${SettingsMoreOpen(topic) ? ' open' : ''}>`
    + `<summary class="set-more-toggle">${esc(t('settings.more'))}</summary>`
    + `<div class="set-card-list">${rows.map((row) => settingsRowHtml(settings, row)).join('')}</div></details>`;
}

export function categoryHtml(cat, settings, saves, previewAttributes = null, previewLevel = null, previewClassId = null, query = '', changedOnly = false, profile = null, nextProfile = null) {
  nextProfile ||= readNewGameProfile(settings, profile || undefined);
  if (query || changedOnly) return searchResultsHtml(settings, query, changedOnly, profile, nextProfile);
  if (cat === 'General' || cat === 'Accessibility') {
    const groups = cat === 'Accessibility' ? ['Accessibility'] : GENERAL_GROUPS;
    const selected = groups.includes(settings.settingsGeneralCategory) ? settings.settingsGeneralCategory : groups[0];
    const topics = generalGroups(selected, profile, nextProfile);
    // Every topic is a titled section of one scrolling pane (owner, 2026-10-26), not a dropdown that hides the rest.
    const preview = settingsPreviewShown(cat, selected) ? settingsPreviewHtml(settings) : '';
    const custom = Object.hasOwn(CUSTOM_GENERAL_GROUPS, selected);
    const firstFullscreen = selected === 'Display' && [...topics.values()][0]?.[0]?.key === 'fullscreen';
    const sections = [...topics.entries()].map(([label, topicRows], index) => {
      const rowHtml = custom ? [] : topicRows.filter(row => !row.more).map(row => settingsRowHtml(settings, row));
      // On a phone the expanded preview can fill the visible pane. Keep the
      // first Display control ahead of it so Fullscreen is reachable on entry.
      const list = (firstFullscreen && index === 0 ? `${rowHtml[0]}${preview}${rowHtml.slice(1).join('')}` : rowHtml.join(''))
        + (custom ? '' : SettingsMoreHtml(settings, topicRows.filter(row => row.more)));
      const id = `set-topic-${selected}-${index}`.replace(/[^A-Za-z0-9_-]/g, '-');
      return topics.size > 1
        ? `<section class="set-topic" aria-labelledby="${id}" data-section-topic="${esc(label)}"><h4 class="set-subsection-heading" id="${id}">${esc(label)}</h4><div class="set-card-list">${list}</div></section>`
        : `<div class="set-card-list">${list}</div>`;
    }).join('');
    const body = selected === 'Game rules' ? '<div data-game-profile-settings></div>' : `${firstFullscreen ? '' : preview}${sections}`;
    return '<div class="set-general-pickers">'
      + (groups.length > 1 ? `<select class="set-general-select" data-general-select aria-label="General section">${groups.map(group => `<option value="${esc(group)}"${group === selected ? ' selected' : ''}>${esc(categoryLabel(group))}</option>`).join('')}</select>` : '')
      + `</div>${body}`;
  }
  const h = categoryHandler(cat);
  if (!h) {
    // The lone heading, made loud — now a lone TAB, which is louder still: it
    // is on screen from the moment Settings opens instead of 2000px down. It
    // cannot reach a player (the boot assert fails first), so this is what a
    // developer sees on the way.
    return `<p class="set-note">Nothing is filed under "${esc(cat)}".`
      + ' Give it a row (<code>cat:</code>) or a section, or take it out of'
      + ' CATEGORY_ORDER in src/ui/screens/settings.js.</p>';
  }
  // NO PANE HEADING (W1a). It printed "Settings / <category> / <tip>" under a
  // door already titled Settings, beside a tab already naming the category.
  // The selected tab is the pane's identity: the panel is labelled by it
  // (aria-labelledby), and the tip is still the tab's tooltip.
  if (cat === 'Advanced') {
    const shownGroups = visibleAdvancedGroups(pageDebug(), profile, nextProfile);
    const active = activeAdvancedGroup(settings, profile, nextProfile);
    const tabs = shownGroups.map((group) => `<button class="set-subtab${group.id === active ? ' on' : ''}"`
      + ` type="button" role="tab" aria-selected="${group.id === active}"`
      + ` data-advanced-group="${esc(group.id)}">${esc(group.label)}</button>`).join('');
    // ONLY THE OPEN SECTION, AND ONLY ITS OPEN TOPIC, IS DRAWN. The others are
    // empty shells marked `data-lazy`; choosing one repaints the panel.
    const groups = shownGroups.map((group) => {
      if (group.id !== active) {
        return `<section class="set-advanced-group" data-advanced-panel="${esc(group.id)}" data-lazy hidden></section>`;
      }
      if (MOUNTED_ADVANCED_GROUPS[group.id]) {
        return `<section class="set-advanced-group" data-advanced-panel="${esc(group.id)}"`
          + `><div class="${MOUNTED_ADVANCED_GROUPS[group.id]}"></div></section>`;
      }
      const subgroups = cachedSubgroups(h.rows, group.id, profile, nextProfile);
      const selected = storedAdvancedTopic(settings, group.id);
      const activeSub = subgroups.find(sub => sub.id === selected) || subgroups[0];
      const subTabs = subgroups.length > 1 ? `<div class="set-topic-tabs" role="tablist" aria-label="${esc(group.label)} groups">`
        + subgroups.map((sub, index) => `<button type="button" class="as-btn${sub === activeSub ? ' on' : ''}" role="tab" aria-selected="${sub === activeSub}" aria-controls="set-topic-${group.id}-${index}" data-topic="${esc(sub.id)}">${esc(sub.label)}</button>`).join('') + '</div>' : '';
      return `<section class="set-advanced-group" data-advanced-panel="${esc(group.id)}"`
        + `>${subTabs}<div class="set-group-summary"><span>${esc(group.tip)}</span><output data-config-count aria-live="polite"></output></div>`
        + subgroups.map((sub, index) => sub !== activeSub
          ? `<div class="set-card-list set-topic-panel" id="set-topic-${group.id}-${index}" data-topic-panel="${esc(sub.id)}" data-lazy hidden></div>`
          : `<div class="set-card-list set-topic-panel" id="set-topic-${group.id}-${index}" data-topic-panel="${esc(sub.id)}">`
          + AdvancedTopicRowsHtml(settings, sub.rows, group.id, sub.id)
          + '</div>').join('') + '</section>';
    }).join('');
    return `<div class="as-pane-head set-advanced-head"><span class="set-subtabs" role="tablist" aria-label="Advanced settings sections">${tabs}</span></div>`
      + developerSwitchHtml()
      + `<div class="set-mobile-pickers"><select class="set-section-select" aria-label="Advanced section">${shownGroups.map(group => `<option value="${esc(group.id)}"${group.id === active ? ' selected' : ''}>${esc(group.label)}</option>`).join('')}</select><select class="set-topic-select" aria-label="Option group"></select></div>`
      + groups;
  }
  if (h.mount) return `<div class="${h.mount}"></div>`;
  return `<div class="set-card-list">${h.rows.filter(row => settingsRowAvailable(row, profile, nextProfile)).map((r) => settingsRowHtml(settings, r)).join('')}</div>`;
}

// ---- keeping the player's place across a rebuild --------------------------
// A rebuild replaces the nodes under a root, which drops every scroll offset
// and the focused control along with them, so the menu jumped back to the top.
// captureView() remembers both; restoreView() puts them back on the new nodes.
// Nodes are matched by shape (tag, id, class list, and order among nodes with
// that same shape) for scroll, and by a setting's own attribute (data-key,
// data-member, id, ...) plus its order among its peers for focus. A key with
// no match is skipped, because the rebuild may have removed that control.
const VIEW_FOCUS_ATTRS = ['id', 'data-key', 'data-member', 'data-topic', 'data-advanced-group', 'data-general-select', 'data-general-topic', 'data-setting', 'name'];
const VIEW_FOCUS_TIES = ['data-val', 'data-color', 'data-action', 'type'];
function viewNodes(root) { return [...root.querySelectorAll('*')]; }
function viewShapeMatches(node, shape) {
  return node.tagName === shape.tag && (node.getAttribute('id') || '') === shape.id && (node.getAttribute('class') || '') === shape.cls;
}
function viewShapeOf(node, root) {
  const shape = { tag: node.tagName, id: node.getAttribute('id') || '', cls: node.getAttribute('class') || '' };
  shape.n = viewNodes(root).filter((other) => viewShapeMatches(other, shape)).indexOf(node);
  return shape;
}
function viewFindShape(root, shape) {
  if (shape.root) return root;
  return viewNodes(root).filter((node) => viewShapeMatches(node, shape))[shape.n] || null;
}
function viewFocusPeers(root, key) {
  return viewNodes(root).filter((node) => node.hasAttribute(key.attr)
    && node.getAttribute(key.attr) === key.value
    && node.tagName === key.tag
    && VIEW_FOCUS_TIES.every((attr, i) => node.getAttribute(attr) === key.ties[i]));
}
export function captureView(root, { scroll = true } = {}) {
  const view = { scroll: [], focus: null };
  if (!root) return view;
  if (scroll) {
    if (root.scrollTop > 0) view.scroll.push({ shape: { root: true }, top: root.scrollTop });
    for (const node of viewNodes(root)) {
      if (node.scrollTop > 0) view.scroll.push({ shape: viewShapeOf(node, root), top: node.scrollTop });
    }
  }
  const active = globalThis.document?.activeElement;
  if (active && active !== root && root.contains(active)) {
    const attr = VIEW_FOCUS_ATTRS.find((name) => active.hasAttribute(name));
    if (attr) {
      const key = { attr, value: active.getAttribute(attr), tag: active.tagName, ties: VIEW_FOCUS_TIES.map((name) => active.getAttribute(name)) };
      key.n = viewFocusPeers(root, key).indexOf(active);
      view.focus = key;
    }
  }
  return view;
}
export function restoreView(root, view) {
  if (!root || !view) return;
  for (const { shape, top } of view.scroll || []) {
    const node = viewFindShape(root, shape);
    if (node) node.scrollTop = top;
  }
  if (!view.focus) return;
  // Focus is only handed back when the rebuild dropped it (the focused node was
  // replaced, so the page is back on body). Focus a caller moved on purpose stays.
  const active = globalThis.document?.activeElement;
  const lost = !active || active === globalThis.document?.body || active.isConnected === false;
  if (!lost) return;
  const target = viewFocusPeers(root, view.focus)[view.focus.n];
  if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
}

/**
 * renderSettings(container, { settings, onChange, grouped })
 * Fills `container` with the settings controls and wires change events.
 * grouped=true draws the category TAB STRIP and one category at a time.
 *
 * SIX SECTIONS USED TO BE SIX HEADINGS DOWN ONE SCROLLING COLUMN. One name was
 * on screen when Settings opened, at every shape and every text size measured;
 * AUDIO sat 1848px below DISPLAY at 390/Text M, and the last section was five
 * thumb-drags away — eight at Text XL, and six at 1200x730, so it was never
 * only a phone. A gold, letter-spaced, uppercase heading promises a taxonomy;
 * hiding five sixths of it is the promise broken in silence.
 *
 * BOTH EDGES, because a tab strip can break this in the other direction:
 *   - six sections must not become six screens a player has to HUNT — so the
 *     whole strip is on screen at once and wraps rather than scrolling
 *     sideways. All six names are readable before the first tap.
 *   - a section that scrolls internally must STILL SCROLL — the panel keeps
 *     the container's overflow, so Display's sixteen rows are all reachable.
 *
 * NOTHING NEW IS AUTHORED to add a seventh. `settingsCategories()` already
 * derives the set from what is filed; a tab, its tooltip, its bumper stop and
 * its place in the ring all follow from that one list.
 */
const MARKS_MODIFIED = Symbol('marks modified rows');
export function renderSettings(container, { settings, onChange, grouped = true, saves = null, onOffline = null, previewAttributes = null, previewLevel = null, previewClassId = null, gameProfile = null }) {
  const activeProfile = () => activeSettingsProfile(gameProfile);
  const nextProfile = () => gameProfile?.read?.() || readNewGameProfile(settings, activeProfile() || undefined);
  panelSettings = settings;
  if (!onChange[MARKS_MODIFIED]) {
    const report = onChange;
    onChange = Object.assign((changes) => {
      // The save path prunes the seed record in ITS bag (src/main.js); mirror
      // that here, so a reset or an Undo snapshot built from this bag sees the
      // record as it is stored, not as it was when the panel opened.
      const seed = seedAfterChange(settings, changes);
      if (seed) settings[SEED_KEY] = seed;
      const out = report(changes);
      markModified(container, settings, changes);
      return out;
    }, { [MARKS_MODIFIED]: true });
  }
  let html = '';
  let cats = [];
  let current = null;
  if (grouped) {
    cats = shownCategories(saves);
    // A stored category that no longer exists must not blank the screen. Fail
    // SAFE and visibly: fall back to the first tab, which is where a player who
    // never chose one lands anyway.
    const stored = settings[CAT_KEY];
    current = cats.includes(stored) ? stored : ['Changelog', 'About'].includes(stored) ? 'Advanced' : cats[0] || null;
    if (['Changelog', 'About'].includes(stored)) settings[ADVANCED_CAT_KEY] = stored;
    if ([...GENERAL_GROUPS, 'Accessibility'].includes(stored)) settings.settingsGeneralCategory = stored;
    if (!cats.length) {
      // Nothing is filed anywhere. assertSurfaces fails the boot before a
      // player can meet this, so it is a developer's message, not a player's.
      html = '<p class="set-note">No settings categories exist —'
        + ' nothing is filed under any name in src/ui/screens/settings.js.</p>';
    } else {
      // `data-member` on each TAB is the house convention for a navigable set
      // (#78): the host names the set, each member names itself, so an
      // instrument reads this off the rendered page instead of importing three
      // modules. It moved from the heading to the tab because the tab is now
      // what a player navigates — the heading is gone, since the selected tab
      // IS the heading and printing the name twice costs a phone a line it
      // does not have.
      //
      // role=tab / tablist / tabpanel / aria-selected are the FIRST in this
      // repo. Before tonight a screen reader had no tabs on any surface here,
      // including the overlay's six — that half is still open and is not mine
      // to fix in this file.
      // THE RAIL IS VERTICAL AT EVERY WIDTH (kit §04 NavRail): a column of
      // destinations behind a pane separator, never a strip lying down.
      const tabs = cats.map((cat) => `<button class="as-railitem set-tab${cat === current ? ' on' : ''}" type="button"`
        + ` role="tab" id="set-tab-${esc(cat)}" aria-selected="${cat === current}"${cat === current ? ' aria-current="true"' : ''}`
        + ` aria-controls="set-panel" data-member="${esc(cat)}">${esc(categoryLabel(cat))}</button>`).join('');
      // W1a COMPACT: one selector above the pane, naming the selected
      // category — the kit's categoryNav, added below once the markup is in
      // the page. It opens the SAME tabs, so every tool, tooltip and ring that
      // reads `.set-tab` reads one set either way.
      html = `<div class="as-railed set-railed" data-settings-nav="rail">`
        + `<div class="as-rail set-tabs" id="set-tabs" role="tablist" aria-label="${esc(t('settings.nav.sections'))}"`
        + ` aria-orientation="vertical" data-surface="settingsCategory">${tabs}</div>`
        + `<div class="as-pane set-panel" id="set-panel" role="tabpanel"`
        + ` aria-labelledby="set-tab-${esc(current)}">${categoryHtml(current, settings, saves, previewAttributes, previewLevel, previewClassId, '', false, activeProfile(), nextProfile())}</div></div>`;
    }
  } else {
    html = SETTINGS_ROWS.filter((r) => !r.retired && !r.modal && settingsRowAvailable(r, activeProfile(), nextProfile())).map((r) => settingsRowHtml(settings, r)).join('');
  }
  const view = captureView(container);
  container.innerHTML = html;
  container.setAttribute('data-settings-host', '');
  // The overlay reuses one connected `.overlay-body` between tabs. A sentinel
  // belongs to this render, so clearing Settings for Deck disconnects it and
  // releases listeners even while the shared container remains on the page.
  const lifecycleSentinel = document.createComment('settings-render-lifecycle');
  container.appendChild(lifecycleSentinel);

  const syncFullscreen = (message = '') => {
    const btn = container.querySelector('.toggle[data-key="fullscreen"][data-action]');
    if (!btn) return;
    const capability = fullscreenCapability();
    const on = isFullscreen();
    btn.checked = on;
    btn.disabled = !capability.supported;
    btn.setAttribute('aria-disabled', String(!capability.supported));
    const status = btn.closest('.set-row')?.querySelector('[data-fullscreen-status]');
    if (status) {
      status.textContent = message || fullscreenStatusText(capability.supported);
      MarkStatusEvent(status, Boolean(message) || !capability.supported);
    }
  };

  // ---- everything below wires ONE PANEL'S controls -------------------------
  // It used to run once over the whole column, because the whole column was on
  // screen. With one category at a time it has to run again after every tab
  // switch — the old nodes go with the innerHTML that replaced them, so nothing
  // accumulates. The one listener that is NOT per-panel (the resize handler for
  // the applied-zoom readout) is installed once per open, below.
  // Move one set of section tabs between the sidebar and compact content pane.
  const placeAdvancedNavigation = (mode = container.querySelector('.set-railed')?.dataset.settingsNav) => {
    const sections = container.querySelector('.set-advanced-head');
    if (!sections) return;
    const vertical = mode !== 'selector';
    sections.querySelector('[role="tablist"]').setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
    if (vertical) container.querySelector('.set-tabs [data-member="Advanced"]')?.after(sections);
    else container.querySelector('.set-panel')?.prepend(sections);
  };
  // ONE REPAINT for everything that changes what the pane shows — a category,
  // an Advanced section or topic, a search, a row reset. Only the pane is
  // rebuilt; the rail, the header tools and the page-level listeners stay.
  function repaintPanel({ keepScroll = false } = {}) {
    const panel = container.querySelector('.set-panel');
    if (!panel) { renderSettings(container, { settings, onChange, grouped, saves, onOffline, previewAttributes, previewLevel, previewClassId, gameProfile }); return; }
    const scroll = keepScroll ? panel.scrollTop : 0;
    const outer = keepScroll ? panel.parentElement?.scrollTop || 0 : 0;
    // A tab switch starts at the top on purpose, so only a keepScroll repaint
    // carries the scroll offsets over; focus is kept either way.
    const view = captureView(container, { scroll: keepScroll });
    container.querySelector('.set-tabs > .set-advanced-head')?.remove();
    panel.innerHTML = categoryHtml(current, settings, saves, previewAttributes, previewLevel, previewClassId, '', false, activeProfile(), nextProfile());
    panel.setAttribute('aria-labelledby', `set-tab-${current}`);
    paintUndo();
    wire();
    panel.scrollTop = scroll;
    if (panel.parentElement) panel.parentElement.scrollTop = outer;
    restoreView(container, view);
  }
  // ---- the Undo bar ------------------------------------------------------
  let undoTimer = null;
  function paintUndo() {
    clearTimeout(undoTimer);
    undoTimer = null;
    container.querySelector(':scope > .set-undo')?.remove();
    const offer = pendingUndo();
    if (!offer) return;
    const bar = document.createElement('div');
    bar.className = 'set-undo';
    bar.setAttribute('role', 'status');
    bar.innerHTML = `<span>${esc(offer.label)}</span><button type="button" class="as-btn" data-undo>${esc(t('settings.undo'))}</button>`;
    bar.querySelector('[data-undo]').onclick = async () => {
      const button = bar.querySelector('[data-undo]');
      button.disabled = true;
      await settingsDraft.Undo(settings, onChange, offer);
      if (lifecycleSentinel.isConnected) repaintPanel({ keepScroll: true });
    };
    container.insertBefore(bar, container.querySelector(':scope > .set-railed') || container.firstChild);
    undoTimer = setTimeout(() => {
      settingsDraft.ExpireUndoOffer(offer);
      bar.remove();
    }, Math.max(0, offer.until - Date.now()));
  }
  const wire = () => {
  const profileHost = container.querySelector('[data-game-profile-settings]');
  if (profileHost && !profileHost.childElementCount) mountGameProfileSettings(profileHost, { settings, onChange, gameProfile });
  mountSettingsPreview(container, settings, onChange);
  placeAdvancedNavigation();
  container.querySelector('[data-general-select]')?.addEventListener('change', event => {
    settings.settingsGeneralCategory = event.target.value;
    onChange({ settingsGeneralCategory: event.target.value });
    renderSettings(container, { settings, onChange, grouped, saves, onOffline, previewAttributes, previewLevel, previewClassId, gameProfile });
  });
  const syncTopicPicker = () => {
    const picker = container.querySelector('.set-topic-select');
    if (!picker) return;
    const tabs = [...container.querySelectorAll('.set-advanced-group:not([hidden]) [data-topic]')];
    picker.hidden = !tabs.length;
    picker.innerHTML = tabs.map(tab => `<option${tab.getAttribute('aria-selected') === 'true' ? ' selected' : ''}>${esc(tab.dataset.topic)}</option>`).join('');
  };
  syncTopicPicker();
  container.querySelector('.set-topic-select')?.addEventListener('change', event => {
    [...container.querySelectorAll('.set-advanced-group:not([hidden]) [data-topic]')].find(tab => tab.dataset.topic === event.target.value)?.click();
  });
  container.querySelector('.set-section-select')?.addEventListener('change', event => {
    [...container.querySelectorAll('.set-subtab')].find(tab => tab.dataset.advancedGroup === event.target.value)?.click();
  });
  // A typed value the field clamped is refused HERE and nowhere else: it never
  // reaches `settings`, so the model has nothing to report. Keyed by row, so a
  // legal re-entry clears exactly the message it replaced.
  const typedRefusals = new Map();
  // A subsection whose every row is hidden (fixed-draw rows while drawing to
  // capacity, or a search) draws no heading over nothing.
  const syncSubsectionHeadings = () => {
    container.querySelectorAll('.set-subsection-heading').forEach((heading) => {
      // A General topic's heading titles its own section (the rows sit in a sibling list), so it always shows.
      if (heading.closest('.set-topic')) return;
      let node = heading.nextElementSibling;
      let visible = false;
      while (node && !node.classList.contains('set-subsection-heading')) {
        if (node.classList.contains('set-row') && !node.hidden) { visible = true; break; }
        node = node.nextElementSibling;
      }
      heading.hidden = !visible;
    });
  };
  const reportAdvancedProblems = () => {
    refreshGates(container, settings);
    syncSubsectionHeadings();
    // ---- THE REFUSAL IS PRINTED ON THE ROW THAT CAUSED IT ------------------
    //
    // This used to be one notice at the top of Settings carrying `problems[0]`
    // and nothing else. It was TRUE and it was UNADDRESSED: with twenty class
    // cells and a creation pool on screen, "which number is it refusing?" was
    // a guess, and the owner's read was that the dial did nothing. Each row
    // now says, under its own label, what was refused, why, and what the game
    // is using instead. The banner stays for the problems that belong to no
    // row (cross-field ranges), and as the thing you see from the other tab.
    const problems = paintConfigProblems(container, settings, [...typedRefusals.entries()].map(([key, message]) => ({ keys: [key], message })));
    if (problems.length) showSettingsNotice(problems[0], 'game-config');
    else clearSettingsNotice('game-config');
  };
  // The acknowledgement needs no manager and no settings — it always renders.
  const aboutMount = container.querySelector('.set-about-mount');
  if (aboutMount) renderAboutSection(aboutMount);
  const changelogMount = container.querySelector('.set-changelog-mount');
  if (changelogMount) renderChangelogSection(changelogMount);
  const syncMount = container.querySelector('.set-sync-mount');
  if (syncMount) renderSettingsSync(syncMount, { settings, onChange, rows: SETTINGS_ROWS, promoted: buildPromotion(), afterApply: (moved, before, seedMoved = false) => {
    if (moved || seedMoved) {
      // A new profile: nothing offered before it applies any more. Its own
      // Undo belongs to the new generation.
      dropUndoOffer();
      // The values the load moved, and — key by key, not the whole record —
      // the ownership it moved.
      const { [SEED_KEY]: seedBefore, ...values } = before || {};
      offerUndo(moved ? `Profile loaded (${moved} setting${moved === 1 ? '' : 's'})` : 'Profile loaded (which settings follow the defaults)', values, seedPatch(seedBefore, settings[SEED_KEY]));
    }
    repaintPanel({ keepScroll: true });
  } });

  const subtabList = container.querySelector('.set-subtabs');
  if (subtabList) {
    RovingList(subtabList, {
      items: () => [...container.querySelectorAll('.set-subtab')],
      orientation: () => (subtabList.getAttribute('aria-orientation') === 'vertical' ? 'vertical' : 'horizontal'),
      hasHomeEnd: true,
      shouldStopPropagation: true,
      onMove: (target) => {
        const id = target.dataset.advancedGroup;
        target.click();
        container.querySelector(`.set-subtab[data-advanced-group="${CSS.escape(id)}"]`)?.focus();
      },
    });
  }
  container.querySelectorAll('.set-subtab').forEach((button) => {
    button.classList.add('as-railitem');
    button.addEventListener('click', () => {
      const group = button.dataset.advancedGroup;
      settings[ADVANCED_CAT_KEY] = group;
      const picker = container.querySelector('.set-section-select');
      if (picker) picker.value = group;
      onChange({ [ADVANCED_CAT_KEY]: group });
      // A section not yet drawn is drawn now — the whole panel, once.
      if (container.querySelector(`.set-advanced-group[data-advanced-panel="${CSS.escape(group)}"][data-lazy]`)) {
        repaintPanel();
        container.querySelector(`.set-subtab[data-advanced-group="${CSS.escape(group)}"]`)?.focus({ preventScroll: true });
        return;
      }
      MarkSelected(container.querySelectorAll('.set-subtab'), candidate => candidate.dataset.advancedGroup === group, { className: 'on', ariaAttribute: 'aria-selected' });
      container.querySelectorAll('.set-advanced-group').forEach((panel) => {
        panel.hidden = panel.dataset.advancedPanel !== group;
      });
      syncTopicPicker();
      const panel = container.querySelector('.set-panel');
      if (panel) panel.scrollTop = 0;
      filterAdvancedRows();
    });
  });

  // Rows are no longer filtered in place: a query repaints the panel with its
  // matches from every section (`searchResultsHtml`). What is left here is the
  // open topic's own bookkeeping — rows the hand rules hide, the count.
  const filterAdvancedRows = () => {
    const section = container.querySelector('.set-advanced-group:not([hidden])');
    if (section) {
      let total = 0;
      section.querySelectorAll('.set-topic-panel:not([hidden]) .set-row').forEach((row) => {
        total += 1;
        row.hidden = row.dataset.handHidden === 'true';
      });
      const count = section.querySelector('[data-config-count]');
      if (count) count.textContent = `${total} settings`;
    }
    syncSubsectionHeadings();
  };
  container.querySelectorAll('.set-advanced-group').forEach(section => {
    const selectTopic = topic => {
      const key = `settingsAdvancedSubgroup.${section.dataset.advancedPanel}`;
      settings[key] = topic;
      onChange({ [key]: topic });
      MarkSelected(section.querySelectorAll('[data-topic]'), tab => tab.dataset.topic === topic, { className: 'on', ariaAttribute: 'aria-selected' });
      repaintPanel();
      container.querySelector(`.set-advanced-group:not([hidden]) [data-topic="${CSS.escape(topic)}"]`)?.focus({ preventScroll: true });
    };
    section.querySelectorAll('[data-topic]').forEach(tab => {
      tab.addEventListener('click', () => selectTopic(tab.dataset.topic));
      tab.addEventListener('keydown', event => {
        const tabs = [...section.querySelectorAll('[data-topic]')];
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1)
          : step ? tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length] : null;
        if (!next) return;
        event.preventDefault();
        event.stopPropagation();
        next.click();
      });
    });
    section.querySelector('.set-topic-select')?.addEventListener('change', event => selectTopic(event.target.value));
  });
  filterAdvancedRows();

  container.querySelectorAll('[data-btn="prologuePreview"]').forEach(btn => {
    btn.onclick = () => previewPrologue(settings);
  });
  container.querySelectorAll('[data-scene-edit]').forEach(btn => {
    btn.addEventListener('click', () => openPrologueSceneEditor(settings, onChange, { sceneId: btn.dataset.sceneEdit }));
  });
  container.querySelectorAll('[data-scene-place]').forEach(btn => {
    btn.addEventListener('click', () => openPrologueSceneEditor(settings, onChange, { sceneId: btn.dataset.scenePlace, tab: 'Traveller' }));
  });
  container.querySelectorAll('.set-prologue-text').forEach(input => {
    input.addEventListener('input', () => {
      settings[input.dataset.key] = input.value;
      onChange({[input.dataset.key]:input.value});
    });
  });
  // `[data-key]`: only a control that names a setting saves one. The Defaults &
  // sync panel's token field and switch carry no key and are its own to wire.
  container.querySelectorAll('.set-text[data-key]').forEach((input) => {
    // Commit on change/blur (not each keystroke) so we don't re-fetch a manifest
    // mid-type.
    const commit = () => {
      settings[input.dataset.key] = input.value.trim();
      onChange({ [input.dataset.key]: input.value.trim() });
    };
    input.addEventListener('change', commit);
    input.addEventListener('blur', commit);
  });

  const commitColor = (key, value) => {
    settings[key] = value;
    onChange({ [key]: value });
    // The swatch row is the readout as well as the control: a colour picked on
    // the wheel lights its swatch if it happens to be one, and lights none if
    // it is not.
    MarkSelected(container.querySelectorAll(`.set-swatch[data-key="${CSS.escape(key)}"]`), chip => chip.dataset.color.toLowerCase() === value.toLowerCase(), { className: 'on' });
    const wheel = container.querySelector(`.set-wheel[data-key="${CSS.escape(key)}"]`);
    if (wheel && wheel.value.toLowerCase() !== value.toLowerCase()) wheel.value = value;
  };
  container.querySelectorAll('.set-color').forEach(input => {
    input.addEventListener('input', () => commitColor(input.dataset.key, input.value));
  });
  container.querySelectorAll('.set-swatch').forEach(chip => {
    chip.addEventListener('click', () => commitColor(chip.dataset.key, chip.dataset.color));
  });
  // ---- the opening's list editor and preset slots -------------------------
  //
  // Every write goes through one door: the model decides WHICH keys change
  // (prologueReorderChanges / prologueSceneCopy / prologueSceneClear), this
  // applies them the way the reset button already does — `undefined` unsets —
  // and re-renders, because the list, the counts and the per-scene topics are
  // all reading the same settings.
  const applyPrologue = async (changes, refocus = null) => {
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) delete settings[key]; else settings[key] = value;
    }
    if ((await onChange(changes))?.ok === false) { showSettingsNotice('Settings could not be saved.'); return; }
    renderSettings(container, { settings, onChange, grouped, saves, onOffline, previewAttributes, previewLevel, previewClassId, gameProfile });
    // A re-render replaces the button that was pressed, so reordering three
    // places from the keyboard meant hunting for the arrow again after each
    // press. The same control on the same scene takes the focus back.
    if (refocus) container.querySelector(refocus)?.focus({ preventScroll: true });
  };
  // THE ORDER COMES FROM THE SETTINGS, NOT FROM THE DOM. A drag that is
  // abandoned outside the list leaves the rows rearranged with nothing saved,
  // and reading the DOM meant the next arrow press quietly persisted that
  // abandoned arrangement. Every action re-derives the staging and edits it.
  const stagedIds = () => {
    const config = prologueConfig(settings);
    return prologueStagedOrder(config).map(index => config.scenes[index].id);
  };
  container.querySelectorAll('[data-scene-list]').forEach(list => {
    list.querySelectorAll('[data-scene-move]').forEach(btn => btn.addEventListener('click', () => {
      const ids = stagedIds();
      const from = ids.indexOf(btn.dataset.sceneId);
      const to = from + (btn.dataset.sceneMove === 'up' ? -1 : 1);
      if (from < 0 || to < 0 || to >= ids.length) return;
      ids.splice(to, 0, ...ids.splice(from, 1));
      applyPrologue(prologueReorderChanges(ids), `[data-scene-move="${btn.dataset.sceneMove}"][data-scene-id="${CSS.escape(btn.dataset.sceneId)}"]`);
    }));
    list.querySelectorAll('[data-scene-toggle]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.dataset.sceneToggle;
      const scene = prologueConfig(settings).scenes.find(row => row.id === id);
      applyPrologue({ [prologueSettingKey(['scenes', id, 'enabled'])]: scene?.enabled === false },
        `[data-scene-toggle="${CSS.escape(id)}"]`);
    }));
    list.querySelectorAll('[data-scene-copy]').forEach(btn => btn.addEventListener('click', () => {
      const source = btn.dataset.sceneCopy;
      const slot = prologueFreeSlot(prologueConfig(settings));
      // The free slot is never its own source — the markup disables that row's
      // Duplicate, and this refuses it too rather than inserting at the front.
      if (!slot || slot === source) return;
      const ids = stagedIds().filter(id => id !== slot);
      ids.splice(ids.indexOf(source) + 1, 0, slot);
      applyPrologue({ ...prologueSceneCopy(settings, source, slot), ...prologueReorderChanges(ids) },
        `[data-scene-remove="${CSS.escape(slot)}"]`);
    }));
    list.querySelectorAll('[data-scene-remove]').forEach(btn => btn.addEventListener('click', () => {
      applyPrologue(prologueSceneClear(btn.dataset.sceneRemove), '[data-scene-add]');
    }));
    // Dragging writes the same keys as the arrows. A drag that ends anywhere
    // but on another row is ABANDONED: the rows are put back by a re-render,
    // so what is on screen is always what is saved.
    let dragging = null, dropped = false;
    list.querySelectorAll('[data-scene]').forEach(item => {
      item.addEventListener('dragstart', event => {
        dragging = item; dropped = false; item.classList.add('set-scene-dragging');
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', item.dataset.scene);
      });
      item.addEventListener('dragend', () => {
        dragging?.classList.remove('set-scene-dragging');
        const moved = !dropped && dragging;
        dragging = null;
        if (moved) renderSettings(container, { settings, onChange, grouped, saves, onOffline, previewAttributes, previewLevel, previewClassId, gameProfile });
      });
      item.addEventListener('dragover', event => {
        if (!dragging || dragging === item) return;
        event.preventDefault();
        const box = item.getBoundingClientRect();
        item.parentNode.insertBefore(dragging, event.clientY - box.top < box.height / 2 ? item : item.nextSibling);
      });
    });
    list.addEventListener('dragover', event => { if (dragging) event.preventDefault(); });
    list.addEventListener('drop', event => {
      if (!dragging) return;
      event.preventDefault();
      dropped = true;
      applyPrologue(prologueReorderChanges([...list.querySelectorAll('[data-scene]')].map(node => node.dataset.scene)));
    });
  });
  container.querySelectorAll('[data-scene-add]').forEach(btn => btn.addEventListener('click', () => {
    const slot = prologueFreeSlot(prologueConfig(settings));
    if (!slot) return;
    applyPrologue({
      [prologueSettingKey(['scenes', slot, 'enabled'])]: true,
      ...prologueReorderChanges([...stagedIds().filter(id => id !== slot), slot]),
    }, `[data-scene-remove="${CSS.escape(slot)}"]`);
  }));
  container.querySelectorAll('[data-preset-save]').forEach(btn => btn.addEventListener('click', () => {
    try {
      applyPrologue({ [prologueSettingKey(['presets', btn.dataset.presetSave, 'data'])]: prologueSlotPayload(panelSettings || settings) });
      showSettingsNotice('Opening saved to this slot. It travels in your configuration file.');
    } catch (error) { showSettingsNotice(error.message); }
  }));
  container.querySelectorAll('[data-preset-load]').forEach(btn => btn.addEventListener('click', () => {
    try {
      // Loading REPLACES the opening: prologueSlotChanges names the keys to
      // take away as well as the ones to write.
      applyPrologue(prologueSlotChanges(settings[prologueSettingKey(['presets', btn.dataset.presetLoad, 'data'])], settings));
      showSettingsNotice('Opening loaded from this slot. Every other setting is unchanged.');
    } catch (error) { showSettingsNotice(`That slot could not be loaded: ${error.message}`); }
  }));
  container.querySelectorAll('[data-preset-clear]').forEach(btn => btn.addEventListener('click', () => {
    applyPrologue({ [prologueSettingKey(['presets', btn.dataset.presetClear, 'data'])]: undefined });
  }));
  container.querySelectorAll('.set-wheel-toggle').forEach(toggle => {
    toggle.addEventListener('click', () => {
      const wheel = container.querySelector(`.set-wheel[data-key="${CSS.escape(toggle.dataset.wheelToggle)}"]`);
      if (!wheel) return;
      wheel.hidden = !wheel.hidden;
      toggle.setAttribute('aria-expanded', String(!wheel.hidden));
      if (!wheel.hidden) wheel.focus({ preventScroll: true });
    });
  });

  // 'number' rows: the typed field and its slider are ONE value.
  //
  // THE FIELD COMMITS ON change/blur, NOT ON EVERY KEYSTROKE, and that is the
  // whole reason a typed field is usable here: clamping mid-type would fight
  // him. Typing "12" passes through "1", and a per-keystroke clamp would rewrite
  // it under his fingers. The slider commits on `input`, because dragging IS the
  // gesture.
  //
  // EVERY COMMIT GOES THROUGH `resolveNumberRow`, so what reaches the profile is
  // always an integer inside the row's own domain — and it WRITES BACK what it
  // resolved, so a clamp or a rejection is visible in the field instead of being
  // swallowed (Law 0 clause 5).
  container.querySelectorAll('.num-wrap').forEach((wrap) => {
    const field = wrap.querySelector('.set-num');
    const key = field.dataset.key;
    const row = SETTINGS_ROWS.find((r) => r.key === key);
    // ONE COMMIT PATH, WRITTEN FOR TWO CONTROLS BEFORE THE SECOND ONE EXISTS.
    // `mirror` walks every input in the wrap, so Part B's slider is three lines
    // — a tag in the markup above — and cannot fall out of sync with the field,
    // because neither control is the value: the resolved number is.
    const mirror = (val) => {
      for (const input of wrap.querySelectorAll('input')) input.value = String(val);
    };
    const commit = (raw) => {
      // THE CLAMP SAYS SO. `val` is always legal, so the model will never
      // report what he typed; the row does, and stops the moment he types a
      // number the row can take.
      const { value: val, refusal } = commitNumberRow(settings, row, raw);
      mirror(val);
      settings[key] = val;
      const changes = combatPacingChanges(key, val);
      Object.assign(settings, changes);
      onChange(changes);
      for (const choice of container.querySelectorAll('[data-key="combatPacingPreset"]')) {
        if (choice.matches('.choice')) {
          MarkSelected(choice, choice.dataset.val === settings.combatPacingPreset, { className: 'on' });
        } else choice.value = settings.combatPacingPreset || 'custom';
      }
      if (refusal) typedRefusals.set(key, refusal); else typedRefusals.delete(key);
      if (key.startsWith('gameConfig.')) reportAdvancedProblems();
      else {
        // A profile key can be what a gated row inherits, so the inherited
        // values and their sentences are redrawn whatever the key (Codex, #1260).
        refreshGates(container, settings);
      }
    };
    // change/blur, NEVER per keystroke: typing "12" passes through "1", and a
    // clamp on every keypress would rewrite the value under his fingers.
    field.addEventListener('change', () => commit(field.value));
    field.addEventListener('blur', () => commit(field.value));
    wireStepper(wrap, { read: () => resolveNumberRow(settings, row), commit, min: row.min, max: row.max, step: row.step ?? 1, stepFor: (v) => buttonStep(row, v) });
  });

  mountFlickPractice(container, settings, UI_DEFAULTS.touchFlick);

  container.querySelectorAll('.range-wrap').forEach((wrap) => {
    const slider = wrap.querySelector('.set-range');
    const field = wrap.querySelector('.set-range-num');
    const key = slider.dataset.key;
    const commit = (raw) => {
      const val = Math.min(100, Math.max(0, Math.round(Number(raw)) || 0));
      slider.value = String(val);
      field.value = String(val);
      settings[key] = val;
      onChange({ [key]: val });
      refreshConditionNotes(container, settings);
    };
    field.addEventListener('change', () => commit(field.value));
    wireStepper(wrap, { read: () => Number(field.value), commit, min: 0, max: 100, step: 1 });
  });

  container.querySelectorAll('[data-reset-key]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.resetKey;
      if (btn.closest('.set-row')?.querySelector('[data-key]:disabled')) return;
      typedRefusals.delete(key);
      await resetKeys(settings, onChange, [key], `${stripTags(rowByKey(key)?.label || key)} reset`);
      if (!lifecycleSentinel.isConnected) return;
      repaintPanel({ keepScroll: true });
      container.querySelector(`[data-row-key="${CSS.escape(key)}"] [data-key], [data-row-key="${CSS.escape(key)}"] .toggle`)?.focus({ preventScroll: true });
    });
  });

  container.querySelectorAll('[data-developer-switch]').forEach((btn) => {
    btn.addEventListener('change', () => {
      const on = setDebugEnabled(btn.checked);
      showSettingsNotice(on ? 'Developer tools on: tuning and diagnostics sections are shown.' : 'Developer tools off.');
      repaintPanel({ keepScroll: true });
    });
  });

  container.querySelectorAll('[data-btn="downloadSaves"]').forEach((btn) => {
    btn.addEventListener('click', () => onOffline?.());
  });

  container.querySelectorAll('[data-btn="resetAllSettings"]').forEach((btn) => {
    btn.addEventListener('click', () => confirmResetAll(async () => {
      await resetKeys(settings, onChange, allResettableKeys(settings), 'All settings reset');
      if (!lifecycleSentinel.isConnected) return;
      renderSettings(container, { settings, onChange, grouped, saves, onOffline, previewAttributes, previewLevel, previewClassId, gameProfile });
      container.querySelector('[data-btn="resetAllSettings"]')?.focus({ preventScroll: true });
    }, btn));
  });

  // The settings buttons, wired on a root: the panel, or a settings-group window that holds them.
  const wireSettingsButtons = (root) => {
  root.querySelectorAll('[data-btn="commandLog"]').forEach((btn) => {
    btn.addEventListener('click', openDebugLog);
  });

  root.querySelectorAll('details[data-more-topic]').forEach((more) => {
    more.addEventListener('toggle', () => rememberMoreOpen(more.dataset.moreTopic, more.open));
  });

  root.querySelectorAll('[data-btn="effectsMenu"]').forEach((btn) => {
    btn.addEventListener('click', () => OpenEffectsModal({ settings, onChange, opener: btn }));
  });

  root.querySelectorAll('[data-btn^="groupModal."]').forEach((btn) => {
    btn.addEventListener('click', () => OpenSettingsGroup({ id: btn.dataset.btn.slice('groupModal.'.length), settings, onChange, opener: btn, wireButtons: wireSettingsButtons }));
  });

  root.querySelectorAll('[data-btn="gameConfigExport"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Saving…';
      const result = await saveEveryStoredSetting(panelSettings || settings);
      btn.disabled = false;
      btn.textContent = result.ok ? (result.method === 'save-as' ? 'Saved' : 'Downloaded') : 'Unavailable';
      showSettingsNotice(result.ok
        ? `${result.filename} ${result.method === 'save-as' ? 'saved.' : 'downloaded locally.'}`
        : 'This browser could not create a local configuration file.');
      setTimeout(() => { if (btn.isConnected) btn.textContent = 'Export JSON'; }, 2000);
    });
  });

  // ONE IMPORTER, TWO DOORS. The opening's scene file is the same format under
  // a narrower name (parseAdvancedConfigFile recognises an art-studio preset and
  // turns it into ordinary overrides), so the scene door is this door with a
  // different label — not a second reader that could drift from it.
  //
  // THE SCENE DOOR IS STILL NARROWER THAN THE READER. Both exports are .json and
  // the whole-game one has the likelier filename, so picking the wrong one in
  // Advanced → Opening is one mis-click — and the reader would have applied
  // every balance and interface override in it under a notice that said only
  // "Loaded 412 settings". The door that says scenes takes scenes, and says so
  // by name when handed something wider.
  for (const buttonKey of ['gameConfigImport', 'prologueSceneImport']) root.querySelectorAll(`[data-btn="${buttonKey}"]`).forEach(btn => {
    const openingOnly = buttonKey === 'prologueSceneImport';
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.json,application/json';
    picker.hidden = true;
    picker.dataset.configImport = '';
    btn.after(picker);
    btn.addEventListener('click', () => { picker.value = ''; picker.click(); });
    picker.addEventListener('change', async () => {
      const file = picker.files?.[0];
      if (!file) return;
      btn.disabled = true;
      try {
        if (file.size > 1024 * 1024) throw new Error('Choose a settings JSON file smaller than 1 MB.');
        // A raised floor is reported, not thrown: the rest of the file lands.
        const warnings = [];
        const text = await file.text();
        if (!openingOnly) {
          let maybeScoring = null;
          try { maybeScoring = JSON.parse(text); } catch { /* fall through to advancedConfig parser */ }
          if (maybeScoring && typeof maybeScoring === 'object' && maybeScoring.model && maybeScoring.costs && maybeScoring.effects && maybeScoring.statuses) {
            const applied = SetCustomScoring(maybeScoring);
            if (!applied.ok) throw new Error(`Invalid scoring JSON: ${applied.errors.join(' ')}`);
            try { localStorage.setItem(CUSTOM_SCORING_STORAGE_KEY, JSON.stringify(maybeScoring)); } catch { /* storage unavailable */ }
            showSettingsNotice(`Loaded custom scoring configuration (${file.name}). Card and item scoring now use it.`);
            return;
          }
        }
        const changes = parseAdvancedConfigFile(text, contentBundle, settings, SETTINGS_ROWS, warnings, { dropRetiredLegacy: true });
        const outside = openingOnly ? Object.keys(changes).filter(key => !key.startsWith(PROLOGUE_PREFIX)) : [];
        if (outside.length) {
          throw new Error(`that file carries ${outside.length} setting${outside.length === 1 ? '' : 's'} from outside the opening. Load it under Advanced → Export, or export the opening on its own first. Nothing was imported.`);
        }
        if (!container.isConnected) return;
        // A sync profile loaded by hand keeps the ownership it records.
        const saved = { ...changes, ...importOwnership(text, changes, settings, buildPromotion()) };
        const problem = promotionProblem(contentBundle, settings, saved);
        if (problem) throw new Error(`with this build's promoted defaults in place, ${problem} Nothing was imported.`);
        const result = await onChange(saved);
        if (result?.ok === false) throw new Error('Settings could not be saved.');
        Object.assign(settings, saved);
        dropUndoOffer(); // an imported configuration replaces what an Undo was taken from
        renderSettings(container, { settings, onChange, grouped, saves, onOffline, previewAttributes, previewLevel, previewClassId, gameProfile });
        RedrawSettingsWindows();
        showSettingsNotice(`Loaded ${Object.keys(changes).length} settings. Existing saved runs are unchanged.${warnings.length ? ` ${warnings.join(' ')}` : ''}`);
      } catch (error) {
        showSettingsNotice(`Import failed: ${error.message}`);
      } finally { btn.disabled = false; }
    });
  });

  root.querySelectorAll('[data-btn="prologueSceneExport"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Saving…';
      const result = await saveJsonFile(prologueScenePreset(panelSettings || settings), {
        filename: 'ashen-spire-opening.json',
        description: 'Ashen Spire opening scenes',
      });
      btn.disabled = false;
      btn.textContent = result.ok ? (result.method === 'save-as' ? 'Saved' : 'Downloaded') : 'Unavailable';
      showSettingsNotice(result.ok
        ? `${result.filename} ${result.method === 'save-as' ? 'saved.' : 'downloaded locally.'} The same settings also travel in the whole game configuration.`
        : 'This browser could not create a local configuration file.');
      setTimeout(() => { if (btn.isConnected) btn.textContent = 'Export JSON'; }, 2000);
    });
  });

  // EXPORT WHAT THE FILE EXPECTS, AND SAY WHERE IT GOES. The block this copies
  // is the shape content/config/ui/components/card.json already uses, so a size
  // worth keeping is pasted in rather than transcribed — transcription is where
  // a number would get changed on the way home.
  //
  // It is a FRAGMENT, nested at `sizing.levels`, and the row note says so. An
  // earlier draft emitted a bare `{ levels: … }` and described it as the file:
  // pasted over card.json that leaves no `sizing` block at all and the config
  // builder refuses it. The path comes from `cardSizingExportPath` so this note
  // and the model cannot drift about where the text belongs.
  // A REFUSAL RESOLVED AT BOOT HAS NOBODY TO TELL, SO IT IS RE-ASKED HERE.
  // `showSettingsNotice` is a no-op before this panel exists, and a bad ladder
  // stored in a profile is decided at startup — so on reload the sliders showed
  // the rejected numbers, the authored widths were in force, and nothing said
  // why until the next edit. Re-running the pure validator when Settings opens
  // costs nothing and closes that window; it reads the same settings bag the
  // boot path did, so the two cannot disagree.
  {
    const { refused } = cardLevelsWithOverrides(settings);
    if (refused) showSettingsNotice(`Card sizes unchanged: ${refused}. The authored sizes are in use, and Export will copy those.`, 'card-size');
    else clearSettingsNotice('card-size');
  }
  // A LATE CLIPBOARD LANDING THAT HAD NO PANEL TO SPEAK TO WAITS HERE FOR ONE,
  // and it waits until AFTER the refusal check above: that check clears the
  // `card-size` tag when the ladder is valid, so flushing any earlier would
  // have posted the held notice and wiped it in the same render.
  if (deferredCardSizeNotice) {
    const held = deferredCardSizeNotice;
    deferredCardSizeNotice = null;
    showSettingsNotice(held.msg);
  }
  root.querySelectorAll('[data-btn="cardSizeExport"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const { levels, refused } = cardLevelsWithOverrides(settings);
      const text = cardSizingExport(levels);
      // A CLIPBOARD THAT NEVER ANSWERS IS NOT THE SAME AS ONE THAT REFUSES, AND
      // ONLY THE SECOND WAS HANDLED. `catch` covers a rejection; it does not
      // cover a promise that simply never settles, which is what
      // `navigator.clipboard.writeText` does here — measured in headless
      // Chromium on a secure context with the API present: still `pending`
      // after 1.5s, never resolved, never rejected. The `await` then never
      // returned, so nothing below it ran: no notice, no console fallback, and
      // the button sat on "Copy" for ever. The export had no failure path at
      // all on such a browser, only the appearance of one.
      //
      // So the wait is bounded, and a clipboard that has not answered in time
      // is treated exactly like one that said no.
      // NO API IS A FAILURE, NOT A SUCCESS. Wrapping the call in
      // `Promise.resolve(...)` to bound the wait turned the MISSING-clipboard
      // case into a pass: `navigator.clipboard?.writeText(text)` is `undefined`
      // on an insecure context or an older browser, and
      // `Promise.resolve(undefined).then(() => true)` says it worked. The button
      // would read "Copied", the notice would agree, and the console fallback
      // would be skipped — leaving no export anywhere. The API is checked before
      // the race rather than inferred from it.
      // A RACE DOES NOT CANCEL THE LOSER. `writeText` cannot be aborted, so a
      // write that is merely SLOW — a browser holding it while it asks for
      // clipboard permission — still lands after the timeout has declared it
      // failed. Two consequences, and only the second can be prevented:
      //
      //   * The clipboard ends up holding this block after the UI said it did
      //     not. Nothing in the platform can undo that, so it is SAID rather
      //     than hidden: a late landing posts a notice naming what arrived.
      //   * Two exports could otherwise be in flight at once and land in
      //     either order, so the newer text loses to the older. That one is
      //     preventable: while a write is outstanding the button refuses to
      //     start another, and says why.
      // REFUSING THE WRITE IS NOT REFUSING THE EXPORT, and the first version of
      // this guard confused the two. `writeText` that NEVER settles — the very
      // case the timeout exists for — leaves the flag raised for the rest of
      // the session, because only `write.then` lowers it. Returning early there
      // meant the second click did nothing at all: no console block, no button
      // change, and a slider moved afterwards could not be exported by ANY
      // route. So a held clipboard now takes the fallback path instead of the
      // door: the block is serialised and logged exactly as an unreachable
      // clipboard's is, and only the second WRITE is withheld.
      const CLIPBOARD_WAIT_MS = 1200;
      let copied = false;
      const held = exportWritePending;
      if (!held && typeof navigator.clipboard?.writeText === 'function') {
        const write = navigator.clipboard.writeText(text).then(() => true, () => false);
        exportWritePending = true;
        // ASK THE TIMER, NOT THE RESULT, WHETHER THIS WAS LATE. Keying the
        // announcement on `copied` was wrong by one microtask: this handler is
        // subscribed to `write` BEFORE `Promise.race` is, so on an ordinary
        // fast copy it runs while `copied` is still its initial `false` and
        // announced a late landing that never happened. The timeout callback
        // runs before the race resolves, so its own flag is the honest witness.
        let timedOut = false;
        const timeout = new Promise((settle) => setTimeout(() => { timedOut = true; settle(false); }, CLIPBOARD_WAIT_MS));
        // Whenever it settles — before or long after the timeout — the flag is
        // released, and a landing the user was told had failed is announced. By
        // then the panel may have been closed and reopened and the sliders
        // moved, and this callback CANNOT TELL: the bag it could compare
        // against is the one its own render opened with. So it names what it
        // knows — the block is the one from that copy, not a fresh read of the
        // sliders — and leaves the reader to look at them.
        write.then((landed) => {
          exportWritePending = false;
          if (!landed || !timedOut) return;
          // UNTAGGED ON PURPOSE. The `card-size` tag exists so a REFUSAL can be
          // withdrawn once the ladder is valid — and `applyCardSizeSettings`
          // (`src/main.js`) clears that tag on every settings change, so a
          // tagged announcement was wiped by the next tab click: measured as an
          // EMPTY notice element after reopening Settings. This is news, not a
          // standing claim about the sliders, so nothing should withdraw it.
          const msg = 'The clipboard answered late: it now holds the block from that copy, not a fresh read of the sliders.';
          console.warn(`card sizes: ${msg}`);
          if (!showSettingsNotice(msg)) deferredCardSizeNotice = { msg };
        });
        try {
          copied = await Promise.race([write, timeout]);
        } catch {
          copied = false;
        }
      }
      btn.textContent = copied ? 'Copied' : 'See log';
      if (!copied) console.log(`${cardSizingExportPath}\n${text}`);
      // "Copied" WHEN NOTHING WAS COPIED IS THE WORST OF THE THREE OUTCOMES.
      // The notice below said it regardless, so a browser that refuses the
      // clipboard produced a confident lie. The wording now follows `copied`.
      // SAY WHAT WAS COPIED WHEN IT IS NOT WHAT IS ON THE SLIDERS. A refused
      // ladder falls back to the authored table, so this button hands over the
      // AUTHORED numbers while the controls still show the rejected ones —
      // silently, until now. Copying the wrong sizes and passing them on as a
      // new default is the one outcome this feature must not produce quietly.
      // THE WAIT IS A WINDOW, AND THE SIZES CAN MOVE INSIDE IT. Bounding the
      // clipboard wait made this visible: the notice is posted up to
      // CLIPBOARD_WAIT_MS after the click, and a slider moved in between left it
      // announcing "the AUTHORED sizes are in use" while the tuned ones were
      // live — the same lie as the stale refusal, arriving late instead of
      // staying behind. So the ladder is re-asked at the moment of speaking, and
      // when it has changed the notice says the text is stale rather than
      // describing a state that has passed.
      // ASK THE LIVE PANEL, NOT THIS CLOSURE. Within one render the captured
      // bag is right — the rows write into it before calling `onChange` — but
      // a panel closed and reopened inside this wait leaves this handler
      // holding a bag the new panel never touches, so it would compare the
      // copied block against numbers nobody is looking at and could call it
      // current while the visible sliders say otherwise.
      const settled = cardLevelsWithOverrides(panelSettings || settings);
      const settledRefusal = settled.refused;
      // COMPARE THE THING, NOT A PROXY FOR IT. The first version of this asked
      // whether the REFUSAL MESSAGE had changed, which cannot see one valid
      // ladder replaced by another — both are `null`, so a slider moved from
      // 300 to 320 inside the wait left the notice claiming the tuned sizes
      // were copied while `text` still held the old ones. The question is
      // whether the block that was serialised is still the block the settings
      // would produce, so that is what is asked.
      // BOTH HALVES, because either alone has a blind spot. Comparing only the
      // block misses valid -> INVALID: a refused ladder falls back to the
      // authored table, so an export that started from the authored defaults
      // serialises identically and `moved` stays false — then the captured
      // `refused` (null) says "Copied the tuned sizes" while the controls are
      // being rejected. Comparing only the verdict misses valid -> valid, which
      // is what the previous commit fixed. The pair covers both.
      const moved = settledRefusal !== refused || cardSizingExport(settled.levels) !== text;
      const what = moved
        ? 'sizes that have since changed (copy again)'
        : settledRefusal
          ? `the AUTHORED sizes, not the ones shown: ${settledRefusal}`
          : `the tuned sizes (${cardSizingExportPath})`;
      if (refused) console.warn(`card sizes: override refused — ${refused}; the authored table is in use.`);
      // TAGGED WHEN IT SPEAKS ABOUT A REFUSAL, because an untagged notice cannot
      // be withdrawn by the one that posted it. Exporting under a broken ladder
      // replaced the tagged refusal with an untagged one, and then correcting
      // the slider could not clear it — Settings went on claiming the authored
      // sizes had been copied while the tuned ones were live. The tag follows
      // whether this notice is about a refusal, not who happened to post it.
      showSettingsNotice(copied
        ? `Copied ${what}.`
        : held
          ? `A copy is still with the clipboard, so this one is in the browser console instead: ${what}. Starting a second write could land out of order.`
          : `Could not reach the clipboard. The block is in the browser console: ${what}.`,
      settledRefusal ? 'card-size' : '');
      setTimeout(() => { btn.textContent = t('common.copy'); }, 2000);
    });
  });
  };
  wireSettingsButtons(container);

  // Display settings apply after durable persistence, so derived readouts must
  // wait for onChange. A pane can be closed or replaced while that promise runs.
  const commitChoice = async (control, value) => {
    const key = control.dataset.key;
    const choices = control.matches('.choice') ? [...control.parentElement.querySelectorAll('.choice')] : [control];
    if (control.disabled) return;
    const disabled = choices.map(choice => choice.disabled);
    const hadValue = Object.hasOwn(settings, key);
    const previous = settings[key];
    const previousSeed = settings[SEED_KEY];
    const wasAt = control.getBoundingClientRect().top;
    choices.forEach(choice => { choice.disabled = true; });
    const changes = combatPacingChanges(key, value);
    const previousChanges = Object.fromEntries(Object.keys(changes).map(name => [name, settings[name]]));
    Object.assign(settings, changes);
    let result;
    try { result = await onChange(changes); }
    catch (error) {
      result = { ok: false };
      if (lifecycleSentinel.isConnected && control.isConnected) showSettingsNotice(error.message);
    }
    if (result?.ok === false) {
      for (const [name, prior] of Object.entries(previousChanges)) {
        if (prior === undefined) delete settings[name]; else settings[name] = prior;
      }
      if (hadValue) settings[key] = previous; else delete settings[key];
      if (previousSeed === undefined) delete settings[SEED_KEY]; else settings[SEED_KEY] = previousSeed;
    }
    // Both guards matter: the overlay keeps its container when another tab
    // replaces the Settings controls; a modal can instead detach everything.
    if (!lifecycleSentinel.isConnected || !control.isConnected || !container.contains(control)) return;
    const row = SETTINGS_ROWS.find(row => row.key === key);
    const selected = settings[key] ?? rowDefault(row);
    choices.forEach((choice, index) => {
      choice.disabled = disabled[index];
      if (choice.matches('.choice')) {
        MarkSelected(choice, String(selected) === choice.dataset.val, { className: 'on' });
      } else choice.value = String(selected);
    });
    for (const name of ['combatStepPause', 'animationStepDuration']) {
      if (!Object.hasOwn(changes, name)) continue;
      for (const input of container.querySelectorAll(`[data-key="${name}"]`)) {
        const wrap = input.closest('.num-wrap');
        for (const field of wrap ? wrap.querySelectorAll('input') : [input]) {
          if (field.matches('input')) field.value = String(settings[name]);
        }
      }
    }
    markModified(container, settings, changes);
    if (key.startsWith('gameConfig.')) reportAdvancedProblems();
    else refreshGates(container, settings);
    refreshApplied(container, settings);
    refreshConditionNotes(container, settings);
    anchorPressed(container, control, wasAt);
  };

  container.querySelectorAll('.set-choice-select[data-key]').forEach(select => {
    select.addEventListener('change', () => commitChoice(select, select.value));
  });

  container.querySelectorAll('.choice').forEach(btn => {
    btn.addEventListener('click', () => commitChoice(btn, btn.dataset.val));
  });

  container.querySelectorAll('.toggle[data-key]').forEach((btn) => {
    btn.addEventListener('change', async () => {
      if (btn.dataset.action) {
        // The browser flips the box first; fullscreen is the truth, so the box is set back from it.
        btn.checked = !btn.checked;
        const result = await toggleFullscreen();
        syncFullscreen(result.ok || result.reason === 'unsupported'
          ? ''
          : UiFullText(FULLSCREEN_REFUSED_TEXT_ID));
        return;
      }
      const now = btn.checked;
      const row = SETTINGS_ROWS.find((candidate) => candidate.key === btn.dataset.key);
      const stored = row && row.positiveWhen === false ? !now : now;
      settings[btn.dataset.key] = stored;
      onChange({ [btn.dataset.key]: stored });
      if (btn.dataset.key.startsWith('gameConfig.')) reportAdvancedProblems();
      refreshConditionNotes(container, settings);
    });
  });
  reportAdvancedProblems();
  }; // ---- end wire() ---------------------------------------------------

  wire();
  paintUndo();

  // THE ART-QUALITY FOLDER BUTTON, delegated once per container: the button
  // lives in an applied slot that refreshApplied() rebuilds, so a listener on
  // the button itself would be lost on the next change. The handler reads the
  // settings of the latest render; the folder picker must open inside the click.
  container._artQualitySettings = settings;
  if (!container._artQualityWired) {
    container._artQualityWired = true;
    container.addEventListener('click', (event) => {
      // Retry (step 5): load the built-in art again, through the same queue as
      // a tier switch; the row's line says how it went.
      const retry = event.target.closest?.('[data-art-retry]');
      // Refused while one is in flight, whatever the button's attributes say.
      if (retry) { if (!retryRunning() && retry.getAttribute('aria-disabled') !== 'true') retryBuiltInArt(container._artQualitySettings); return; }
      if (!event.target.closest?.('[data-art-folder]')) return;
      pickHighResFolder(container._artQualitySettings);
    });
  }

  // Declared before the observer that reads it: the early return below skips
  // the claim, and a `let` read before its declaration is a crash, not a false.
  let claimedRing = false;
  // Assigned below once the strip exists; declared here for the same reason.
  let nav = null;

  // Auto's applied value moves with the window even though the setting does not.
  // ONE listener per open, not one per tab switch: the readout lives on a row
  // inside Display, so a player who visits Display four times would otherwise
  // collect four handlers that all write the same number.
  const onResize = () => { refreshApplied(container, settings); };
  window.addEventListener('resize', onResize);
  const onFullscreenChange = () => syncFullscreen();
  const onFullscreenError = () => syncFullscreen(UiFullText(FULLSCREEN_REFUSED_TEXT_ID));
  const stopRowHints = WatchSettingsRowHints(container);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  document.addEventListener('fullscreenerror', onFullscreenError);
  document.addEventListener('webkitfullscreenerror', onFullscreenError);
  // The settings container is rebuilt on every open, so the listener is dropped
  // with it rather than accumulating one per visit. Same observer releases the
  // bumpers if this strip took them.
  const obs = new MutationObserver(() => {
    if (lifecycleSentinel.isConnected) return;
    window.removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    document.removeEventListener('fullscreenerror', onFullscreenError);
    document.removeEventListener('webkitfullscreenerror', onFullscreenError);
    stopRowHints();
    if (claimedRing) setTabRing(null);
    nav?.release();
    obs.disconnect();
  });
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    obs.observe(document.body, { childList: true, subtree: true });
  }

  if (!grouped || !cats.length) return;

  // ---- the strip: selection, tooltips, and the ring ------------------------

  // RAIL OR SELECTOR is the kit's W1 category navigation (kit/categoryNav.js,
  // CategoryNavModel): the same component, model and budget as every other
  // categorized W1 surface. It adopts the `.set-tabs` rail drawn above, puts
  // the `[Section ▾]` selector (`.set-cat-select`) before it, and Escape with
  // its list open closes the list, not Settings. `data-settings-nav` and
  // `data-nav-open` mirror its state for the instruments that read them.
  const railed = container.querySelector('.set-railed');
  railed.dataset.catNav = 'selector';
  railed.dataset.settingsNav = 'selector';
  placeAdvancedNavigation('selector');
  const rail = container.querySelector('.set-tabs');
  rail.setAttribute('aria-orientation', 'horizontal');
  nav = { start: () => rail.querySelector('[aria-selected="true"]'), release() {} };
  rail.querySelectorAll('.set-tab').forEach(tab => {
    tab.addEventListener('click', () => selectCategory(tab.dataset.member));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? cats[0] : event.key === 'End' ? cats.at(-1)
        : stepCategory(cats, current, event.key === 'ArrowRight' ? 1 : -1);
      selectCategory(next);
      nav.start()?.focus();
    });
  });

  function selectCategory(cat) {
    if (!cats.includes(cat) || cat === current) return;
    current = cat;
    settings[CAT_KEY] = cat;
    // Persisted through the same free bag every other setting rides in
    // (`meta.settings`) — no save-schema change. IN COMBAT IT DOES NOT PERSIST
    // and cannot: that mount passes a synthetic meta with no onChange, so the
    // choice is per-mount there. Stated, not hidden — and not new: the armoury
    // view has always been per-mount at that same call site.
    onChange({ [CAT_KEY]: cat });
    MarkSelected(container.querySelectorAll('.set-tab'), tab => tab.dataset.member === cat, { className: 'on', ariaAttribute: 'aria-selected', ariaCurrent: 'true' });
    // A tab switch is a new screenful: repaintPanel starts it at the top, or
    // the player lands mid-way down a section they have never seen.
    repaintPanel();
  }

  // Selection is the nav's `choose`; a pick from the opened selector list
  // closes it and hands focus back to the selector, which now names the pick.
  container.querySelectorAll('.set-tab').forEach((b) => {
    // Law 3 clause 4: hover AND the pad/keyboard focus cursor. `title=` alone
    // does not satisfy it — touch and gamepad players never see one.
    attachTooltip(b, () => `<b>${esc(categoryLabel(b.dataset.member))}</b><br>${esc(categoryTip(b.dataset.member))}`);
  });

  // Law 3 clauses 1 + 1a: RB → next, LB → previous, wrap at BOTH ends, over the
  // same set in the same order. The ring is the `cats` array — one order, and
  // the widget is not consulted.
  //
  // CLAIMED ONLY IF FREE. See hasTabRing() in input.js for the ruling: on the
  // in-run overlay this strip sits INSIDE another tab set, and the bumpers stay
  // with the outer one so RB never changes meaning between two tabs of the same
  // menu. Nothing is passed in; the answer is derived from whether a ring is
  // already held.
  if (!hasTabRing()) {
    claimedRing = true;
    const step = (d) => selectCategory(stepCategory(cats, current, d));
    setTabRing({ prev: () => step(-1), next: () => step(1) });
  }
  restoreView(container, view);
  return { nav };
}

/**
 * showSettingsNotice(msg) — say something in the open Settings modal. Exists so
 * a refused write can answer instead of being a silent no-op (#67); no-op when
 * Settings is not open.
 */
export function showSettingsNotice(msg, tag = '') {
  // BOTH doors. This used to look only for the modal's own body, so on the
  // in-run overlay it would have been a silent no-op — the very defect it
  // exists to fix, one layer down (#67, Sunna's D18). renderSettings marks
  // whatever container it filled, so the notice lands wherever Settings is.
  const host = document.querySelector('[data-settings-host]');
  // RETURNS WHETHER IT SPOKE, because one caller — the late clipboard landing —
  // has to know: its news arrives after its panel may have closed, and a false
  // here is what sends it to the deferred slot instead of nowhere.
  if (!host) return false;
  let el = host.querySelector('.set-notice');
  if (!el) {
    el = document.createElement('p');
    el.className = 'set-notice';
    el.setAttribute('role', 'status');
    host.prepend(el);
  }
  el.textContent = msg;
  if (tag) el.dataset.noticeTag = tag; else delete el.dataset.noticeTag;
  return true;
}

/**
 * Withdraw a notice this caller put up, and only that one.
 *
 * A refusal that has since been resolved must stop being announced — a slider
 * moved back into a valid ladder left "the authored sizes are in use" standing
 * while the tuned sizes were in force. Clearing unconditionally would wipe
 * whatever else had spoken last, so a notice carries its owner's tag and only
 * its owner can take it down.
 */
export function clearSettingsNotice(tag) {
  const host = document.querySelector('[data-settings-host]');
  const el = host?.querySelector('.set-notice');
  if (el && el.dataset.noticeTag === tag) {
    el.textContent = '';
    delete el.dataset.noticeTag;
  }
}

// `onOffline` was destructured here and then dropped: both renderSettings calls
// below left it out, so main.js handed this door `showOfflinePlay` and the
// title screen's Settings never grew the button it opens. The changelog for
// #1213 promises Download & saves "from Title or Settings", and only one of
// those two was telling the truth. It is forwarded now, and lands in the same
// one-row bar the in-run overlay uses.
export function openSettings({ meta, onChange, saves = null, onOffline = null, previewAttributes = null, previewLevel = null, previewClassId = null, gameProfile = null }) {
  const settings = meta.settings || (meta.settings = {});
  // ONE DOOR-OPENER (kit §09): the shell owns veil, head, foot and dismissal;
  // this surface owns only the body, which is the NavRail + Pane it always was.
  const done = button({ label: 'Done and Save', weight: 'primary', id: 'set-close' });
  const load = button({ label: 'Load settings', id: 'settings-load' });
  // W1a header: the title and the exit, nothing above them. The old eyebrow
  // ("Title") named the door it was opened from, which W1a does not carry.
  let rendered = null;
  const door = openModal({
    size: 'lg',
    className: 'settings-modal',
    titleId: 'settings-modal-title',
    title: t('settings.title'),
    closeLabel: t('settings.close'),
    bodyClassName: 'set-body',
    body: (host) => { rendered = renderSettings(host, { settings, onChange, saves, onOffline, previewAttributes, previewLevel, previewClassId, gameProfile }); },
    secondary: pageDebug() ? [load] : [],
    primary: done,
    footSize: 'short',
  });
  const picker = document.createElement('input');
  picker.type = 'file'; picker.accept = '.json,application/json'; picker.hidden = true;
  load.after(picker);
  load.addEventListener('click', () => { picker.value = ''; picker.click(); });
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw new Error('Choose a file smaller than 1 MB.');
      const warnings = [];
      const text = await file.text();
      const changes = parseAdvancedConfigFile(text, contentBundle, settings, SETTINGS_ROWS, warnings, { dropRetiredLegacy: true });
      // A sync profile loaded by hand keeps the ownership it records.
      const saved = { ...changes, ...importOwnership(text, changes, settings, buildPromotion()) };
      const problem = promotionProblem(contentBundle, settings, saved);
      if (problem) throw new Error(`with this build's promoted defaults in place, ${problem} Nothing was imported.`);
      if ((await onChange(saved))?.ok === false) throw new Error('Settings could not be saved.');
      Object.assign(settings, saved);
      dropUndoOffer(); // an imported configuration replaces what an Undo was taken from
      rendered = renderSettings(door.body, { settings, onChange, saves, onOffline, previewAttributes, previewLevel, previewClassId, gameProfile });
      RedrawSettingsWindows();
      showSettingsNotice(warnings.length ? `Settings loaded. ${warnings.join(' ')}` : 'Settings loaded.');
    } catch (error) { showSettingsNotice(`Import failed: ${error.message}`); }
  });
  done.addEventListener('click', () => {
    if (!pageDebug() || settings.promptSettingsExport === false) { door.close(); return; }
    const exportButton = button({ label: 'Export configuration', weight: 'primary' });
    const skip = button({ label: 'Not now' });
    const body = document.createElement('div');
    body.innerHTML = '<p>Your settings are saved. Export a configuration file to keep a backup?</p>'
      + '<label class="set-export-choice"><input type="checkbox" checked> Ask when I press Done and Save</label>';
    body.querySelector('input').addEventListener('change', event => {
      settings.promptSettingsExport = event.target.checked;
      onChange({ promptSettingsExport: event.target.checked });
    });
    const prompt = openModal({ size: 'sm', title: 'Export configuration?', bodyClassName: 'set-export-body', body, primary: exportButton, secondary: [skip] });
    skip.addEventListener('click', () => { prompt.close(); door.close(); });
    exportButton.addEventListener('click', async () => {
      exportButton.disabled = true;
      const result = await saveEveryStoredSetting(panelSettings || settings);
      exportButton.disabled = false;
      if (result.ok) { prompt.close(); door.close(); }
      else exportButton.textContent = 'Try export again';
    });
  });
  // The selected tab on a rail; the [Section ▾] selector on a compact host.
  (rendered?.nav?.start() || door.veil.querySelector('#set-close'))?.focus({ preventScroll: true });
  // The shell's handle ({ close, ... }) so a caller that opened Settings can close it
  // when an import replaces the profile under it (main.js refreshAfterImport).
  return door;
}
