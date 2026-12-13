// src/ui/models/SettingsRowsModel.js — the settings row table, as data.
//
// Every row the Settings screen draws is declared here (SETTINGS_ROWS) or
// derived here from content (the authored advanced-config rows, the wireframe
// choice catalogue, the grace-refill table). The screen, src/ui/screens/
// settings.js, reads this table and draws it; nothing in here touches the DOM.
// The hooks a row carries (`note`, `applied`, `choiceDisabled`) are plain
// functions of the settings bag that return text or markup strings.

import settings from '../../../games/ashenspire/ui/settings/rows.json' with { type: 'json' };
import { balance } from '../../content/balance.js';
import { cardLevels, cardWidthBounds } from './CardSizeModel.js';
import { liveAdvancedConfigRows } from '../../model/advancedConfig.js';
import { contentBundle } from '../../content/index.js';
import { t, UiFullText } from '../strings.js';
import { WIREFRAME_CHOICE_GROUPS } from './WireframeChoiceModel.js';
import { graceRefillTable } from '../../model/gracerefill.js';
import { COMBAT_LOG_PALETTE_DEFAULTS } from './CombatLogPaletteModel.js';
import { rangeSettingsRows } from './RangeSettingsModel.js';
import { tooltipSettingsRows } from '../../model/tooltipSettings.js';
import { AUTOMATION_DEFAULTS, ACTION_PACING } from '../../model/autoCombatPolicy.js';
import { resolveMotionIdle, EffectsSummary, SURFACE_CHOICES } from '../performance.js';
import { TITLE_ENTRANCE_TIMING } from './StartupGateModels.js';
import { MAP_ZOOM_DEFAULT, ZOOM_STEPS, MAP_FREE_PAN_DEFAULT } from '../../model/map/mapview.js';
import { MAP_MODE_DEFAULT, MAP_MODES, SHRINE_GLOW_DEFAULT } from '../../model/map/mapknowledge.js';
import { ART_QUALITY_KEY, ART_AUTO, ART_QUALITY_CHOICES, LEGACY_ART_QUALITY } from '../highResArt.js';
import { tierChoiceDisabled } from '../artTier.js';
import { CARD_ART_STYLE_KEY, CARD_ART_SIMPLE, CARD_ART_STYLE_CHOICES } from '../cardArtStyle.js';
import { LORE_TYPE_DEFAULTS, LORE_FACES, LEGACY_LORE_FACES, LORE_SIZES, LORE_LEADING, LORE_TRACKING, LORE_SLANTS } from './LoreTypeModel.js';
import { offlinePlay } from '../../content/offlinePlay.js';
import { HUD_VISIBILITY_SETTINGS } from './HudVisibilityModel.js';
import { AUDIO_DEFAULTS, resolveMusicEnabled } from '../audio.js';
import { HAPTICS_DEFAULT_ON } from '../../content/haptics.js';
import { deckRules } from '../../content/deckRules.js';

// ---- hooks the screen supplies -----------------------------------------------
//
// A few rows carry a line that needs the live page (the Art quality status reads
// the tier loader, Interface scale reads --ui-zoom) or a resolver that is the
// screen's own export. They cannot live in a model that never touches the DOM,
// so the screen hands them over once at load (bindSettingsRowHooks) and each row
// calls through. The row's shape is unchanged: `note` and `applied` are still
// functions of (settings, row).
const hooks = {};
export function bindSettingsRowHooks(supplied) { Object.assign(hooks, supplied); }

export const UI_DEFAULTS = balance.ui;
const SETTINGS_ROW_STRING_PREFIX = 'settings.row.';
const ARMAMENTS_CATEGORY = 'Combat';
const ARMAMENTS_TOPIC = 'armaments';
const CHOICE_ROW_TYPE = 'choice';
// The card's authored sizes, so the rows below state a DEFAULT they read
// rather than a number typed twice. content/config/ui/components/card.json is
// the one home; these rows lay a tuning override over it.
const CARD_LEVELS = cardLevels();
// The same authored range the model clamps to, so the control and the width it
// produces cannot disagree about what is in bounds.
const CARD_WIDTH_BOUNDS = cardWidthBounds();
// `retired: true` is a row that keeps its KEY so an exported configuration
// still imports and still applies, and stays off the screen because nothing a
// player can reach depends on it — today, the creation pools of the modes
// `characterCreation.visibleModeIds` does not offer. The screen showed three
// near-identical "starting stat pool" rows for one reachable pool; this is the
// line that stops that. parseAdvancedConfigFile reads advancedConfigRows()
// directly, so import is unaffected.
// Only the opening and presentation rows are still settings (cleanup row 3e):
// Core 2 reads none of the legacy mechanics rows advancedConfig.js still generates
// for the content-bundle path.
const authoredAdvancedRows = liveAdvancedConfigRows(contentBundle);
const ADVANCED_CONFIG_ROWS = authoredAdvancedRows.filter((row) => !row.retired)
  .map((row) => (row.uiTextId ? { ...row, label: t(row.uiTextId), note: UiFullText(row.uiTextId) } : row));

// ---- the Wireframes tab: DERIVED from the choice catalogue ------------------
//
// "I want to customize the wireframe choices for modals and menus and scenes"
// (owner, 2026-09-20), as one Advanced group whose topics are the three
// families and whose rows are dropdowns. Not one row typed per choice: the
// catalogue (models/WireframeChoiceModel.js) already has to name every option
// for the components that read them, and a second copy here is the drift this
// screen has learned to refuse everywhere else. A
// fourth family, or a third option on an existing one, is an edit to the model
// and NOTHING here.
//
// `dropdown: true` on every row although two of them have three options: the
// chip strip is the default under four, and the owner asked for drop downs.
// `wireframeTopic` is what files a row under Modals, Menus or Scenes
// (models/AdvancedSettingsGroups.js): the group's stable id, which is also what
// `settingsAdvancedSubgroup.Wireframes` stores. `wireframeTopicLabel` is the
// rewordable uiStrings label the topic tab wears, and only that (Codex, #1489).
// Each armaments choice row reads its default and choices from balanceUi `armaments`.
function armamentsChoiceRows()
{
  return Object.entries(UI_DEFAULTS.armaments).map(([key, setting]) =>
  {
    const stringId = `${SETTINGS_ROW_STRING_PREFIX}${key}`;
    return {
      cat: ARMAMENTS_CATEGORY,
      key,
      topic: ARMAMENTS_TOPIC,
      type: CHOICE_ROW_TYPE,
      def: setting.def,
      choices: setting.choices,
      label: t(stringId),
      note: UiFullText(stringId),
    };
  });
}

function wireframeChoiceRows() {
  return WIREFRAME_CHOICE_GROUPS.flatMap((group) => group.choices.map((choice) => ({
    cat: 'Advanced',
    advancedGroup: 'Developer',
    wireframeTopic: group.id,
    wireframeTopicLabel: group.label,
    // Behind one Wireframes button in Developer › Layout (owner, 2026-11-20); the modal heads
    // its sections with the family labels.
    groupModal: 'wireframes',
    key: choice.key,
    type: 'choice',
    dropdown: true,
    def: choice.def,
    choices: choice.options.map((entry) => entry.id),
    choiceLabels: Object.fromEntries(choice.options.map((entry) => [entry.id, entry.label])),
    label: choice.label,
    note: choice.note,
  })));
}

/**
 * resolveGraceRefill() → { counts, bad }: how many flasks of each kind a grace tops up, from the
 * authored `balance.graceRefill` table. The per-kind `graceRefill.<kind>` rows were retired
 * (owner, 2026-11-20, with the Rewards tab); a stored key is cleared at boot, so there is never a
 * bad stored value to report and `bad` is always empty.
 */
export function resolveGraceRefill() {
  const counts = {};
  for (const row of graceRefillTable(balance)) counts[row.kind] = row.count;
  return { counts, bad: [] };
}

/** effectsButtonText(settings) → the Effects button face: "Off", or "On · 5 of 6". */
function effectsButtonText(settings = {}) {
  const summary = EffectsSummary(settings);
  return summary.on ? t('settings.effects.statusOn', { count: summary.count, total: summary.total }) : t('settings.effects.statusOff');
}

/** surfaceChoiceLabels() → the Auto / On / Off faces of the blur and shadow choices. */
function surfaceChoiceLabels() {
  return Object.fromEntries(SURFACE_CHOICES.map((choice) => [choice, t(`settings.fxSurface.${choice}`)]));
}

// These bindings keep defaults derived from the owner of each setting.
// Ordered rows and any explicit overrides come from the selected table.
const bindings = {
    combatLogPlayerColor: {
        def: COMBAT_LOG_PALETTE_DEFAULTS.player,
    },
    combatLogEnemyColor: {
        def: COMBAT_LOG_PALETTE_DEFAULTS.enemy,
    },
    autoCombat: {
        def: AUTOMATION_DEFAULTS.autoCombat,
    },
    combatSpeed: {
        def: AUTOMATION_DEFAULTS.combatSpeed,
        min: AUTOMATION_DEFAULTS.speedMinimum,
        max: AUTOMATION_DEFAULTS.speedMaximum,
    },
    combatPreference: {
        def: AUTOMATION_DEFAULTS.combatPreference,
    },
    autoCombatSpeed: {
        def: AUTOMATION_DEFAULTS.autoCombatSpeed,
        min: AUTOMATION_DEFAULTS.autoSpeedMinimum,
        max: AUTOMATION_DEFAULTS.autoSpeedMaximum,
    },
    combatStepPause: {
        def: ACTION_PACING.stageGapMs,
        min: AUTOMATION_DEFAULTS.stageGapMinimumMs,
        max: AUTOMATION_DEFAULTS.stageGapMaximumMs,
    },
    animationStepDuration: {
        def: ACTION_PACING.animationStepDefaultMs,
        min: AUTOMATION_DEFAULTS.animationStepMinimumMs,
        max: AUTOMATION_DEFAULTS.animationStepMaximumMs,
    },
    enemyAttackMs: {
        def: ACTION_PACING.enemyAttackDefaultMs,
        min: AUTOMATION_DEFAULTS.enemyPacingMinimumMs,
        max: AUTOMATION_DEFAULTS.enemyPacingMaximumMs,
    },
    enemyFloaterIntervalMs: {
        def: ACTION_PACING.enemyFloaterIntervalDefaultMs,
        min: AUTOMATION_DEFAULTS.enemyPacingMinimumMs,
        max: AUTOMATION_DEFAULTS.enemyPacingMaximumMs,
    },
    effectsMenu: {
        btn: effectsButtonText,
    },
    effects: {
        def: UI_DEFAULTS.effects.default,
    },
    motionIdle: {
        resolve: resolveMotionIdle,
    },
    fxBlur: {
        choices: [...SURFACE_CHOICES],
        choiceLabels: surfaceChoiceLabels(),
    },
    fxShadows: {
        choices: [...SURFACE_CHOICES],
        choiceLabels: surfaceChoiceLabels(),
    },
    titleCityHold: {
        def: TITLE_ENTRANCE_TIMING.holdDefault,
        choices: Object.keys(TITLE_ENTRANCE_TIMING.holdDurations),
    },
    mapZoom: {
        def: MAP_ZOOM_DEFAULT,
        choices: ['Fit', ...ZOOM_STEPS.map((z) => String(Math.round(z * 100)))],
    },
    mapMode: {
        def: MAP_MODE_DEFAULT,
        choices: MAP_MODES,
    },
    shrinePathGlow: {
        def: SHRINE_GLOW_DEFAULT,
    },
    [ART_QUALITY_KEY]: {
        def: ART_AUTO,
        choices: ART_QUALITY_CHOICES,
        choiceLabels: { [ART_AUTO]: t('settings.viewPreset.auto') },
        legacyChoices: LEGACY_ART_QUALITY,
        choiceDisabled: tierChoiceDisabled,
        applied: (settings, row) => hooks.artQualityHtml(settings, row),
    },
    [CARD_ART_STYLE_KEY]: {
        def: CARD_ART_SIMPLE,
        choices: CARD_ART_STYLE_CHOICES,
    },
    viewPreset: {
        choiceLabels: Object.fromEntries(['auto', 'desktop', 'mobile', 'widescreen', 'tablet'].map(id => [id, t(`settings.viewPreset.${id}`)])),
    },
    uiScale: {
        choiceLabels: { Auto: t('settings.viewPreset.auto') },
        applied: (settings, row) => hooks.appliedHtml(settings, row),
    },
    cardMotif: {
        def: UI_DEFAULTS.cardMotif,
        choices: UI_DEFAULTS.cardMotifModes,
    },
    loreFace: {
        def: LORE_TYPE_DEFAULTS.loreFace,
        choices: LORE_FACES.map((face) => face.id),
        choiceLabels: Object.fromEntries(LORE_FACES.map((face) => [face.id, face.label])),
        legacyChoices: LEGACY_LORE_FACES,
    },
    loreSize: {
        def: LORE_TYPE_DEFAULTS.loreSize,
        choices: LORE_SIZES,
    },
    loreLeading: {
        def: LORE_TYPE_DEFAULTS.loreLeading,
        choices: LORE_LEADING,
    },
    loreTracking: {
        def: LORE_TYPE_DEFAULTS.loreTracking,
        choices: LORE_TRACKING,
    },
    loreSlant: {
        def: LORE_TYPE_DEFAULTS.loreSlant,
        choices: LORE_SLANTS,
    },
    loreIdentitySlant: {
        def: LORE_TYPE_DEFAULTS.loreIdentitySlant,
        choices: LORE_SLANTS,
    },
    mapFreePan: {
        def: MAP_FREE_PAN_DEFAULT,
    },
    downloadSaves: {
        btn: offlinePlay.title,
    },
    resetAllSettings: {
        btn: `${t('settings.resetAll.confirm')}…`,
    },
    musicEnabled: {
        def: AUDIO_DEFAULTS.musicEnabled,
        resolve: resolveMusicEnabled,
        note: (settings) => hooks.musicEnabledCondition(settings),
    },
    musicVolume: {
        def: AUDIO_DEFAULTS.musicVolume,
    },
    sfxVolume: {
        def: AUDIO_DEFAULTS.sfxVolume,
    },
    haptics: {
        def: HAPTICS_DEFAULT_ON,
    },
    touchFlickPlay: {
        def: UI_DEFAULTS.touchFlick.enabled,
    },
    touchFlickDistance: {
        def: UI_DEFAULTS.touchFlick.distance.def,
        min: UI_DEFAULTS.touchFlick.distance.min,
        max: UI_DEFAULTS.touchFlick.distance.max,
    },
    textSize: {
        choiceLabels: { Auto: t('settings.viewPreset.auto') },
    },
    tapFloor: {
        def: String(UI_DEFAULTS.tapSize.def),
        choices: UI_DEFAULTS.tapSize.sizes.map(String),
        applied: (settings, row) => hooks.tapCostHtml(settings, row),
    },
    holdConfirm: {
        def: UI_DEFAULTS.holdConfirm.def,
        choices: Object.keys(UI_DEFAULTS.holdConfirm.steps),
    },
    rewardCollect: {
        def: UI_DEFAULTS.rewardCollect.def,
        choices: UI_DEFAULTS.rewardCollect.modes,
    },
    cardWidth_glance: {
        def: CARD_LEVELS.glance.widthPx,
        min: CARD_WIDTH_BOUNDS.min,
        max: CARD_WIDTH_BOUNDS.max,
    },
    cardWidth_glance_mobile: {
        def: CARD_LEVELS.glance.variants.mobile,
        min: CARD_WIDTH_BOUNDS.min,
        max: CARD_WIDTH_BOUNDS.max,
    },
    cardWidth_focus: {
        def: CARD_LEVELS.focus.widthPx,
        min: CARD_WIDTH_BOUNDS.min,
        max: CARD_WIDTH_BOUNDS.max,
    },
    cardWidth_inspect: {
        def: CARD_LEVELS.inspect.widthPx,
        min: CARD_WIDTH_BOUNDS.min,
        max: CARD_WIDTH_BOUNDS.max,
    },
    playInDeckOrder: {
        def: deckRules.defaults.playInDeckOrder,
    },
};

const families = {
    range: rangeSettingsRows,
    tooltips: tooltipSettingsRows,
    armaments: armamentsChoiceRows,
    hud: () => HUD_VISIBILITY_SETTINGS,
    advanced: () => ADVANCED_CONFIG_ROWS,
    wireframes: wireframeChoiceRows,
};

function resolveRow(entry, base)
{
    const {
        shown,
        labelId,
        noteId,
        noteShortId,
        btnId,
        placeholderId,
        ...fields
    } = entry;
    const row = { ...base, ...fields };
    if (labelId)
    {
        row.label = t(labelId);
    }
    if (noteId)
    {
        row.note = UiFullText(noteId);
    }
    if (noteShortId)
    {
        row.note = t(noteShortId);
    }
    if (btnId)
    {
        row.btn = t(btnId);
    }
    if (placeholderId)
    {
        row.placeholder = t(placeholderId);
    }
    if (shown === false)
    {
        row.retired = true;
    }
    return row;
}

function familyRows(entry)
{
    if (!Object.hasOwn(families, entry.family))
    {
        throw new Error([settings.messages.family, entry.family].join(' '));
    }
    const order = new Map(entry.order.map((key, index) => [key, index]));
    const rank = row => order.get(row.key) ?? order.size;
    return families[entry.family]().map(row =>
    {
        const override = Object.hasOwn(entry.overrides, row.key)
            ? entry.overrides[row.key]
            : {};
        return resolveRow({
            ...entry.defaults,
            ...override,
            key: row.key,
            shown: entry.shown && override.shown !== false,
        }, row);
    }).sort((left, right) => rank(left) - rank(right));
}

function buildRows(definitions)
{
    const rows = definitions.flatMap(entry =>
    {
        if (entry.family)
        {
            return familyRows(entry);
        }
        const base = Object.hasOwn(bindings, entry.key)
            ? bindings[entry.key]
            : {};
        return [resolveRow(entry, base)];
    });
    const keys = new Set();
    for (const row of rows)
    {
        if (!row.key)
        {
            throw new Error(settings.messages.invalid);
        }
        if (keys.has(row.key))
        {
            throw new Error([settings.messages.duplicate, row.key].join(' '));
        }
        if (row.min > row.max || row.step <= 0)
        {
            throw new Error([settings.messages.badRange, row.key].join(' '));
        }
        keys.add(row.key);
    }
    return rows;
}

export const SETTINGS_ROWS = buildRows(settings.rows);
