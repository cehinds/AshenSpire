import { formationGroups } from './formationGroups.js';
import { suppliedFormationPositioning } from '../content/formationPositioningPresets.js';
import {
    prologueRows,
    prologuePresetOverrides,
    migratePrologueSettingKey,
    migratePrologueEntries,
} from './prologue.js';
import { presetGearProblems } from './attributes.js';
import { balanceNote, NEW_RUN_CLAUSE } from './balanceNotes.js';
// Advanced game configuration is a sparse overlay on authored content.
// The authored bundle remains the default; only keys present in profile
// settings are projected into a fresh bundle for a new run.

import { handRulesRows, handRulesSettingsProblems } from './handRules.js';
import {
    startingStatRows,
    applyStartingStatConfig,
    kitAttributeMinimums,
    kitMinimum,
    derivedStatFloorProblems,
    startingStatPoolProblems,
    applyEquipmentRequirementConfig,
    bundleWithConfiguredEquipment,
} from './startingStatConfig.js';
import {
    combatRatingRows,
    resolveCombatRatings,
    combatRatingProblems,
    applyItemRatingConfig,
} from './combatRatings.js';
import { materializeCardValueBonuses } from './attackCardDamage.js';
import { RATING_STAT_IDS, resolvedRuleRow } from './derivedStats.js';
import { STAT_ROW_NO_MAX, hasRetiredOpeningHand, withoutRetiredOpeningHand } from './statRows.js';
import {
    FORMATION_DEFAULTS,
    FORMATION_FIELDS,
    FORMATION_PRESETS,
    FORMATION_ROWS,
} from './formationLayout.js';
import { gateOpen, ownKey, ownOn, withoutUnowned } from './settingOverrides.js';
import {
    shopConfigRows,
    cloneShops,
    shopSettingsProblems,
    shopOverridesSetAside,
} from './shopKinds.js';
import { consumableConfigRows, cloneItems } from './consumables.js';
export const ADVANCED_CONFIG_PREFIX = 'gameConfig.';
export const ADVANCED_CONFIG_SCHEMA_VERSION = 1;

const PRESENTATION_DEFAULTS = Object.freeze({
    ...FORMATION_DEFAULTS,
    playerSpriteScale: 1,
    enemySpriteScale: 2,
    playerSpawnRow: 'F',
    enemySpawnRow: 'F',
    playerSpawnColumn: '1',
    enemySpawnColumn: '6',
    showFormationGrid: false,
    movementEnabled: false,
    movementNeedsSelection: true,
    movementCostsAction: true,
    tileActivation: 'hold',
    moveActivation: 'hold',
    selectionColor: '#59bd75',
    rowAScale: 1,
    rowBScale: 1,
    rowCScale: 1,
    rowDScale: 1,
    rowEScale: 1,
    rowFScale: 1,
    frontOffsetX: 0,
    frontOffsetY: 0,
    backOffsetX: 0,
    backOffsetY: 0,
    frontLayer: 0,
    backLayer: 200,
    rowALayer: 0,
    rowBLayer: 0,
    rowCLayer: 0,
    rowDLayer: 0,
    rowELayer: 0,
    rowFLayer: 0,
    gridShape: 'wide-rhombus',
    gridLayer: 'behind',
    playerGridColor: '#0000ff',
    enemyGridColor: '#ff0000',
    settingsWidthPercent: 100,
    settingsHeightPercent: 100,
});

const word = (value) =>
    String(value)
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase());

function numberDomain(value)
{
    const integer = Number.isInteger(value);
    const magnitude = Math.max(1, Math.abs(value));
    return {
        integer,
        step: integer ? 1 : (magnitude < 1 ? 0.01 : 0.1),
        min: value < 0 ? -Math.max(100, Math.ceil(magnitude * 10)) : 0,
        max: Math.max(integer ? 20 : 10, Math.ceil(magnitude * 10)),
    };
}

// A generated row's domain is read off its shipped value (numberDomain), which
// knows nothing of what validate.js will accept. These paths do: a percent
// that validation caps at 100, a cap that must be positive. The row says so,
// so a value the editor accepts is a value a run can start on.
const PERCENT = Object.freeze({ integer: true, step: 1, min: 0, max: 100 });
// A card-value bonus is SIGNED (SPEC §3.4: "The signed card-specific bonus is
// added after flooring"), and validation accepts any finite number. Read off
// the shipped value alone, a bonus that ships at 0 or above would floor at 0,
// and a card could never be made weaker than its cost says.
const SIGNED_CARD_BONUS = /^damage\.[A-Za-z]+Cards\.cardBonuses\./;
const SIGNED_BONUS = Object.freeze({ integer: true, step: 1, min: -999, max: 999 });
const BALANCE_DOMAINS = Object.freeze({
    ...Object.fromEntries(
        [
            'baseExact',
            'wisdomExact',
            'intelligenceExact',
            'levelExact',
            'perceptionExact',
            'minimumExact',
            'maximumExact',
            'baseClue',
            'wisdomClue',
            'intelligenceClue',
            'levelClue',
            'perceptionClue',
            'minimumClue',
            'maximumClue',
        ]
            .map(
                key => [
                    `enemyKnowledge.reads.${key}`,
                    Object.freeze({ integer: false, step: 0.0005, min: 0, max: 1 }),
                ],
            ),
    ),
    'enemyKnowledge.perception.base': Object.freeze({ integer: true, step: 1, min: 1, max: 100 }),
    'enemyKnowledge.perception.growth': Object.freeze({
        integer: false,
        step: 0.001,
        min: 1,
        max: 10,
    }),
    'enemyKnowledge.perception.roundTo': Object.freeze({
        integer: true,
        step: 1,
        min: 1,
        max: 100,
    }),
    'enemyKnowledge.perception.maxLevel': Object.freeze({
        integer: true,
        step: 1,
        min: 1,
        max: 50,
    }),
    'enemyKnowledge.perception.correctPredictionXp': Object.freeze({
        integer: true,
        step: 1,
        min: 1,
        max: 100,
    }),
    'enemyKnowledge.bestiary.encountersToMaster': Object.freeze({
        integer: true,
        step: 1,
        min: 20,
        max: 50,
    }),
    ...Object.fromEntries(
        [
            'baseHiddenChance',
            'wisdomReduction',
            'intelligenceReduction',
            'minimumHiddenChance',
            'maximumHiddenChance',
        ]
            .map(
                key => [
                    `combatIntent.${key}`,
                    Object.freeze({ integer: false, step: 0.01, min: 0, max: 1 }),
                ],
            ),
    ),
    'rewards.sourceBonuses.combatFeatChancePct': PERCENT,
    'rewards.sourceBonuses.classFeatChancePct': PERCENT,
    'rewards.sourceBonuses.classCardChancePct': PERCENT,
    'level.xp.multScaler': Object.freeze({ integer: false, step: 0.1, min: 0, max: 10 }),
    'skill.xp.multScaler': Object.freeze({ integer: false, step: 0.1, min: 0, max: 10 }),
    'skill.class.xp.multScaler': Object.freeze({ integer: false, step: 0.1, min: 0, max: 10 }),
    // Three decimals: the owner's curves (SPEC §13.4o) are 1.303, 1.995 and 1.224,
    // and a coarser step would show and store a different curve from the one in force.
    'level.xp.growth': Object.freeze({ integer: false, step: 0.001, min: 1, max: 5 }),
    'skill.xp.growth': Object.freeze({ integer: false, step: 0.001, min: 1, max: 5 }),
    'skill.class.xp.growth': Object.freeze({ integer: false, step: 0.001, min: 1, max: 5 }),
    // The level caps (SPEC §13.4o) must be positive levels, as validate.js requires.
    'levelUp.maxLevels': Object.freeze({ integer: true, step: 1, min: 1, max: 200 }),
    'skill.xp.maxLevel': Object.freeze({ integer: true, step: 1, min: 1, max: 100 }),
    'skill.class.xp.maxLevel': Object.freeze({ integer: true, step: 1, min: 1, max: 200 }),
    // Card ranks and the every-Nth-level flat (SPEC §13.4o): validate.js wants a
    // positive whole number, and a save refuses a rank past 99.
    'skill.rankMax': Object.freeze({ integer: true, step: 1, min: 1, max: 99 }),
    'skill.rankUpBonusScale': Object.freeze({ step: 0.25, min: 1, max: 10 }),
    'skill.flatEvery': Object.freeze({ integer: true, step: 1, min: 1, max: 50 }),
    'skill.attributeEvery': Object.freeze({ integer: true, step: 1, min: 1, max: 50 }),
    'skill.featEvery': Object.freeze({ integer: true, step: 1, min: 1, max: 50 }),
    'rest.hpSmallPct': PERCENT,
    'rest.hpPartialPct': PERCENT,
    'rest.mana.floorPct': PERCENT,
    'rewards.cardRewards.chancePct.normal': PERCENT,
    'rewards.cardRewards.chancePct.elite': PERCENT,
    'rewards.cardRewards.chancePct.boss': PERCENT,
    // SPEC §15.3's drop chances are percents: a normal fight's armament chance
    // ships at 0, which a range read off the value would cap at 20.
    'equipment.drops.chance.normal': PERCENT,
    'smithing.rewardChancePct.normal': PERCENT,
    'smithing.rewardChancePct.elite': PERCENT,
    'smithing.rewardChancePct.boss': PERCENT,
    'smithing.rewardChancePct.treasure': PERCENT,
    // SPEC §15.4's legendary-sigil drop chances ship at 0 (a range read off the
    // value would cap them at 20). attuneMax ships at 1; its row starts at 0,
    // which means nothing can be attuned.
    'sigils.dropChancePct.normal': PERCENT,
    'sigils.dropChancePct.elite': PERCENT,
    'sigils.dropChancePct.boss': PERCENT,
    'sigils.dropChancePct.treasure': PERCENT,
    'sigils.attuneMax': Object.freeze({ integer: true, step: 1, min: 0, max: 20 }),
    // Refined payouts ship at 0, which a range read off the value caps at 20.
    'smithing.refinedRewardByPool.normal': Object.freeze({
        integer: true,
        step: 1,
        min: 0,
        max: 100,
    }),
    'smithing.refinedRewardByPool.elite': Object.freeze({
        integer: true,
        step: 1,
        min: 0,
        max: 100,
    }),
    'smithing.refinedRewardByPool.boss': Object.freeze({
        integer: true,
        step: 1,
        min: 0,
        max: 100,
    }),
    'smithing.refinedRewardByPool.treasure': Object.freeze({
        integer: true,
        step: 1,
        min: 0,
        max: 100,
    }),
    // XP costs retain a wide editor range so legacy exports and larger tunings
    // remain importable. A refused value aborts the whole import.
    'level.xp.base': Object.freeze({ min: 1, max: 1000 }),
    'skill.xp.base': Object.freeze({ min: 1, max: 1000 }),
    'skill.class.xp.base': Object.freeze({ min: 1, max: 1000 }),
    'xp.combatWin': Object.freeze({ max: 1000 }),
    'xp.killLevelMultiplier': Object.freeze({ integer: false, step: 0.05, min: 0, max: 2 }),
    'xp.combatPowerMultiplier': Object.freeze({ integer: false, step: 0.05, min: 0, max: 2 }),
    'xp.tierMultiplier.normal': Object.freeze({ integer: false, step: 0.05, min: 0, max: 5 }),
    'xp.tierMultiplier.elite': Object.freeze({ integer: false, step: 0.05, min: 0, max: 5 }),
    'xp.tierMultiplier.boss': Object.freeze({ integer: false, step: 0.05, min: 0, max: 5 }),
    'xp.kill.normal': Object.freeze({ max: 1000 }),
    'xp.kill.elite': Object.freeze({ max: 1000 }),
    'xp.kill.boss': Object.freeze({ max: 2000 }),
    // The levelling cap (SPEC §15.2) ships at 0, no cap; a range read off 0
    // would reach 20 only by numberDomain's floor, so it is stated.
    'level.maxLevelsPerFight': Object.freeze({ integer: true, step: 1, min: 0, max: 20 }),
});

// A balance path this build renamed keeps its stored override: the old key is
// read as the new one wherever settings are read (the configured bundle, the
// snapshot, an imported file), and the new key wins when both are present.
// `shrine.healPct` became `rest.hpPartialPct` (plan phase 7, SPEC §13.4j).
const LEGACY_BALANCE_KEYS = Object.freeze({
    [`${ADVANCED_CONFIG_PREFIX}balance.shrine.healPct`]:
        `${ADVANCED_CONFIG_PREFIX}balance.rest.hpPartialPct`,
});

export function currentAdvancedKey(key)
{
    return LEGACY_BALANCE_KEYS[key] ?? migratePrologueSettingKey(key);
}

// THE ×20 CINDERS ARE RETIRED (owner, 2026-09-24: "I hate the 20x cinder,
// that needs to die"). His exported configuration carried
// `progression.rewardMultiplier: 20`; it is not a default and it is not carried
// across. The row is `progression.cinderMultiplier`, default 1 (the authored
// table). A stored or imported old key — and its `settings.`-prefixed export
// mirror — is DROPPED with a warning, never converted, so no profile or file
// can bring the ×20 back by accident.
const CINDER_KEY = `${ADVANCED_CONFIG_PREFIX}progression.cinderMultiplier`;
const LEGACY_CINDER_KEY = `${ADVANCED_CONFIG_PREFIX}progression.rewardMultiplier`;
const LEGACY_CINDER_KEYS = Object.freeze([LEGACY_CINDER_KEY, `settings.${LEGACY_CINDER_KEY}`]);

function withoutRetiredCinderKey(entries)
{
    return entries.filter(([key]) => !LEGACY_CINDER_KEYS.includes(key));
}

// RENDERING QUALITY LEFT SETTINGS (Settings tidy, 2026-11-20). Its row folded into
// Effects (2026-10-30) and is gone now, so a file exported before then would be
// refused as an unknown key. Both spellings are read the way the boot migration
// reads a stored one (ui/performance.js, migrateEffectsSetting): an explicit
// 'full' becomes `settings.effects: true` unless the file also names Effects;
// anything else is dropped. Silent: the player's choice lands, nothing is lost.
const RETIRED_RENDERING_QUALITY_KEYS = Object.freeze([
    'performanceMode',
    'settings.performanceMode',
]);
const EFFECTS_SETTING_KEYS = Object.freeze(['effects', 'settings.effects']);

/** withRenderingQualityAsEffects(entries) → the entries without `performanceMode`, with a saved 'full' read as Effects on. */
function withRenderingQualityAsEffects(entries)
{
    const quality = entries.find(([key]) => RETIRED_RENDERING_QUALITY_KEYS.includes(key));
    if (!quality)
    {
        return entries;
    }
    const kept = entries.filter(([key]) => !RETIRED_RENDERING_QUALITY_KEYS.includes(key));
    const effectsNamed = kept.some(([key]) => EFFECTS_SETTING_KEYS.includes(key));
    return quality[1] === 'full' && !effectsNamed ? [...kept, ['settings.effects', true]] : kept;
}

const LEGACY_CINDER_WARNING =
    'The old Cinder gain multiplier is retired and was left out: Cinders pay the authored table. Use Rewards → Cinder gain multiplier to scale them.';

// SETTINGS ROWS REMOVED WITH THE LEGACY REWARD AND SHOP MENUS. A settings export
// or sync profile writes `settings.<key>` for every row that was set, so a file
// exported before the rows left would be refused whole as an unknown key. Both
// spellings (plain and `settings.`-prefixed) are DROPPED with one warning.
const RETIRED_LEGACY_ROW_KEYS = new Set([
    'masterArtChoice',
    'levelUpAllocateStats',
    'levelUpRefillPauseMs',
    'levelUpRefillSeconds',
    'rewardBattleArmaments',
    'rewardBattleCards',
    'rewardBattleCinders',
    'rewardBattleClassDrafts',
    'rewardBattleFlasks',
    'rewardBattleRelics',
    'rewardBattleSkillDrafts',
    'rewardTreasureArmaments',
    'rewardTreasureRelics',
    'rewardLevelFeats',
    'rewardLevelClassTree',
]);
// A class book's feat chance (`gameConfig.consumables.<book>.featChance`) went
// with the feats: the key is per book, so it is matched by shape.
const RETIRED_BOOK_FEAT_CHANCE =
    /^(?:settings\.)?gameConfig\.consumables\.[A-Za-z0-9_]+\.featChance$/;
const RETIRED_LEGACY_ROWS_WARNING =
    'Settings for the removed legacy reward and shop menus were left out. Everything else was kept.';

/** withoutRetiredLegacyRows(entries, warnings) → the entries without the removed reward and shop rows, one warning. */
function withoutRetiredLegacyRows(entries, warnings = null)
{
    const kept = entries.filter(([key]) =>
        !RETIRED_LEGACY_ROW_KEYS.has(bareSetting(key)) && !RETIRED_BOOK_FEAT_CHANCE.test(key)
    );
    if (kept.length !== entries.length && Array.isArray(warnings))
    {
        warnings.push(RETIRED_LEGACY_ROWS_WARNING);
    }
    return kept;
}

// The skill-level card upgrade (`balance.skill.upgradeAt`) is retired for card
// ranks (SPEC §13.4o): its leaf is gone, so a stored value is dropped from the
// profile and skipped on import with a warning, never refused as unknown.
const RETIRED_UPGRADE_AT_KEY = `${ADVANCED_CONFIG_PREFIX}balance.skill.upgradeAt`;
const RETIRED_UPGRADE_AT_KEYS = Object.freeze([
    RETIRED_UPGRADE_AT_KEY,
    `settings.${RETIRED_UPGRADE_AT_KEY}`,
]);
const RETIRED_UPGRADE_AT_WARNING =
    'The skill-level card upgrade setting is retired and was left out: levels raise card ranks instead.';

// STAT SETTINGS FROM BEFORE RULESET 7 ARE DROPPED, NEVER CONVERTED (owner,
// 2026-11-04: Core 2 is the only game; profiles from before it are refused or
// dropped, not converted). Two families of stored key have no row left to land
// on, in either spelling (plain or `settings.`-prefixed):
//
//   stat    the rating formula (`combatRatings.multiplier` and
//           `combatRatings.ratings.<id>.<field>`), the hand rules' single-stat
//           dials (`handRules.<group>.*`, `handRules.startingByClass.*`),
//           `balance.handMax` and the `statRowsVersion` marker that guarded
//           their conversion;
//   item    the per-item rating plus `combatRatings.bonuses.armament:<id>.<r>`
//           and `.armor:`.
//
// Each family is said once, aloud, when it was present.
const RETIRED_STAT_KEY =
    /^gameConfig\.(?:combatRatings\.(?:multiplier|ratings\.(?:ar|dr|pr|poise|ward)\.(?:base|strength|dexterity|constitution|wisdom|intelligence))|handRules\.(?:(?:starting|turn|capacity)\.(?:base|statEnabled|stat|baseline|pointsPerCard|minimum|maximum)|startingByClass\.[a-z]+\.(?:base|stat))|balance\.handMax)$/;
const RETIRED_ITEM_BONUS_KEY = /^gameConfig\.combatRatings\.bonuses\.(?:armament|armor):/;
const RETIRED_STAT_MARKER = 'statRowsVersion';
const RETIRED_STAT_WARNING =
    "The combat-rating formula and multiplier, the hand rules' dials and the fallback hand capacity are retired and were left out: every stat is one row now (Stats → each rating; hand size, draw and opening hand under Stats → Draw & hand → Hand size). Everything else was kept.";
const RETIRED_ITEM_BONUS_WARNING =
    "The per-item rating bonuses are retired and were left out: an item's rating is set on the item (Equipment → item ratings). Everything else was kept.";
const bareSetting = (key) => (key.startsWith('settings.') ? key.slice('settings.'.length) : key);
const retiredStatKey = (key) => RETIRED_STAT_KEY.test(bareSetting(key));
const retiredItemBonusKey = (key) => RETIRED_ITEM_BONUS_KEY.test(bareSetting(key));
const retiredStatMarker = (key) => bareSetting(key) === RETIRED_STAT_MARKER;

/** withoutRetiredStatSettings(entries, warnings) → the entries without either retired stat family, one warning each. */
function withoutRetiredStatSettings(entries, warnings = null)
{
    const kept = entries.filter(([key]) =>
        !retiredStatKey(key) && !retiredItemBonusKey(key) && !retiredStatMarker(key)
    );
    if (kept.length !== entries.length && Array.isArray(warnings))
    {
        if (entries.some(([key]) => retiredStatKey(key)))
        {
            warnings.push(RETIRED_STAT_WARNING);
        }
        if (entries.some(([key]) => retiredItemBonusKey(key)))
        {
            warnings.push(RETIRED_ITEM_BONUS_WARNING);
        }
    }
    return kept;
}

const hasRetiredStatSettings = (settings = {}) =>
    Object.keys(settings || {}).some((key) =>
        retiredStatKey(key) || retiredItemBonusKey(key) || retiredStatMarker(key)
    );

/**
 * bringRunSnapshotForward(run, save, warnings) → `warnings`, with the retired
 * Cinder warning pushed once when the run's `advancedConfigSnapshot` held the
 * old key (either spelling) — and the opening-hand warning when it held a
 * non-stock shared `handRules.starting.base` / `.stat` (model/statRows.js
 * `withoutRetiredOpeningHand`) — and the run handed to `save(run)` once.
 *
 * A RUN SNAPSHOT IS DROPPED ALOUD TOO (Codex, on #1294). `configuredContentBundle`
 * already leaves the key out of a snapshot, so the payouts were right — but a
 * resumed run lost it in silence, where SPEC §5.1 promises a warning for "a
 * profile, run snapshot or imported file". Saved, because the snapshot is read
 * back from storage on every load: an un-saved run would warn every resume.
 * A snapshot without the key is left untouched and not re-saved.
 */
export function bringRunSnapshotForward(run, save, warnings = [])
{
    const overrides = run?.advancedConfigSnapshot?.overrides;
    if (!overrides || typeof overrides !== 'object')
    {
        return warnings;
    }
    const entries = Object.entries(overrides);
    const withoutCinder = withoutRetiredCinderKey(entries);
    if (withoutCinder.length !== entries.length)
    {
        warnings.push(LEGACY_CINDER_WARNING);
    }
    // The shared opening base and attribute go too (nothing reads them); the
    // snapshot's opening-hand LIMITS stay — a run keeps the hand it began with.
    const kept = withoutRetiredOpeningHand(withoutCinder, warnings, { limits: false });
    if (kept.length === entries.length)
    {
        return warnings;
    }
    // The snapshot is frozen when a run begins in this session; one read back
    // from storage is a plain object. Either way the run gets a clean copy.
    run.advancedConfigSnapshot = {
        ...run.advancedConfigSnapshot,
        overrides: Object.fromEntries(kept),
    };
    save(run);
    return warnings;
}

/**
 * normalizeAdvancedSettings(settings, bundle) → the same object, holding only
 * keys this build knows: every retired key is deleted, with one warning per
 * family, and none is converted.
 *
 * In place, because the profile object is shared (`main.js` holds
 * `activeMeta.settings` by reference and saves it); the return value is the
 * same object, for callers that would rather read than mutate.
 */
export function normalizeAdvancedSettings(settings, bundle, warnings = null)
{
    if (!settings || typeof settings !== 'object' || !bundle)
    {
        return settings;
    }
    if (Object.hasOwn(settings, LEGACY_CINDER_KEY))
    {
        delete settings[LEGACY_CINDER_KEY];
        if (Array.isArray(warnings))
        {
            warnings.push(LEGACY_CINDER_WARNING);
        }
    }
    if (Object.hasOwn(settings, RETIRED_UPGRADE_AT_KEY))
    {
        delete settings[RETIRED_UPGRADE_AT_KEY];
        if (Array.isArray(warnings))
        {
            warnings.push(RETIRED_UPGRADE_AT_WARNING);
        }
    }
    // #1294's retired 3–15 opening-hand limits and the retired shared opening
    // base and attribute (#1318).
    if (hasRetiredOpeningHand(settings))
    {
        const kept = new Set(
            withoutRetiredOpeningHand(Object.entries(settings), warnings).map(([key]) => key),
        );
        for (const key of Object.keys(settings))
        {
            if (!kept.has(key))
            {
                delete settings[key];
            }
        }
    }
    // Ruleset 7's retired stat keys and per-item rating plusses.
    if (hasRetiredStatSettings(settings))
    {
        const kept = new Set(
            withoutRetiredStatSettings(Object.entries(settings), warnings).map(([key]) => key),
        );
        for (const key of Object.keys(settings))
        {
            if (!kept.has(key))
            {
                delete settings[key];
            }
        }
    }
    return settings;
}

/**
 * bringProfileForward(meta, bundle, save, warnings) → `meta.settings`,
 * rewritten to this build's keys and — when there was anything to rewrite —
 * handed to `save(meta)`.
 *
 * ONE DOOR FOR A PROFILE ARRIVING FROM STORAGE (Codex, on #1273). Boot brought
 * the profile forward and a restore did not, so a restored profile could keep
 * a key this build has retired. Boot and restore both come through here now.
 * The retired `progression.rewardMultiplier` (the ×20 Cinders, #1294) is
 * DROPPED with a warning — never converted — and the profile saved, so the
 * Advanced Settings row and `configuredContentBundle` both read the authored
 * table (or the profile's own `cinderMultiplier`, kept as it was). The
 * retired opening-hand keys go through `withoutRetiredOpeningHand` the same
 * way (model/statRows.js). Saved, not
 * only rewritten, because `loadMeta` re-reads the stored bytes on every call:
 * a profile left un-saved would hand the next reader the retired key again.
 */
export function bringProfileForward(meta, bundle, save, warnings = null)
{
    const settings = meta.settings || (meta.settings = {});
    const before = Object.keys(settings).length;
    normalizeAdvancedSettings(settings, bundle, warnings);
    if (Object.keys(settings).length !== before)
    {
        save(meta);
    }
    return settings;
}

// A DIAL THIS BUILD RETIRED, so an older export still imports. `parseAdvanced-
// ConfigFile` refuses an unknown key OUTRIGHT — "Nothing was imported" — which
// is right for a typo and wrong for a key this build itself removed: the
// owner's own exported file would refuse to come back. These are dropped with
// a named warning instead, and the file lands.
//
//   ratings.<id>.pointsPerIncrease / .gain / .multiplier
//                                           superseded by the one global multiplier
//                                           and the global `multiplier`
//                                           (model/combatRatings.js).
//   startingStats.autoScale                 the creation scale no longer
//                                           reaches any formula, so the dial
//                                           that switched it off has nothing
//                                           left to switch.
//   derivedStatRules.rules.<id>.pointsPerTier / .gainPerTier — <id> is one
//                                           of the six stat ids, never a
//                                           wildcard, so a typo such as `hhp`
//                                           is still refused as unknown,
//   derivedStatRules.defaults.pointsPerTier,
//   balance.levelUp.tierSizeMin / .tierSizeMax
//                                           ruleset 6 (owner, 2026-09-21): HP,
//                                           Mana and every pool read as the
//                                           ratings do — a decimal weight per
//                                           attribute — so a tier and its gain
//                                           have no row left to land on, and
//                                           the "Stat points per tier" dial
//                                           and its bounds retired with them.
const RETIRED_KEYS =
    /^(settings\.)?gameConfig\.(startingStats\.autoScale|combatRatings\.ratings\.(ar|dr|pr|poise|ward)\.(pointsPerIncrease|gain|multiplier)|derivedStatRules\.(rules\.(energy|draw|hp|stamina|mana|poise)\.(pointsPerTier|gainPerTier)|defaults\.pointsPerTier)|balance\.levelUp\.tierSize(Min|Max))$/;

// Co-op (Forsaken Together) was removed; a configuration file written while it
// existed may still carry its three balance numbers. They are skipped on import.
const REMOVED_COOP_KEYS =
    /^(settings\.)?gameConfig\.balance\.coop\.(headcountHpFactor|mendHealPct|reviveHp)$/;
const REMOVED_COOP_WARNING =
    'Co-op settings were removed with the multiplayer mode. Those entries were skipped; everything else in the file was imported.';

function withoutRetired(entries, warnings)
{
    const upgradeAt = entries.filter(([key]) => !RETIRED_UPGRADE_AT_KEYS.includes(key));
    if (upgradeAt.length !== entries.length)
    {
        warnings.push(RETIRED_UPGRADE_AT_WARNING);
    }
    entries = upgradeAt;
    const noCoop = entries.filter(([key]) => !REMOVED_COOP_KEYS.test(key));
    if (noCoop.length !== entries.length)
    {
        warnings.push(REMOVED_COOP_WARNING);
    }
    entries = noCoop;
    const kept = entries.filter(([key]) => !RETIRED_KEYS.test(key));
    if (kept.length !== entries.length)
    {
        warnings.push(
            'Per-rating tiers and multipliers, and the per-stat tier and gain on HP, Mana, Stamina, Actions, draw and Poise, were replaced by direct attribute weights. Retired entries were skipped; everything else in the file was imported.',
        );
    }
    return kept;
}

// A ROW THIS BUILD RETIRED BUT KEPT, so its key is still known (review of
// #1294). `retired` rows keep their key in advancedConfigRows and leave the
// screen — and the screen's ROWS, which is what the import door is handed as
// `additionalRows`, so the `settings.`-prefixed mirror an export writes beside
// each gameConfig key stopped resolving and the owner's own file refused
// ("Unknown setting: settings.gameConfig.handRules.starting.base").
//   · `retired` + `inert`: nothing reads the value any more, so both spellings
//     are SKIPPED with one named warning — the file lands, the dead key does
//     not come back into the profile.
//   · `retired` alone (a creation mode the screen no longer offers): the value
//     still applies, so the mirror reads as the row it mirrors, and is dropped
//     as a duplicate when the plain key rides beside it.
function withoutRetiredRows(entries, rows, warnings)
{
    const present = new Set(entries.map(([key]) => key));
    const skipped = [];
    const kept = [];
    for (const [key, raw] of entries)
    {
        let target = key;
        if (
            !rows.has(key) && key.startsWith('settings.')
            && rows.get(key.slice('settings.'.length))?.retired
        )
        {
            target = key.slice('settings.'.length);
            if (present.has(target) && !rows.get(target).inert)
            {
                continue;
            }
        }
        const row = rows.get(target);
        if (row?.retired && row.inert)
        {
            const label = row.label || target;
            if (!skipped.includes(label))
            {
                skipped.push(label);
            }
            continue;
        }
        kept.push([target, raw]);
    }
    if (skipped.length)
    {
        warnings.push(
            `${skipped.join(', ')}: ${
                skipped.length === 1 ? 'this setting is' : 'these settings are'
            } no longer used and ${
                skipped.length === 1 ? 'was' : 'were'
            } skipped. Everything else in the file was imported.`,
        );
    }
    return kept;
}

function withoutSupersededLegacy(entries)
{
    const present = new Set(entries.map(([key]) => key));
    // The opening's per-scene keys used to be POSITIONAL, and the scenes moved.
    // They are translated by scene id before anything looks a row up, so an
    // exported file written before the reorder still imports, and lands on the
    // scene it was written for. See migratePrologueEntries.
    return migratePrologueEntries(
        withoutRetiredCinderKey(entries)
            .filter(([key]) =>
                !(key in LEGACY_BALANCE_KEYS) || !present.has(LEGACY_BALANCE_KEYS[key])
            )
            .map(([key, value]) => [LEGACY_BALANCE_KEYS[key] ?? key, value]),
    );
}

// ONE TAB PER SUBJECT (owner, 2026-09-23: "settings duplicated in multiple
// sections making it hard to tell which does what"). The catch-all "Rules" tab
// held skills, talents, relics, XP, rest and co-op side by side, each of which
// has a real home elsewhere; it is gone, and anything not named here falls to
// Combat, the tab for rules of play.
//   - everything that decides a trait is one topic of the Stats tab (owner,
//     2026-09-21): the legacy poise meter sits under Stats → Poise beside the
//     rating that replaces it while ratings are on, the fallback hand size
//     under Stats → Draw & hand beside the capacity in force, and the Mana
//     card rules under Stats → Mana;
//   - character XP, skills and talents are Progression;
//   - equipment and relic values are one Equipment tab;
//   - how a run is built — rest, the atlas, seats, run modifiers, gauntlet,
//     co-op, endless — is World.
function balanceGroup(path)
{
    if (/^(poise|stagger|mana)\./.test(path))
    {
        return 'Stats';
    }
    if (/^(level|xp\.|skill\.|classTree\.|progressionFeats\.)/.test(path))
    {
        return 'Progression';
    }
    if (/^(equipment|powers)\./.test(path))
    {
        return 'Equipment';
    }
    if (/^(rewards|shop|smith|graceRefill|flask|startingCinders)/.test(path))
    {
        return 'Rewards';
    }
    if (/^(map|floors|act|seat|event|treasure|journey|node|atlas|rest|gauntlet|endless)/.test(path))
    {
        return 'World';
    }
    return 'Combat';
}

// ---- THE ROWS THAT SHOWED A SECOND, DEAD ANSWER (owner, 2026-09-21) -------
//
// The other half of "the menus aren't matching", and the worse half: two rows
// in two groups claiming the same thing, with different numbers, one of which
// does nothing at all.
//
// Progression → Starting values offered `energy` and `draw`; Progression →
// Stat conversions offered "Actions — base amount" and "Draw — base amount"
// (now Stats → Actions and Stats → Draw & hand).
// The second pair is what a run is actually born with — `state.js` reads
// `energy.value` and `draw.value` off the derived-stat rules and nothing in
// src, tools or tests reads `balance.energy` or `balance.draw` at all. Setting
// them to 99 moves neither `run.energyMax` nor `run.drawPerTurn`. They are
// inert, and the reason nobody caught it is that the authored values AGREE
// with the live ones (3 and 5) until you touch them: the phantom row reads
// true right up to the moment you use it.
//
// RETIRED, NOT DELETED. The key stays known so a configuration file already
// carrying it still imports whole — deleting a row makes `parseAdvancedConfig-
// File` abort the file on an unknown key, which is the defect #1238 fixed for
// the preset cells. `retired` is the same flag a hidden creation mode's pool
// row carries, and settings.js filters on it.
const OFF_SCREEN_BALANCE_PATH = /^gauntlet\./;
const RETIRED_BALANCE_PATHS = new Set([
    'energy',
    'draw',
    // THE SAME TEST, APPLIED TO THE REST OF THE MENU (owner, 2026-09-23: "multiple
    // settings changing the same setting"). Each of these moved nothing:
    //   - the level-up and tier-size bounds are read once, from the AUTHORED
    //     content, as the min/max of Progression's "Level-up value" and "Stat
    //     points per tier" rows (settings.js `LEVEL_DEFAULTS`); an override here
    //     never reached those rows, so the menu showed three dials for one number
    //     and two of them were decoration;
    //   - enemy level scaling is inert #238 content — `levelScalingReceipt` has
    //     no caller in src (balance.js says so above the table);
    //   - the per-turn swap allowance is consulted only when `swapCostKind` is
    //     'allowance', which is authored text and has no row.
    'levelUp.pointsPerLevelMin',
    'levelUp.pointsPerLevelMax',
    // (`levelUp.tierSizeMin/Max` left with the tier dial itself — ruleset 6,
    // #1253 — and are skipped on import as RETIRED_KEYS, not kept as rows.)
    ...['hp', 'damage', 'block', 'poise'].flatMap((stat) =>
        ['perLevel', 'min', 'max']
            .map((leaf) => `levels.enemyScaling.${stat}.${leaf}`)
    ),
    'equipment.swapAllowancePerTurn',
]);

// THE NOTES LIVE BESIDE THEIR NUMBERS, in content/balance.js (owner,
// 2026-09-23: "move the descriptions into balance.js"). A `BALANCE_NOTES`
// table sat here and gave every generated row it did not name "Applies to a
// new run." — the same five words under most of 325 rows. Every sentence it
// held now sits beside its own number, with the facts it established kept:
// the legacy poise and stagger rows are live only while combat ratings are
// off; each class's flasks
// must add up to `flaskCapacity`; and the swap-cost numbers belong to the
// rule the "Weapon swap cost" picker chooses, not to the `gear` flags.

// ---- ONE LABEL HOME, AND THE ROW IS IT (owner, 2026-09-21) ----------------
//
// "why aren't the menus matching? … make them consistent with what I see with
// each other."
//
// Advanced spoke two languages. A hand-authored row carried a sentence a
// person wrote — "HP — base amount", "Reaver — Strength", "Straight Sword —
// Strength required": the subject in Title Case because it names a thing, the
// leaf in sentence case because it is a phrase. A row generated from `balance`
// carried
// `word(<last path segment>)` and a note beginning "Authored balance value:".
// That note is engine-speak, and the label was WORSE than short: `leafRows`
// only ever saw the LAST segment, so `levels.enemyScaling.hp.perLevel`,
// `…damage.perLevel` and `…block.perLevel` were three rows all called "Per
// Level", stacked in one group, indistinguishable.
//
// The screen's answer was to rebuild the label from the KEY at render time
// (`settings.js`, now deleted): it recovered the missing context but split
// camelCase without capitalising anything, so the same menu showed "HP — base
// amount" two rows above "hand Max" and "levels · player Starting Level". One
// fact — what this row is called — had two homes and they disagreed by
// construction.
//
// So the label is built ONCE, here, with the context the leaf needs and the
// casing the rest of the menu uses: Title Case subjects, a sentence-case leaf,
// measured against the hand-authored corpus rather than guessed at (1234 of
// its leaves read as a sentence, 262 as a heading).
//
// Nothing is lost by taking the engine's spelling off the row. Search reads
// the rendered row text AND the input's `data-key` (settings.js, in
// `filterAdvancedRows`), and `data-key` is the full `gameConfig.balance.<path>`
// — so every segment this label drops is still typeable. `searchPath` is NOT
// what search reads; it never reaches the DOM, and its only consumer is the
// `ui.`/legacy filter below.

// Words the menu already writes as acronyms ("HP — base amount", "Reaver —
// base HP"). Without this, `hp` title-cases to "Hp" beside a hand-authored
// "HP", which is the very mismatch this block exists to end.
const LABEL_ACRONYMS = new Map(Object.entries({
    hp: 'HP',
    xp: 'XP',
    mp: 'MP',
    ui: 'UI',
    id: 'ID',
    pct: '%',
}));

/**
 * One path segment as the menu writes it.
 *
 * A SUBJECT is a heading — `enemyScaling` → `Enemy Scaling` — because it names
 * a thing, and every hand-authored subject in this menu ("Straight Sword",
 * "Wayfarer Plate", "Reaver") is written that way.
 *
 * A LEAF is a phrase, so it is sentence case — `perLevel` → `Per level`,
 * `hpSmallPct` → `HP small %`. That is not a preference: the hand-authored
 * corpus this menu has to match is 1234 sentence-case leaves ("Resistance
 * cap", "Break threshold multiplier", "Strength required") against 262 Title
 * Case ones. Title-casing generated leaves left three tabs — Level-up, General
 * and Experience & rewards — showing both styles at once, which is the mismatch
 * this block exists to end, not a new home for it.
 *
 * Acronyms survive either way; `LABEL_ACRONYMS` is consulted before the case
 * rule, so `hp` is `HP` whether it opens the leaf or sits inside it.
 */
function labelSegment(part, sentence = false)
{
    return String(part)
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .split(/[\s._-]+/)
        .filter(Boolean)
        .map((piece, index) =>
            LABEL_ACRONYMS.get(piece.toLowerCase())
            || (sentence && index > 0
                ? piece.toLowerCase()
                : piece[0].toUpperCase() + piece.slice(1))
        )
        .join(' ');
}

// The generated rows filed under Advanced → Stats sit beside hand-written rows
// ("Hand capacity — Base cards", "Keep unplayed cards after your turn"), so
// they say what they do rather than spell their key; "Poise · On Fill · 0 —
// Stacks" named an array index. Everything else keeps its key-derived label.
const BALANCE_LABELS = Object.freeze({
    'xp.combatWin': 'Combat power XP base',
    'xp.combatPowerMultiplier': 'Combat power XP multiplier',
    'xp.killLevelMultiplier': 'Enemy level XP multiplier',
    'xp.tierMultiplier.normal': 'Normal fight XP multiplier',
    'xp.tierMultiplier.elite': 'Elite fight XP multiplier',
    'xp.tierMultiplier.boss': 'Boss fight XP multiplier',
    'poise.growthMult': 'Poise meter growth after each fill',
    'poise.onFill.0.stacks': 'Staggered stacks when an enemy meter fills',
    'poise.playerImpactPerHit': 'Poise damage you take per enemy hit',
    'stagger.player.actionLoss': 'Stamina you lose when your meter fills',
    'stagger.player.statuses.vulnerable': 'Vulnerable stacks when your meter fills',
    'stagger.player.statuses.weak': 'Weak stacks when your meter fills',
    'mana.focusManaDiscount':
        'Mana off every magic card in prepared stance with a focus armament equipped',
    'level.maxLevelsPerFight': 'Most levels one award can give',
});

/**
 * balanceLabel(path) → the row's one label.
 *
 * `subject · subject — leaf`, which is the shape every hand-authored row in
 * this menu already uses: the em dash separates what the row IS from what it
 * belongs to, and the middle dot stacks the owners. `levels.enemyScaling.hp
 * .perLevel` becomes "Levels · Enemy Scaling · HP — Per Level" — long, and the
 * only reason its two siblings are now telling apart.
 */
function balanceLabel(path)
{
    const named = BALANCE_LABELS[path.join('.')];
    if (named)
    {
        return named;
    }
    const leaf = labelSegment(path[path.length - 1], true);
    const context = path.slice(0, -1).map((part) => labelSegment(part));
    return context.length ? `${context.join(' · ')} — ${leaf}` : leaf;
}

// EVERY GENERATED ROW SAYS WHAT IT DOES. This used to read `Authored balance
// value: <path>. Applies to a new run.` for all 325 of them — one sentence,
// repeated, saying only what the key beside it already said (owner,
// 2026-09-21: "the description for most of the settings say the same thing and
// aren't very helpful descriptions"). The sentences sit beside their numbers
// in content/balance.js, and model/balanceNotes.js reads them and fills in
// every name from the bundle; the old line survives only as the fallback for a
// number with no sentence, and a test holds that fallback at zero.
//
// `parent` is the object or array the leaf sits in, handed down so a row
// inside an authored list (a swap-cost category, an armoury view, a flask
// growth row) can name itself by its own tag or id instead of by its index.
function leafRows(value, path = [], rows = [], bundle = null, parent = null)
{
    if (typeof value === 'number' || typeof value === 'boolean')
    {
        const joined = path.join('.');
        const domain = typeof value === 'number'
            ? {
                ...numberDomain(value),
                ...(BALANCE_DOMAINS[joined] || {}),
                ...(SIGNED_CARD_BONUS.test(joined) ? SIGNED_BONUS : {}),
                ...(joined.startsWith('progressionFeats.') && joined.endsWith('.hpPct')
                    ? PERCENT
                    : {}),
            }
            : {};
        const described = balanceNote(path, { bundle, parent });
        rows.push({
            cat: 'Advanced',
            advancedGroup: balanceGroup(joined),
            key: `${ADVANCED_CONFIG_PREFIX}balance.${joined}`,
            type: typeof value === 'number' ? 'number' : undefined,
            def: value,
            ...domain,
            label: balanceLabel(path),
            // The flag, not the sentence, is what marks a generated row: the Advanced
            // panel used to recognise one by the boilerplate it carried, which meant
            // giving a row a real description would have quietly changed how it drew.
            generatedBalance: true,
            // The whole note, closing clause included: a row the game does not read
            // must not end by promising it applies to a new run, so the note beside
            // the number decides that rather than this line appending it to
            // everything.
            note: described || `Authored balance value: ${joined}. ${NEW_RUN_CLAUSE}`,
            configPath: ['balance', ...path],
            searchPath: joined,
            // `inert` as well as `retired`: nothing reads it, so a stored value is
            // never applied — see `configuredContentBundle`.
            ...(RETIRED_BALANCE_PATHS.has(joined) ? { retired: true, inert: true } : {}),
            // Owner, 2026-10-26: the co-op and headless-gauntlet tuning rows left the screen with the co-op content.
            // `retired` alone: the key stays importable and a stored value still applies; only the row is gone.
            ...(OFF_SCREEN_BALANCE_PATH.test(joined) ? { retired: true } : {}),
        });
        return rows;
    }
    if (!value || typeof value !== 'object')
    {
        return rows;
    }
    for (const [key, child] of Object.entries(value))
    {
        leafRows(child, [...path, key], rows, bundle, value);
    }
    return rows;
}

// CLASS DEFAULTS LIVE UNDER PROGRESSION (owner, 2026-09-20: "class defaults
// should be in Progression"). They are the other half of the one starting-stat
// driver — the pool says how many points a character carries, these say where
// each class puts them — and a tab of their own put one idea in two menus.
function explicitRows(bundle)
{
    const rows = [];
    const modeId = bundle.attributeRules?.defaultMode || 'tuned';
    const needs = kitAttributeMinimums(bundle);
    // EVERY MODE WITH A PRESET TABLE GETS ROWS, AND ONLY THE DEFAULT ONE IS ON
    // SCREEN. `startingStatRows` has always done this with the pool keys, and
    // this table had to learn it the day the default mode changed: an exported
    // configuration holds `…presets.<old default>.<class>.<attribute>` keys, and
    // `parseAdvancedConfigFile` refuses an UNKNOWN key by aborting the whole
    // file — so one retired key took every unrelated setting in it down, and the
    // current build could even export a file it then refused to import. The
    // retired rows keep the keys importable and stay off the screen (`retired`,
    // the same filter settings.js applies to a retired pool row).
    const modeIds = Object.keys(bundle.attributeRules?.presets || {})
        .sort((a, b) => Number(b === modeId) - Number(a === modeId));
    for (const presetModeId of modeIds)
    {
        const retired = presetModeId === modeId ? {} : { retired: true };
        const tuned = bundle.attributeRules?.presets?.[presetModeId] || {};
        for (const classDef of bundle.classes || [])
        {
            const classLabel = classDef.name || word(classDef.id);
            for (const attribute of bundle.attributes || [])
            {
                const def = tuned[classDef.id]?.[attribute.id];
                if (!Number.isFinite(def))
                {
                    continue;
                }
                // THE ROW STATES THE FLOOR VALIDATION WILL INSIST ON. validate.js refuses
                // a preset that cannot hold the kit its class starts in; a row whose
                // domain started at 1 let him type a number that failed at boot and took
                // the whole configuration down with it.
                // The kit floor is validate.js's rule for the DEFAULT mode only, so a
                // retired mode's cells keep the bare floor of 1 they were admitted under.
                const need = presetModeId === modeId
                    ? needs[classDef.id]?.[attribute.id]
                    : undefined;
                rows.push({
                    cat: 'Advanced',
                    advancedGroup: 'Progression',
                    classTopic: classLabel,
                    ...retired,
                    type: 'number',
                    integer: true,
                    step: 1,
                    min: Math.max(1, need?.minimum || 0),
                    max: 495,
                    def,
                    // The floor MOVED UP after schema version 1 shipped, so a configuration
                    // exported before it holds values this row no longer accepts. Refusing
                    // them is right; refusing his whole file over them is not.
                    floorGroup: `attributeRules.presets.${presetModeId}.${classDef.id}`,
                    raisedFloor: need
                        ? { group: `attributeRules.presets.${presetModeId}.${classDef.id}` }
                        : undefined,
                    key: `${ADVANCED_CONFIG_PREFIX}attributeRules.presets.${presetModeId}.${classDef.id}.${attribute.id}`,
                    label: `${classLabel} — ${attribute.label}`,
                    // The floor sentence is its OWN field as well as part of the note: the
                    // class topics compact a row's note away (the label already names the
                    // class), and compacting it away took the only explanation of where the
                    // floor comes from with it.
                    floorNote: need
                        ? `It cannot go below ${need.minimum}: the ${need.kit} kit this class starts in asks that much.`
                        : '',
                    note:
                        `Starting ${attribute.label.toLowerCase()} for ${classLabel}. The class's attributes must total the character's points, set under Starting stats.`
                        + (need
                            ? ` It cannot go below ${need.minimum}: the ${need.kit} kit this class starts in asks that much.`
                            : '')
                        + ' Applies to a new run.',
                    configPath: [
                        'attributeRules',
                        'presets',
                        presetModeId,
                        classDef.id,
                        attribute.id,
                    ],
                    searchPath: `class ${classDef.id} starting ${attribute.id}`,
                });
            }
        }
    }
    for (const classDef of bundle.classes || [])
    {
        const classLabel = classDef.name || word(classDef.id);
        rows.push({
            cat: 'Advanced',
            advancedGroup: 'Progression',
            classTopic: classLabel,
            type: 'number',
            integer: true,
            step: 1,
            min: 1,
            max: 999,
            def: classDef.maxHp,
            key: `${ADVANCED_CONFIG_PREFIX}classes.${classDef.id}.maxHp`,
            label: `${classLabel} — Base HP`,
            note: `Base HP for ${classLabel}. Applies to a new run.`,
            // RETIRED (owner, 2026-09-23). `createRunState` writes this into maxHp and
            // `initializeRunDerivedStats` overwrites it a few lines later with the
            // derived HP rule (Stats → HP), so the row moved nothing. The
            // key stays so an exported configuration carrying it still imports.
            retired: true,
            inert: true,
            configPath: ['classesById', classDef.id, 'maxHp'],
            searchPath: `class ${classDef.id} max hp`,
        });
        for (const kind of ['hp', 'mana'])
        {
            const def = classDef.startingFlaskAllocation?.[kind];
            if (!Number.isFinite(def))
            {
                continue;
            }
            rows.push({
                cat: 'Advanced',
                advancedGroup: 'Progression',
                classTopic: classLabel,
                type: 'number',
                integer: true,
                step: 1,
                min: 0,
                max: 20,
                def,
                key: `${ADVANCED_CONFIG_PREFIX}classes.${classDef.id}.startingFlaskAllocation.${kind}`,
                // `HP` is an acronym and `Mana` is a word; the class tab compacts the
                // class name away, so these sit directly beside "Strength" and have to
                // read like it.
                label: `${classLabel} — ${kind === 'hp' ? 'HP' : 'Mana'} flasks`,
                note:
                    `Starting ${kind.toUpperCase()} flask allocation for ${classLabel}. Applies to a new run.`,
                configPath: ['classesById', classDef.id, 'startingFlaskAllocation', kind],
                searchPath: `class ${classDef.id} flask ${kind}`,
            });
        }
    }
    return rows;
}

// THE PRESENTATION MODEL. The formation, grid, spawn, layer, offset and movement values the combat
// battlefield stage and formation movement read. None of them is a setting any more (owner,
// 2026-11-05): Core draws its formation from the viewport model, and presentationConfig() reads a
// stored value for only the live keys (the panel size pair and showFormationGrid, LIVE_PRESENTATION_KEYS).
// Every other stored key is deleted at boot (retiredStoredSettingKeys, main.js) and dropped by Reset,
// sync and import, so in play they are always PRESENTATION_DEFAULTS. The reader stays because Core
// combat still consumes the config (docs/CLEANUP-PLAN.md, 3e follow-up).
const PRESENTATION_ROWS = Object.freeze([
    ...FORMATION_FIELDS.map(field => ({
        ...field,
        note: 'Preview and apply in Formation layout. Grid dimensions are shared by both sides.',
    })),
    ...[...FORMATION_ROWS].flatMap(row => [
        {
            key: `row${row}Scale`,
            label: `Row ${row} character scale multiplier`,
            min: 0.25,
            max: 3,
            step: 0.05,
            integer: false,
            note: 'Multiplies the character size for this row. Feet remain anchored to their tile.',
        },
        {
            key: `row${row}Layer`,
            label: `Row ${row} layer adjustment`,
            min: -500,
            max: 500,
            step: 1,
            integer: true,
            note:
                'Added to the front/back character layer. Higher numbers draw above lower numbers.',
        },
    ]),
    ...['front', 'back'].flatMap(column => [
        {
            key: `${column}OffsetX`,
            label: `${word(column)} column horizontal offset`,
            min: -150,
            max: 150,
            step: 1,
            integer: true,
            note:
                'Screen pixels; positive moves inward toward the opponent, negative moves outward. Applies to both sides and their tiles; limited at battlefield edges.',
        },
        {
            key: `${column}OffsetY`,
            label: `${word(column)} column vertical offset`,
            min: -100,
            max: 100,
            step: 1,
            integer: true,
            note:
                'Screen pixels; positive moves down, negative moves up. Moves characters and their tiles together.',
        },
        {
            key: `${column}Layer`,
            label: `${word(column)} column character layer`,
            min: 0,
            max: 500,
            step: 1,
            integer: true,
            note:
                'Higher layers draw above lower layers. Row layer adjustments are added to this value.',
        },
    ]),
    {
        key: 'playerSpriteScale',
        label: 'Player sprite scale',
        min: 0.5,
        max: 2,
        step: 0.05,
        integer: false,
        note: 'Scale the player figure without changing its combat footprint.',
    },
    {
        key: 'enemySpriteScale',
        label: 'Enemy sprite scale',
        min: 0.5,
        max: 2,
        step: 0.05,
        integer: false,
        note: 'Scale enemy figures without changing targeting or combat rules.',
    },
    {
        key: 'settingsWidthPercent',
        label: 'Settings panel width',
        min: 60,
        max: 100,
        step: 1,
        integer: true,
        suffix: '%',
        note: 'How much of the safe viewport the Settings panel may use.',
    },
    {
        key: 'settingsHeightPercent',
        label: 'Settings panel height',
        min: 60,
        max: 100,
        step: 1,
        integer: true,
        suffix: '%',
        note: 'How much of the safe viewport the Settings panel may use.',
    },
]);

function presentationModelRows()
{
    return [
        {
            cat: 'Advanced',
            advancedGroup: 'Interface',
            type: 'text',
            presentationKey: 'formationGroups',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.formationGroups`,
            def: '[]',
            maxLength: 20000,
            label: 'Formation groups',
            note: 'Saved group offsets and member positions.',
        },
        {
            cat: 'Advanced',
            advancedGroup: 'Interface',
            type: 'choice',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.formationPreset`,
            presentationKey: 'formationPreset',
            def: FORMATION_DEFAULTS.formationPreset,
            choices: FORMATION_PRESETS.map(p => p.value),
            choiceLabels: Object.fromEntries(FORMATION_PRESETS.map(p => [p.value, p.label])),
            label: 'Formation preset',
            note:
                'Straight ranks, parallel slants or the classic V. Changes positions without changing combat range rules.',
        },
        ...[
            [
                'movementEnabled',
                'Enable formation movement',
                'Make empty player-side tiles interactive in combat.',
            ],
            [
                'movementNeedsSelection',
                'Select a tile before moving',
                'In tap mode, select a destination, then use Move. When off, tapping moves immediately. Hold mode always moves on completion or opens Move / Cancel on early release.',
            ],
            [
                'movementCostsAction',
                'Movement costs an action',
                'Spend one action per move. When off, movement is free.',
            ],
        ].map(([key, label, note]) => ({
            cat: 'Advanced',
            advancedGroup: 'Interface',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.${key}`,
            presentationKey: key,
            def: PRESENTATION_DEFAULTS[key],
            label,
            note,
        })),
        ...[['tileActivation', 'Tile activation'], ['moveActivation', 'Move button activation']]
            .map(([key, label]) => ({
                cat: 'Advanced',
                advancedGroup: 'Interface',
                type: 'choice',
                key: `${ADVANCED_CONFIG_PREFIX}presentation.${key}`,
                presentationKey: key,
                def: PRESENTATION_DEFAULTS[key],
                choices: ['tap', 'hold'],
                label,
                note:
                    'Hold uses the shared loading delay and moves directly when complete; releasing early opens Move / Cancel. Tap uses the selection-step preference.',
            })),
        {
            cat: 'Advanced',
            advancedGroup: 'Interface',
            type: 'color',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.selectionColor`,
            presentationKey: 'selectionColor',
            def: PRESENTATION_DEFAULTS.selectionColor,
            label: 'Shared selection color',
            note:
                'Highlight selected tiles, cards, characters and selected menu choices with this color.',
        },
        {
            cat: 'Advanced',
            advancedGroup: 'Interface',
            type: 'choice',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.gridShape`,
            presentationKey: 'gridShape',
            def: 'wide-rhombus',
            choices: ['square', 'rectangle', 'rhombus', 'wide-rhombus', 'circle', 'ellipse'],
            choiceLabels: { 'wide-rhombus': 'rectangular rhombus' },
            label: 'Formation tile shape',
            note: 'Changes the tile outline while keeping its placement anchor fixed.',
            slider: true,
        },
        {
            cat: 'Advanced',
            advancedGroup: 'Interface',
            type: 'choice',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.gridLayer`,
            presentationKey: 'gridLayer',
            def: 'behind',
            choices: ['behind', 'above'],
            label: 'Formation grid layer',
            note:
                'Draw the grid behind characters or above them for checking positions. The grid never blocks clicks.',
        },
        ...['player', 'enemy'].map(side => ({
            cat: 'Advanced',
            advancedGroup: 'Interface',
            type: 'color',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.${side}GridColor`,
            presentationKey: `${side}GridColor`,
            def: PRESENTATION_DEFAULTS[`${side}GridColor`],
            label: `${word(side)} tile color`,
            note: 'Outline and highlight color for this side of the formation grid.',
        })),
        {
            cat: 'Display',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.showFormationGrid`,
            presentationKey: 'showFormationGrid',
            def: PRESENTATION_DEFAULTS.showFormationGrid,
            label: 'Show battlefield grid',
            note: 'Show faint formation lines behind combatants.',
        },
        ...PRESENTATION_ROWS.map((row) => ({
            cat: 'Advanced',
            advancedGroup: 'Interface',
            type: 'number',
            ...row,
            def: PRESENTATION_DEFAULTS[row.key],
            key: `${ADVANCED_CONFIG_PREFIX}presentation.${row.key}`,
            presentationKey: row.key,
        })),
        ...['player', 'enemy'].map((side) => ({
            cat: 'Advanced',
            advancedGroup: 'Interface',
            type: 'choice',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.${side}SpawnRow`,
            presentationKey: `${side}SpawnRow`,
            def: PRESENTATION_DEFAULTS[`${side}SpawnRow`],
            choices: [...FORMATION_ROWS],
            choiceLabels: Object.fromEntries([...FORMATION_ROWS].map(row => [row, `Row ${row}`])),
            legacyChoices: side === 'player'
                ? { front: 'A', middle: 'B', back: 'C' }
                : { front: 'C', middle: 'B', back: 'A' },
            label: `${word(side)} preferred row (A–F)`,
            note:
                'A is the top row. A row outside the chosen grid uses its last row. Additional characters fill available columns, then earlier rows.',
        })),
        ...['player', 'enemy'].map((side) => ({
            cat: 'Advanced',
            advancedGroup: 'Interface',
            type: 'choice',
            key: `${ADVANCED_CONFIG_PREFIX}presentation.${side}SpawnColumn`,
            presentationKey: `${side}SpawnColumn`,
            def: PRESENTATION_DEFAULTS[`${side}SpawnColumn`],
            choices: side === 'player' ? ['1', '2', '3'] : ['2', '3', '4', '5', '6'],
            legacyChoices: side === 'player'
                ? { left: '1', center: '2', right: '2' }
                : { left: '3', center: '3', right: '4' },
            label: `${word(side)} preferred column`,
            note:
                'Numbered left to right across the battlefield. A column outside this team’s grid uses the nearest valid column. Front is nearer the center.',
        })),
    ];
}

// The one presentation row still a setting: how much of the viewport the Settings panel uses.
const SETTINGS_PANEL_KEYS = ['settingsWidthPercent', 'settingsHeightPercent'];
// presentationConfig() reads these only: the panel size, and the combat-tools grid toggle (a live debug key, default off).
const LIVE_PRESENTATION_KEYS = [...SETTINGS_PANEL_KEYS, 'showFormationGrid'];
function presentationRows()
{
    return presentationModelRows().filter((row) =>
        SETTINGS_PANEL_KEYS.includes(row.presentationKey)
    );
}

/**
 * appliedXpMultiplier(settings) → the XP multiplier `configuredContentBundle`
 * applies to the awards, or null when none is stored (the authored awards
 * stand). One reading, so the Levelling preview's "XP ×N" names the number
 * play multiplied by, never a second parse of the raw setting.
 */
export function appliedXpMultiplier(settings = {})
{
    // Number() exactly as this file always read it, so no stored value plays
    // differently: absent (NaN) is null; anything finite is applied as is.
    const value = Number((settings || {})[`${ADVANCED_CONFIG_PREFIX}progression.xpMultiplier`]);
    return Number.isFinite(value) ? value : null;
}

function progressionRows(bundle)
{
    return [
        {
            cat: 'Advanced',
            advancedGroup: 'Progression',
            type: 'number',
            integer: false,
            step: 0.05,
            min: 0.05,
            max: 20,
            def: 1,
            key: `${ADVANCED_CONFIG_PREFIX}progression.xpMultiplier`,
            label: 'Experience gain multiplier',
            note:
                'Multiply character and skill XP from combat and quests. 1 keeps authored awards.',
            specialKey: 'xpMultiplier',
            searchPath: 'progression experience exp level gain multiplier',
        },
        {
            // Cinders only — it never touched XP, whatever its old label said — so it
            // is filed with the Cinders it multiplies (Rewards → Combat rewards).
            // A new key: the old `progression.rewardMultiplier` is retired (see
            // LEGACY_CINDER_KEY).
            cat: 'Advanced',
            advancedGroup: 'Rewards',
            type: 'number',
            integer: false,
            step: 0.01,
            min: 0,
            max: 20,
            def: 1,
            key: CINDER_KEY,
            label: 'Cinder gain multiplier',
            note:
                'Multiply Cinders earned from combat rewards. 1 keeps the authored table. Applies to a new run.',
            specialKey: 'cinderMultiplier',
            searchPath: 'progression experience exp cinder reward gain multiplier',
        },
    ];
}

const LEGACY_BALANCE_PATHS = new Set([
    'levelUp.pointsPerLevel',
]);

// ---- PER-CLASS VALUES THAT WIN OVER A GLOBAL, BY A SWITCH (2026-09-23) -----
//
// A class's strike bias replaces the default — but nothing on screen said which was in
// force, or let a class go back to following the global. Each now has a
// "uses its own …" switch (model/settingOverrides.js). It starts ON because
// these classes ship their own values; turning it off drops the class entry
// from the configured bundle, so the engine's own fallback — the global —
// applies.
function balanceOwnRows(bundle)
{
    const rows = [];
    const className = (id) => bundle.classes?.find((row) => row.id === id)?.name || word(id);
    for (
        const [classId, entry] of Object.entries(
            bundle.balance?.equipment?.startingDeck?.classes || {},
        )
    )
    {
        if (!Number.isFinite(entry?.strikeBias))
        {
            continue;
        }
        const member =
            `${ADVANCED_CONFIG_PREFIX}balance.equipment.startingDeck.classes.${classId}.strikeBias`;
        rows.push({
            cat: 'Advanced',
            advancedGroup: 'Equipment',
            key: ownKey(member),
            def: true,
            // The whole class entry goes: validation requires an entry to carry a
            // strike bias, and the bias is all an entry holds.
            own: {
                member,
                defaultOn: true,
                dropPath: ['balance', 'equipment', 'startingDeck', 'classes', classId],
            },
            label: `${className(classId)} uses its own strike bias`,
            searchPath: `starting deck strike bias ${classId} own override`,
            note: `On: ${
                className(classId)
            }'s starting deck uses its own strike bias. Off: it uses the default strike bias. Applies to a new run.`,
        });
    }
    return rows;
}

// ---- A ROW THAT DOES NOTHING RIGHT NOW IS DISABLED, AND SAYS WHY ---------
//
// Each rule names the switch whose value decides whether a row takes effect
// (`gate`, read by model/settingOverrides.js `gateOpen`). The engine already
// ignores these rows in that state; the screen now shows it instead of
// accepting a number that does nothing.
const RATINGS_SWITCH = `${ADVANCED_CONFIG_PREFIX}combatRatings.enabled`;
const DECK_SWITCH = `${ADVANCED_CONFIG_PREFIX}balance.equipment.startingDeck.enabled`;
// Drops that stay live with drops off: `consolationCinders` (paid for every
// boss once nothing drops), `requireFound` (ownership) and `permanentOnFind`
// (trader purchases) are read whether or not drops are on (review, #1260), so
// only the roll itself is gated.
const DROP_ROLL =
    /^gameConfig\.balance\.equipment\.drops\.(chance|rarityWeights|preferUnfound)(\.|$)/;
function enableGates(key, swapRuleIds = [])
{
    const curve = key.match(
        /^(gameConfig\.balance\.(?:level\.xp|skill\.xp|skill\.class\.xp))\.(growth|multScaler)$/,
    );
    if (curve)
    {
        return [{ key: `${curve[1]}.linear`, when: curve[2] === 'multScaler' }];
    }
    const balance = `${ADVANCED_CONFIG_PREFIX}balance.`;
    if (key.startsWith(`${ADVANCED_CONFIG_PREFIX}combatRatings.`) && key !== RATINGS_SWITCH)
    {
        return [{ key: RATINGS_SWITCH }];
    }
    // The older poise meter runs only with ratings off; the AR, DR, PR and Ward
    // rows only with them on. The one Poise row is in force either way.
    if (/^gameConfig\.balance\.(poise|stagger)\./.test(key))
    {
        return [{ key: RATINGS_SWITCH, when: false }];
    }
    if (/^gameConfig\.derivedStatRules\.rules\.(ar|dr|pr|ward)\./.test(key))
    {
        return [{ key: RATINGS_SWITCH }];
    }
    // Formation movement's own rules do nothing while movement is off: a move is
    // refused before cost, selection or activation is read (formationMovement.js).
    // The shared selection colour stays live — it also marks cards and menus.
    if (
        /^gameConfig\.presentation\.(movementNeedsSelection|movementCostsAction|tileActivation|moveActivation)$/
            .test(key)
    )
    {
        return [{ key: `${ADVANCED_CONFIG_PREFIX}presentation.movementEnabled` }];
    }
    if (DROP_ROLL.test(key))
    {
        return [{ key: `${balance}equipment.drops.enabled` }];
    }
    const mounts = `${balance}equipment.cardMounts.extraMounts`;
    if (key.startsWith(`${mounts}.`) && key !== `${mounts}.enabled`)
    {
        return [{ key: `${mounts}.enabled` }];
    }
    if (key.startsWith(`${balance}equipment.startingDeck.`) && key !== DECK_SWITCH)
    {
        return [{ key: DECK_SWITCH }];
    }
    if (key.startsWith(`${balance}equipment.roleCopies.`))
    {
        return [{ key: DECK_SWITCH, when: false }];
    }
    if (key.startsWith(`${balance}equipment.swapCostByCategory.`))
    {
        return [{ key: 'swapCostRule', when: 'category' }];
    }
    // The rule a `swapCostRules.<n>` row belongs to is read from the content by
    // index, so reordering the rules cannot gate the wrong row (review, #1260).
    const rule = key.match(/^gameConfig\.balance\.equipment\.swapCostRules\.(\d+)\./);
    if (rule && swapRuleIds[Number(rule[1])])
    {
        return [{ key: 'swapCostRule', when: swapRuleIds[Number(rule[1])] }];
    }
    return [];
}

function withGates(rows, bundle)
{
    const swapRuleIds = (bundle.balance?.equipment?.swapCostRules || []).map((rule) => rule.id);
    const owns = rows.filter((row) => row.own);
    const inheritedKey = (key) =>
    {
        if (/startingDeck\.classes\.[^.]+\.strikeBias$/.test(key))
        {
            return `${ADVANCED_CONFIG_PREFIX}balance.equipment.startingDeck.defaultStrikeBias`;
        }
        return null;
    };
    return rows.map((row) =>
    {
        // An override switch keeps its `own`, and also takes the gates of the row
        // it governs: a class's strike-bias switch does nothing while the starting
        // deck rules are off (Codex, on #1260).
        if (row.own)
        {
            const gates = [...enableGates(row.own.member, swapRuleIds), ...(row.gates || [])];
            return gates.length ? { ...row, gates } : row;
        }
        // THE SUBSYSTEM FIRST. When both are closed the screen names the first,
        // and "turn on its own switch" is the wrong advice while the whole feature
        // is off — that switch is itself disabled (Codex, on #1260).
        const gates = [...enableGates(row.key, swapRuleIds), ...(row.gate ? [row.gate] : [])];
        const owner = owns.find((toggle) =>
            toggle.own.dropPath
            && (row.key === toggle.own.member || row.key.startsWith(`${toggle.own.member}.`))
        );
        if (owner)
        {
            gates.push({ key: owner.key, own: owner.own, inheritedKey: inheritedKey(row.key) });
        }
        return gates.length ? { ...row, gates } : row;
    });
}

export function advancedConfigRows(bundle)
{
    const generated = leafRows(materializeCardValueBonuses(bundle).balance || {}, [], [], bundle)
        .filter((row) =>
            !row.searchPath.startsWith('ui.') && !LEGACY_BALANCE_PATHS.has(row.searchPath)
        );
    return withGates([
        ...combatRatingRows(bundle),
        ...startingStatRows(bundle),
        ...handRulesRows(),
        ...prologueRows(),
        ...progressionRows(bundle),
        ...explicitRows(bundle),
        ...presentationRows(),
        ...balanceOwnRows(bundle),
        ...shopConfigRows(bundle),
        ...consumableConfigRows(bundle),
        ...generated,
    ], bundle);
}

/**
 * The rows Core 2 still reads as settings: the opening and the presentation rows
 * (cleanup row 3e). The Settings screen and the import door build THESE rather
 * than the ~5,000 legacy mechanics rows `advancedConfigRows` also generates for
 * the content-bundle path (`configuredContentBundle`), which is 3i/3k's to retire.
 */
export function liveAdvancedConfigRows(bundle)
{
    return withGates([...prologueRows(), ...presentationRows()], bundle);
}

/**
 * Every override switch's `own`, for the readers that must honour them.
 * Cached per bundle: `configuredContentBundle` asks on every call, and
 * rebuilding every row for it doubled that call's cost (review, #1260).
 */
const OWNS_BY_BUNDLE = new WeakMap();
export function advancedConfigOwns(bundle)
{
    if (!OWNS_BY_BUNDLE.has(bundle))
    {
        OWNS_BY_BUNDLE.set(
            bundle,
            advancedConfigRows(bundle).filter((row) => row.own).map((row) => row.own),
        );
    }
    return OWNS_BY_BUNDLE.get(bundle);
}

const RETIRED_TIER_SIZE_KEY = 'statTierSize';
const SETTINGS_EXPORT_PREFIX = 'settings.';

function isExportedSettingKey(settings, key)
{
    // A `gameConfig.*` row is already exported under its own key; the tier dial is retired.
    const isGameConfigKey = key.startsWith(ADVANCED_CONFIG_PREFIX);
    return !isGameConfigKey && key !== RETIRED_TIER_SIZE_KEY && settings[key] !== undefined;
}

export function advancedConfigSettings(settings = {}, additionalKeys = [])
{
    const gameConfigEntries = Object.entries(settings)
        .filter(([key]) => key.startsWith(ADVANCED_CONFIG_PREFIX));
    const entries = withoutSupersededLegacy(gameConfigEntries);
    for (const key of additionalKeys)
    {
        if (!isExportedSettingKey(settings, key))
        {
            continue;
        }
        entries.push([`${SETTINGS_EXPORT_PREFIX}${key}`, settings[key]]);
    }
    return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)));
}

export function advancedConfigSnapshot(settings = {})
{
    return Object.freeze({
        schemaVersion: ADVANCED_CONFIG_SCHEMA_VERSION,
        ratingsVersion: 1,
        breakMeterVersion: 1,
        classMasteryVersion: 1,
        xpCurveVersion: 1,
        overrides: advancedConfigSettings(settings),
    });
}

/**
 * A Core 2 run's snapshot (cleanup 3e): the version fields plus the
 * `gameConfig.prologue.*` overrides, the only frozen settings a Core 2 run
 * reads back (the opening scenes). Legacy mechanics keys stored in the profile
 * (`gameConfig.balance.*`, `recovery.*`, ...) no longer reach the run: Core 2
 * builds its registries from the profile, not from overrides. An older save
 * that still carries extra keys loads unchanged; nothing reads them.
 */
export function coreAdvancedConfigSnapshot(settings = {})
{
    const snapshot = advancedConfigSnapshot(settings);
    const prefix = `${ADVANCED_CONFIG_PREFIX}prologue.`;
    return Object.freeze({
        ...snapshot,
        overrides: Object.fromEntries(
            Object.entries(snapshot.overrides).filter(([key]) => key.startsWith(prefix)),
        ),
    });
}

function cloneConfigurableBundle(bundle)
{
    bundle = materializeCardValueBonuses(bundle);
    return {
        ...bundle,
        balance: structuredClone(bundle.balance),
        classes: bundle.classes.map((row) => structuredClone(row)),
        attributeRules: structuredClone(bundle.attributeRules),
        creationModes: structuredClone(bundle.creationModes),
        derivedStatRules: structuredClone(bundle.derivedStatRules),
        // Advanced → Shops writes into this copy (SPEC §14.2); cloneShops keeps
        // each [NOTE], which validateContent reads on the configured bundle too.
        ...(bundle.shops ? { shops: cloneShops(bundle.shops) } : {}),
        // …and the item rows' numbers (SPEC §14.3), each [NOTE] kept.
        ...(bundle.consumables ? { consumables: cloneItems(bundle.consumables) } : {}),
        ...(bundle.companions ? { companions: cloneItems(bundle.companions) } : {}),
    };
}

function setPath(target, path, value)
{
    let cursor = target;
    for (let index = 0; index < path.length - 1; index += 1)
    {
        cursor = cursor[path[index]];
    }
    cursor[path[path.length - 1]] = value;
}

export function configuredContentBundle(bundle, settingsOrSnapshot = {})
{
    const raw = settingsOrSnapshot?.overrides || settingsOrSnapshot || {};
    // A specific value whose "uses its own" switch is off is not applied: the
    // global it would otherwise override decides (model/settingOverrides.js).
    const owns = advancedConfigOwns(bundle);
    const settings = withoutUnowned(raw, owns);
    const configured = cloneConfigurableBundle(bundle);
    // A saved pre-linear run keeps its curve unless a live XP setting opts in.
    // Profile settings and newly stamped snapshots use the authored defaults.
    if (settingsOrSnapshot?.overrides && settingsOrSnapshot.xpCurveVersion !== 1)
    {
        for (const path of ['level.xp', 'skill.xp', 'skill.class.xp'])
        {
            const key = `${ADVANCED_CONFIG_PREFIX}balance.${path}.linear`;
            if (settings[key] !== undefined)
            {
                continue;
            }
            const curve = path.split('.').reduce((row, part) => row?.[part], configured.balance);
            if (curve && Object.hasOwn(curve, 'linear'))
            {
                curve.linear = false;
            }
        }
    }
    // EQUIPMENT REQUIREMENTS RESOLVE FIRST, because every floor the starting-stat
    // dials are measured against is read off that table (kitAttributeMinimums).
    // Resolving them second would bound his pool by numbers his own settings had
    // already moved.
    applyEquipmentRequirementConfig(configured, bundle, settings);
    applyStartingStatConfig(configured, bundle, settings);
    const defaultPresets = structuredClone(configured.attributeRules.presets);
    const rows = advancedConfigRows(bundle);
    const byKey = new Map(rows.filter((row) => row.configPath).map((row) => [row.key, row]));
    const rowFor = (key) => rows.find((candidate) => candidate.key === key) || null;
    // A ROW WHOSE FEATURE IS SWITCHED OFF IS NOT APPLIED (Codex, on #1260). The
    // engine ignores it in that state and the screen disables it, so a stored
    // value there — even an invalid one — can neither be corrected nor be allowed
    // to refuse the whole configuration (which would fall back to authored
    // content and drop every unrelated setting). It is applied, and validated,
    // again the moment its switch is back on and the row is editable. Only gates
    // on configuration switches are read here: a profile-only switch (the swap
    // rule picker) is not in a run's snapshot to be read.
    // A snapshot from before combat ratings existed is played with ratings OFF
    // (see `ratingsVersion` below), whatever its settings say, so its gates are
    // read that way too — otherwise its poise and stagger tuning, which is in
    // force exactly then, would be set aside (review, #1260).
    const legacyRatings = Boolean(settingsOrSnapshot?.overrides)
        && settingsOrSnapshot.ratingsVersion !== 1;
    const curveModes = Object.fromEntries(['level.xp', 'skill.xp', 'skill.class.xp'].map((path) => [
        `${ADVANCED_CONFIG_PREFIX}balance.${path}.linear`,
        path.split('.').reduce((row, part) => row?.[part], configured.balance)?.linear === true,
    ]));
    const gateSettings = {
        ...curveModes,
        ...settings,
        ...(legacyRatings ? { [RATINGS_SWITCH]: false } : {}),
    };
    const dormant = (row) => (row.gates || []).some((gate) =>
        !gate.own
        && gate.key.startsWith(ADVANCED_CONFIG_PREFIX) && !gateOpen(gateSettings, gate, rowFor)
    );
    const classesById = Object.fromEntries(configured.classes.map((row) => [row.id, row]));
    // ONE BAD SHOP KIND COSTS THAT KIND (review, #1371): a kind whose stored
    // rows break its minimum keeps its authored values, so validateContent
    // passes and every unrelated Advanced setting still applies.
    const shopsAside = bundle.shops ? shopOverridesSetAside(bundle, settings) : [];
    for (const [key, raw] of withoutSupersededLegacy(Object.entries(settings)))
    {
        if (shopsAside.some((prefix) => key.startsWith(prefix)))
        {
            continue;
        }
        const row = byKey.get(key);
        // AN INERT ROW IS NEVER APPLIED (review, #1256). It moved nothing, but a
        // stored value still landed in the bundle, where the structural walk could
        // refuse the WHOLE configuration over it (tierSizeMin 15 over tierSizeMax
        // 3) — naming a row no longer on screen. Retired preset cells are not
        // inert: a non-default mode's cells are still validated and applied.
        if (!row?.configPath || row.inert || dormant(row))
        {
            continue;
        }
        const value = typeof row.def === 'boolean' ? raw === true : Number(raw);
        if (typeof row.def !== 'boolean' && !Number.isFinite(value))
        {
            continue;
        }
        const root = row.configPath[0] === 'classesById'
            ? { classesById }
            : configured;
        setPath(root, row.configPath, value);
    }
    // A Max left at the editor's "no ceiling" value is no bound at all (Codex, #1296).
    for (const row of Object.values(configured.derivedStatRules?.rules || {}))
    {
        if (row.max === STAT_ROW_NO_MAX)
        {
            delete row.max;
        }
    }
    const xpMultiplier = appliedXpMultiplier(settings);
    if (xpMultiplier !== null && configured.balance.xp)
    {
        const xp = configured.balance.xp;
        for (const key of ['combatWin', 'quest'])
        {
            if (Number.isFinite(xp[key]))
            {
                xp[key] = Math.max(0, Math.round(xp[key] * xpMultiplier));
            }
        }
        for (const key of Object.keys(xp.kill || {}))
        {
            xp.kill[key] = Math.max(0, Math.round(xp.kill[key] * xpMultiplier));
        }
        const skill = configured.balance.skill;
        for (const key of ['perHit', 'perWinEquipped', 'evadeXp'])
        {
            if (Number.isFinite(skill?.xp?.[key]))
            {
                skill.xp[key] *= xpMultiplier;
            }
        }
        for (const key of ['impactPerXp', 'buildupPerXp'])
        {
            if (Number.isFinite(skill?.xp?.[key]) && xpMultiplier > 0)
            {
                skill.xp[key] /= xpMultiplier;
            }
        }
        for (const key of ['perWin', 'bossKill', 'perQuest'])
        {
            if (Number.isFinite(skill?.class?.xp?.[key]))
            {
                skill.class.xp[key] = Math.max(0, Math.round(skill.class.xp[key] * xpMultiplier));
            }
        }
    }
    // Read through the legacy filter, so a run snapshot that still carries the
    // retired `rewardMultiplier` pays the authored table, never ×20.
    const cinderSetting =
        Object.fromEntries(withoutRetiredCinderKey(Object.entries(settings)))[CINDER_KEY];
    const rewardMultiplier = cinderSetting === undefined ? NaN : Number(cinderSetting);
    if (
        Number.isFinite(rewardMultiplier) && rewardMultiplier !== 1
        && configured.balance.rewards?.cinders
    )
    {
        for (const range of Object.values(configured.balance.rewards.cinders))
        {
            if (!Array.isArray(range))
            {
                continue;
            }
            for (let index = 0; index < range.length; index += 1)
            {
                range[index] = Math.max(0, Math.round(range[index] * rewardMultiplier));
            }
        }
    }
    const pointsPerLevel = Number(
        settings[`${ADVANCED_CONFIG_PREFIX}balance.levelUp.pointsPerLevel`],
    );
    if (Number.isInteger(pointsPerLevel) && pointsPerLevel > 0)
    {
        configured.balance.levelUp.pointsPerLevel = pointsPerLevel;
    }
    const mode = configured.creationModes.find((row) =>
        row.id === configured.attributeRules.defaultMode
    );
    if (mode)
    {
        // ONE BAD CLASS COSTS THAT CLASS, NOT THE BUNDLE. `defaultPresets` was
        // captured after the pool was applied, so the fallback is the pool-scaled
        // default and not the authored 35-point table — and the kit floor is
        // checked HERE because validateContent checks it in main.js, where a
        // failure discarded every configured value the owner had set.
        const needs = kitAttributeMinimums(configured);
        const expected = mode.baseline * configured.attributes.length + mode.bonusPool;
        const floor = mode.belowBaseline === 'forbid'
            ? Math.max(mode.minimum, mode.baseline)
            : mode.minimum;
        for (const classDef of configured.classes)
        {
            const preset = configured.attributeRules.presets[mode.id]?.[classDef.id];
            const values = configured.attributes.map((attribute) => preset?.[attribute.id]);
            const valid = values.every((value, index) =>
                Number.isInteger(value)
                && value
                    >= Math.max(
                        floor,
                        kitMinimum(needs, classDef.id, configured.attributes[index].id),
                    )
                && value <= mode.maximum
            )
                && values.reduce((sum, value) => sum + value, 0) === expected
                // ...and the ARMOUR creation offers the class, which validateContent
                // refuses on the same terms (presetGearProblems) and which the kit
                // floor above does not read. Without it Settings promised this class
                // its authored attributes while the boot threw every setting away
                // (review, #1255).
                && !presetGearProblems({
                    presets: { [mode.id]: { [classDef.id]: preset } },
                    defaultMode: mode.id,
                    startingKits: [],
                    equipmentRequirements: configured.equipment?.equipmentRequirements || [],
                    creationClasses: configured.characterCreation?.classes || {},
                }).length;
            if (!valid)
            {
                configured.attributeRules.presets[mode.id][classDef.id] = structuredClone(
                    defaultPresets[mode.id][classDef.id],
                );
            }
        }
    }
    configured.balance.combatRatings = resolveCombatRatings(settings, bundle);
    if (legacyRatings)
    {
        configured.balance.combatRatings.enabled = false;
    }
    if (!settingsOrSnapshot?.overrides || settingsOrSnapshot.classMasteryVersion === 1)
    {
        configured.classMasteryVersion = 1;
    }
    if (settingsOrSnapshot?.breakMeterVersion === 2)
    {
        configured.breakMeterVersion = 2;
    }
    else if (
        configured.balance.combatRatings.enabled
        && (!settingsOrSnapshot?.overrides || settingsOrSnapshot.breakMeterVersion === 1)
    )
    {
        configured.breakMeterVersion = 1;
    }
    // THE RATING ROWS ARE THE TABLE'S (ruleset 7). A reader with no run behind
    // it — creation, a headless fixture — reads these; a run reads its own
    // snapshot's through model/statRows.js ratingsConfigFor.
    configured.balance.combatRatings.ratings = Object.fromEntries(
        RATING_STAT_IDS
            .filter((id) => configured.derivedStatRules?.rules?.[id])
            .map((id) => [id, resolvedRuleRow(configured.derivedStatRules, id)]),
    );
    // THE ITEM'S RATINGS RIDE ON THE ITEM, and only while the ratings system is
    // switched on. Written HERE, after that decision, for two reasons: the
    // requirement pass above restates both equipment arrays, so columns written
    // before it would be handed to a map that replaces the rows; and a set's
    // Poise threshold is also its WEIGHT, so a run with ratings off — a fresh
    // one, or an older snapshot the line above disables — would otherwise have
    // its equip load moved by a dial that changes nothing else (review, #1242).
    if (configured.balance.combatRatings.enabled)
    {
        applyItemRatingConfig(configured, bundle, settings);
    }
    // A per-class value switched off leaves the class following the global:
    // drop its entry and the engine's own fallback applies.
    for (const own of owns)
    {
        if (!own.dropPath || ownOn(raw, own))
        {
            continue;
        }
        const parent = own.dropPath.slice(0, -1).reduce((node, key) => node?.[key], configured);
        if (parent && typeof parent === 'object')
        {
            delete parent[own.dropPath.at(-1)];
        }
    }
    if (bundle.legacyProgression)
    {
        // Derive legacy card formula baselines from the captured faces, then apply
        // the same settings. New grade costs must not rewrite old saved cards.
        // The run's own equipment deals legacy cards too, so their baselines see a staff's magic.
        const legacySource = {
            ...bundle,
            ...bundle.legacyProgression,
            legacyProgression: undefined,
            balance: { ...bundle.balance, progression: undefined },
            dealingEquipment: [bundle.equipment],
        };
        const legacy = configuredContentBundle(legacySource, settingsOrSnapshot);
        configured.legacyProgression = {
            ...bundle.legacyProgression,
            cards: legacy.cards,
            relics: legacy.relics,
            classes: legacy.classes,
            classSkillFeats: legacy.classSkillFeats,
            classMastery: legacy.classMastery,
            equipment: legacy.equipment,
            balance: legacy.balance,
        };
    }
    return configured;
}

// A cross-field problem names its own path ("balance.rewards.cinders.normal
// must keep its first value at or below its second"), and that path IS the row
// key once `gameConfig.` is put back on the front. A two-value range is two
// rows, so both ends are addressed. Anything that is not a balance path — the
// hand rules, the combat ratings — keeps the banner alone.
function structuralKeys(message)
{
    // A stat row's bounds: the message names the row, and both ends are its keys.
    const row = /^(derivedStatRules\.rules\.[A-Za-z]+)\.min /.exec(message)?.[1];
    if (row)
    {
        return [`${ADVANCED_CONFIG_PREFIX}${row}.min`, `${ADVANCED_CONFIG_PREFIX}${row}.max`];
    }
    const path = /^(balance\.[A-Za-z0-9_.]+)/.exec(message)?.[1];
    if (!path)
    {
        return [];
    }
    const base = `${ADVANCED_CONFIG_PREFIX}${path}`;
    return [base, `${base}.0`, `${base}.1`];
}

/**
 * advancedConfigProblemRows(bundle, settings) → [{ keys, message }]
 *
 * THE SAME SENTENCES, NOW ADDRESSED. They used to reach the screen as one
 * notice at the top of Settings — true, but not attached to the row that
 * caused it, so "which number is it refusing?" was a guess. Each entry now
 * carries the keys of the rows it is about; `advancedConfigProblems` keeps the
 * old string list for callers that only want the first sentence.
 */
export function advancedConfigProblemRows(bundle, settings = {})
{
    const problems = [
        ...startingStatPoolProblems(bundle, settings),
        ...derivedStatFloorProblems(configuredContentBundle(bundle, settings)).map((
            { keys, message },
        ) => ({ keys, message })),
    ];
    const poolDefaults = configuredContentBundle(
        bundle,
        Object.fromEntries(
            Object.entries(settings).filter(([key]) =>
                !key.startsWith('gameConfig.attributeRules.presets.')
            ),
        ),
    );
    const modeId = poolDefaults.attributeRules.defaultMode;
    const mode = poolDefaults.creationModes.find((row) => row.id === modeId);
    if (!mode)
    {
        return problems;
    }
    // The floor a class cell is judged against is the CONFIGURED one: he can now
    // lower what a starting kit asks for, and a cell refused against the authored
    // table would be refused for a requirement no run would ever enforce.
    const withEquipment = bundleWithConfiguredEquipment(bundle, settings);
    const needs = kitAttributeMinimums(withEquipment);
    const floor = mode.belowBaseline === 'forbid'
        ? Math.max(mode.minimum, mode.baseline)
        : mode.minimum;
    const expected = mode.baseline * bundle.attributes.length + mode.bonusPool;
    const cellKey = (classId, attributeId) =>
        `${ADVANCED_CONFIG_PREFIX}attributeRules.presets.${modeId}.${classId}.${attributeId}`;
    const edited = {};
    for (const classDef of bundle.classes)
    {
        const values = bundle.attributes.map((attribute) =>
        {
            return Number(
                settings[cellKey(classDef.id, attribute.id)]
                    ?? poolDefaults.attributeRules.presets[modeId][classDef.id][attribute.id],
            );
        });
        edited[classDef.id] = Object.fromEntries(
            bundle.attributes.map((attribute, index) => [attribute.id, values[index]]),
        );
        const outside = bundle.attributes.filter((attribute, index) =>
            !Number.isInteger(values[index])
            || values[index] < floor || values[index] > mode.maximum
        );
        const total = values.reduce((sum, value) => sum + value, 0);
        if (outside.length || total !== expected)
        {
            // Name the cells, not just the rule. "must each be 3-12" over twenty
            // rows is a rule; "Wisdom 16 is outside it" is the row he has to move.
            const named = outside.length
                ? ` ${
                    outside.map((attribute) =>
                        `${attribute.label} ${values[bundle.attributes.indexOf(attribute)]}`
                    ).join(', ')
                } ${outside.length === 1 ? 'is' : 'are'} outside that range.`
                : '';
            problems.push({
                keys: bundle.attributes.map((attribute) => cellKey(classDef.id, attribute.id)),
                message:
                    `${classDef.name}: starting attributes must each be ${floor}–${mode.maximum} and total ${expected}; current total ${total}.${named} Authored defaults stay active until the set is valid.`,
            });
        }
        // The kit floor, said per cell, because that is the row he has to move.
        bundle.attributes.forEach((attribute, index) =>
        {
            const need = needs[classDef.id]?.[attribute.id];
            if (!need || !(values[index] < need.minimum))
            {
                return;
            }
            problems.push({
                keys: [cellKey(classDef.id, attribute.id)],
                message: `${classDef.name}: ${attribute.label} ${
                    values[index]
                } is below the ${need.minimum} the ${need.kit} kit ('${need.itemId}') this class starts in asks for. ${classDef.name} keeps its authored attributes until it can hold its own kit; every other setting you changed is still applied.`,
            });
        });
    }
    // THE SAME QUESTION THE BOOT ASKS, for the half the kit floor above does
    // not reach. kitAttributeMinimums reads the baseline kit's two hands;
    // validateContent also refuses a preset that cannot hold the ARMOUR
    // creation offers that class, and main.js answers that refusal by throwing
    // away the WHOLE game configuration — every unrelated Advanced setting with
    // it — behind a generic "unchanged" notice, while this row read as applied.
    // Asking it here means the edit is refused where it is made, in words. The
    // kits are passed empty so the hands are said once, by the cell check above,
    // and the minima are the CONFIGURED ones for the same reason the kit floor
    // reads them: the boot validates the configured bundle, so judging armour
    // against the authored table would refuse a preset a lowered minimum admits
    // and pass one a raised minimum then fails (review, #1217 and #1255).
    const byName = new Map(bundle.classes.map((row) => [row.id, row.name || row.id]));
    for (
        const problem of presetGearProblems({
            presets: { [modeId]: edited },
            defaultMode: modeId,
            startingKits: [],
            equipmentRequirements: (withEquipment.equipment || {}).equipmentRequirements || [],
            creationClasses: (withEquipment.characterCreation || {}).classes || {},
        })
    )
    {
        const [, , , classId, attributeId] = problem.path.split('.');
        const attributeLabel = bundle.attributes.find((row) => row.id === attributeId)?.label
            || attributeId;
        problems.push({
            keys: [cellKey(classId, attributeId)],
            message: `${
                byName.get(classId) || classId
            }: ${attributeLabel} ${problem.msg}. Authored defaults stay active until the set is valid.`,
        });
    }
    return [
        ...problems,
        // The Shops combinations (SPEC §14.2): refused here, so an import or a
        // restore that would leave a kind below its minimum is rejected whole
        // before it replaces the profile, not discovered at the next run (Codex, on #1371).
        ...shopSettingsProblems(bundle, settings).map(({ keys, message }) => ({ keys, message })),
        ...advancedConfigStructuralProblems(bundle, settings).map((message) => ({
            keys: structuralKeys(message),
            message,
        })),
    ];
}

export function advancedConfigProblems(bundle, settings = {})
{
    const seen = new Set();
    return advancedConfigProblemRows(bundle, settings)
        .map((problem) => problem.message)
        .filter((message) => !seen.has(message) && seen.add(message));
}

export function advancedConfigStructuralProblems(bundle, settings = {})
{
    const configured = configuredContentBundle(bundle, settings);
    // DORMANT RATINGS ARE NOT JUDGED (Codex, on #1260). With ratings off their
    // rows are disabled — so an invalid pair there could neither be fixed nor
    // stop refusing the whole configuration, which then fell back to authored
    // content with ratings ON. They are judged again the moment ratings are
    // switched back on, when the rows are editable.
    const ratings = resolveCombatRatings(settings, bundle);
    const problems = [
        ...handRulesSettingsProblems(settings),
        ...(ratings.enabled ? combatRatingProblems(ratings) : []),
    ];
    const walk = (value, path = []) =>
    {
        if (!value || typeof value !== 'object')
        {
            return;
        }
        if (Array.isArray(value))
        {
            if (value.length === 2 && value.every(Number.isFinite) && value[0] > value[1])
            {
                problems.push(
                    `${path.join('.')} must keep its first value at or below its second value.`,
                );
            }
            value.forEach((child, index) => walk(child, [...path, String(index)]));
            return;
        }
        for (const [key, child] of Object.entries(value))
        {
            if (!ratings.enabled && path.length === 1 && key === 'combatRatings')
            {
                continue;
            }
            if (key.endsWith('Min'))
            {
                const maxKey = `${key.slice(0, -3)}Max`;
                if (
                    Number.isFinite(child) && Number.isFinite(value[maxKey])
                    && child > value[maxKey]
                )
                {
                    problems.push(
                        `${[...path, key].join('.')} must stay at or below ${
                            [...path, maxKey].join('.')
                        }.`,
                    );
                }
            }
            walk(child, [...path, key]);
        }
    };
    walk(configured.balance, ['balance']);
    // A STAT ROW'S MIN MAY NOT EXCEED ITS MAX. The row door refuses it when the
    // registries are built, so it is refused here first — at import and on the
    // row — rather than as a boot that falls back to authored content.
    const hand = configured.derivedStatRules?.rules?.handSize;
    if (
        hand
        && !(Number.isInteger(hand.min) && hand.min >= 1
            && (!Number.isFinite(hand.max) || hand.max >= 1))
    )
    {
        problems.push(
            `derivedStatRules.rules.handSize.min (${hand.min}) and max (${
                hand.max ?? 'none'
            }) must each be at least 1: a hand holds at least one card.`,
        );
    }
    for (const [id, row] of Object.entries(configured.derivedStatRules?.rules || {}))
    {
        if (Number.isFinite(row.min) && Number.isFinite(row.max) && row.min > row.max)
        {
            problems.push(
                `derivedStatRules.rules.${id}.min (${row.min}) must stay at or below derivedStatRules.rules.${id}.max (${row.max}).`,
            );
        }
    }
    return problems;
}

export function presentationConfig(settings = {})
{
    const values = { ...PRESENTATION_DEFAULTS };
    // Only a live row's key is read: the battlefield keys are retired, so a stored one never drives combat.
    for (
        const row of presentationModelRows().filter((r) =>
            LIVE_PRESENTATION_KEYS.includes(r.presentationKey)
        )
    )
    {
        if (!(row.key in settings))
        {
            continue;
        }
        const raw = settings[row.key];
        if (row.presentationKey === 'formationGroups')
        {
            values.formationGroups = JSON.stringify(formationGroups(raw));
        }
        else if (row.type === 'choice')
        {
            const normalized = row.legacyChoices?.[raw] ?? raw;
            if (row.choices.includes(normalized))
            {
                values[row.presentationKey] = normalized;
            }
        }
        else if (row.type === 'color')
        {
            if (typeof raw === 'string' && /^#[0-9a-f]{6}$/i.test(raw))
            {
                values[row.presentationKey] = raw;
            }
        }
        else if (typeof row.def === 'boolean')
        {
            values[row.presentationKey] = raw === true;
        }
        else
        {
            const number = Number(raw);
            if (Number.isFinite(number))
            {
                values[row.presentationKey] = Math.min(
                    row.max,
                    Math.max(row.min, row.integer ? Math.round(number) : number),
                );
            }
        }
    }
    {
        // formationGroups is retired (no row reads a stored value): always derived from the formation.
        values.formationGroups =
            suppliedFormationPositioning(`${values.formationColumns}x${values.formationRows}`)
                ?.formationGroups || '[]';
    }
    return values;
}

export function advancedConfigExport(settings = {}, build = {}, additionalKeys = [])
{
    return JSON.stringify(
        {
            schemaVersion: ADVANCED_CONFIG_SCHEMA_VERSION,
            game: 'Ashen Spire',
            build,
            overrides: advancedConfigSettings(settings, additionalKeys),
        },
        null,
        2,
    ) + '\n';
}

/**
 * A ROW'S FLOOR MOVED, AND HIS FILE PREDATES IT.
 *
 * `parseAdvancedConfigFile` is all-or-nothing on purpose: a file that half
 * applies is worse than one that does not. But two floors were raised while the
 * schema version stayed at 1 — the character's total points (the attribute
 * count → the kit floor) and each class's attribute cells (1 → the kit
 * minimum) — so values that imported last week now abort the entire file and
 * take every unrelated setting with them.
 *
 * Refusing the value is still right. This decides what refusing it COSTS:
 *   · the total is CLAMPED to the floor, because the class tables rescale to
 *     whatever total stands and a clamped total is a working one;
 *   · a class's attribute cells are SKIPPED AS A SET, because raising one cell
 *     to its kit floor would break the set's total and fail validation anyway —
 *     that class keeps its authored table, and every other class still imports.
 * Both say so by name in `warnings`, which the import door shows.
 */
function tolerateRaisedFloors(entries, rows, warnings)
{
    const skippedGroups = new Set();
    const kept = [];
    for (const [key, raw] of entries)
    {
        const row = rows.get(key);
        const floor = row?.raisedFloor;
        if (!floor || typeof raw !== 'number' || !Number.isFinite(raw) || raw >= row.min)
        {
            kept.push([key, raw]);
            continue;
        }
        if (floor.clamp)
        {
            warnings.push(
                `${row.label}: ${raw} is below the ${row.min} this version requires and was raised to ${row.min}. Everything else in the file was imported.`,
            );
            kept.push([key, row.min]);
        }
        else
        {
            skippedGroups.add(floor.group);
            warnings.push(
                `${row.label}: ${raw} is below the ${row.min} this class's starting kit asks for, so its attribute table was left as authored. Everything else in the file was imported.`,
            );
        }
    }
    // A skipped class is skipped WHOLE: one cell below its kit floor invalidates
    // the set's total, so leaving its siblings in would fail validation anyway.
    return kept.filter(([key]) => !skippedGroups.has(rows.get(key)?.floorGroup));
}

// THE RETIRED LEGACY SETTINGS GROUPS (cleanup row 3e). Core 2 reads none of the
// Progression, Combat, Stats, Recovery, Rewards, Shops, Equipment, World or
// (bar `playInDeckOrder`) Deck rows, and the Settings screen no longer draws
// them, so a file or sync profile exported while they existed still carries
// their keys. They are dropped with one named warning, never refused as
// unknown: only `gameConfig.prologue.*` and `gameConfig.presentation.*` are
// still settings.
const RETIRED_LEGACY_GROUP_KEYS =
    /^(settings\.)?(gameConfig\.(?!prologue\.|presentation\.(?:settings(?:Width|Height)Percent|showFormationGrid)$)|recovery\.(hp|stamina|mana)\.)/;
// THE RETIRED PLAIN-KEY ROWS (owner, 2026-11-20). Core 2 drew none of these rows, so nobody could
// change them; the value each one gave is now authored content (docs/SETTINGS-TIDY-PROPOSAL.md,
// "Removed settings"). A stored or imported key is dropped the same way, so the authored value
// applies. The readers that still take a settings bag (deck rules, victory pacing, swap cost) keep
// their authored fallbacks.
export const RetiredPlainSettingKeys = Object.freeze([
    'askToUpcastAfterTarget',
    'shrineMultiUse',
    'shopSell',
    'swapCostRule',
    'levelUpValue',
    'rewardLevelStatPoints',
    'rewardLevelCards',
    'victorySummaryMode',
    'victoryXpSeconds',
    'victoryReceiptSeconds',
    'victoryReceiptPauseMs',
    'victoryReceiptReadySeconds',
    'victoryReceiptFormulaTerms',
    'victoryReceiptVisibleRows',
    'deckEditing',
    'deckEditingWhere',
    'deckMinUnlimited',
    'deckMinSize',
    'deckMaxUnlimited',
    'deckMaxSize',
    'classSpellPowerCopies',
]);
const RETIRED_PLAIN_KEYS = new Set(RetiredPlainSettingKeys);
export const RETIRED_LEGACY_GROUPS_WARNING =
    'Progression, Combat, Stats, Recovery, Rewards, Shops, Deck, Equipment, World and Battlefield settings were retired: Core 2 takes its mechanics from the game profile. Those entries were skipped; everything else in the file was imported.';
/** isRetiredLegacySettingKey(key) → true for a stored key the retired legacy groups or rows left behind. */
// The per-kind grace refill rows (`graceRefill.<kind>`, under the removed Rewards tab) went the same
// way: the counts are the authored `balance.graceRefill` table.
const RETIRED_GRACE_REFILL_KEY = /^(settings\.)?graceRefill\.[^.]+$/;
export const isRetiredLegacySettingKey = (key) =>
    RETIRED_LEGACY_GROUP_KEYS.test(key) || RETIRED_GRACE_REFILL_KEY.test(String(key))
    || RETIRED_PLAIN_KEYS.has(String(key).replace(/^settings\./, ''));
/** retiredStoredSettingKeys(settings) → the stored keys the boot cleanup deletes (every retired legacy key). */
export const retiredStoredSettingKeys = (settings = {}) =>
    Object.keys(settings || {}).filter(isRetiredLegacySettingKey);
export function withoutRetiredLegacyGroups(entries, warnings)
{
    const kept = entries.filter(([key]) => !isRetiredLegacySettingKey(key));
    if (kept.length !== entries.length)
    {
        warnings.push(RETIRED_LEGACY_GROUPS_WARNING);
    }
    return kept;
}

export function parseAdvancedConfigFile(
    text,
    bundle,
    current = {},
    additionalRows = [],
    warnings = [],
    { dropRetiredLegacy = false } = {},
)
{
    if (typeof text !== 'string' || text.length > 1024 * 1024)
    {
        throw new Error('Choose a settings JSON file smaller than 1 MB.');
    }
    let file;
    try
    {
        file = JSON.parse(text);
    }
    catch
    {
        throw new Error('The file is not valid JSON.');
    }
    if (file?.kind === 'AshenSpire prologue art')
    {
        file = {
            schemaVersion: ADVANCED_CONFIG_SCHEMA_VERSION,
            game: 'Ashen Spire',
            overrides: prologuePresetOverrides(file),
        };
    }
    if (
        !file || file.game !== 'Ashen Spire'
        || file.schemaVersion !== ADVANCED_CONFIG_SCHEMA_VERSION
        || !file.overrides || typeof file.overrides !== 'object' || Array.isArray(file.overrides)
    )
    {
        throw new Error('Choose an Ashen Spire configuration exported by this version.');
    }
    // Dropped FIRST, before any migration reads the keys it would otherwise convert.
    if (dropRetiredLegacy)
    {
        file = {
            ...file,
            overrides: Object.fromEntries(
                withoutRetiredLegacyGroups(Object.entries(file.overrides), warnings),
            ),
        };
    }
    const rows = new Map(
        (dropRetiredLegacy ? liveAdvancedConfigRows(bundle) : advancedConfigRows(bundle)).map(
            row => [row.key, row],
        ),
    );
    // The combat-tools grid key has no Settings control but is still a live, importable key.
    for (
        const row of presentationModelRows().filter((r) =>
            r.presentationKey === 'showFormationGrid'
        )
    )
    {
        if (!rows.has(row.key))
        {
            rows.set(row.key, row);
            rows.set(`settings.${row.key}`, row);
        }
    }
    for (const row of additionalRows)
    {
        if (!['button', 'action'].includes(row.type))
        {
            rows.set(`settings.${row.key}`, row);
        }
    }
    const changes = {};
    // A file exported before ruleset 7 carries retired stat keys and per-item
    // rating plusses. They are dropped with a warning, never converted, and the
    // retired opening-hand limits go with them: all BEFORE the check below that
    // refuses an unknown key by aborting the whole file.
    const overrides = Object.fromEntries(
        withoutRetiredLegacyRows(
            withoutRetiredStatSettings(
                withoutRetiredOpeningHand(Object.entries(file.overrides), warnings),
                warnings,
            ),
            warnings,
        ),
    );
    // The retired Cinder multiplier is dropped by withoutSupersededLegacy below,
    // before an unknown key could refuse the file; said here, once. The retired
    // opening-hand limits and shared opening base/attribute (which have no row)
    // are dropped by withoutRetiredOpeningHand, before the same check.
    if (Object.keys(overrides).some((key) => LEGACY_CINDER_KEYS.includes(key)))
    {
        warnings.push(LEGACY_CINDER_WARNING);
    }
    const entries = withoutRetiredOpeningHand(
        withoutRetired(
            withoutSupersededLegacy(withRenderingQualityAsEffects(Object.entries(overrides))),
            warnings,
        ),
        warnings,
    );
    for (
        const [key, raw] of tolerateRaisedFloors(
            withoutRetiredRows(entries, rows, warnings),
            rows,
            warnings,
        )
    )
    {
        const row = rows.get(key);
        if (!row)
        {
            throw new Error(`Unknown setting: ${key}. Nothing was imported.`);
        }
        const value = row.type === 'choice' && Object.hasOwn(row.legacyChoices || {}, raw)
            ? row.legacyChoices[raw]
            : raw;
        let valid = false;
        if (row.type === 'choice')
        {
            valid = row.choices.includes(value);
        }
        else if (['color', 'colorSwatch'].includes(row.type))
        {
            valid = typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
        }
        else if (typeof row.def === 'boolean')
        {
            valid = typeof value === 'boolean';
        }
        else if (['number', 'range'].includes(row.type) || typeof row.def === 'number')
        {
            valid = typeof value === 'number' && Number.isFinite(value)
                && value >= (row.min ?? 0) && value <= (row.max ?? 100)
                && (!row.integer || Number.isInteger(value));
        }
        else if (typeof row.def === 'string')
        {
            valid = typeof value === 'string' && value.length <= (row.maxLength ?? 1000);
        }
        if (!valid)
        {
            throw new Error(`Invalid value for ${row.label || key}. Nothing was imported.`);
        }
        changes[row.key] = value;
    }
    const problems = advancedConfigProblems(bundle, { ...current, ...changes });
    if (problems.length)
    {
        throw new Error(`Nothing was imported. ${problems[0]}`);
    }
    return changes;
}
