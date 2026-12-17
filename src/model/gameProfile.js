import { MarchCards, MarchCardsKey, MarchRun } from './marches.js';
import { ProjectRetreatRuleFace } from './retreatRuleFaces.js';
import { DebugRecordOf } from './debugOverlay.js';
import { GateBlockBreakFace } from './blockBreakFace.js';
import { SubjectProfile, RawGameModule } from './profileSubject.js';
import { CardChargeRules, NumericStaminaCost, StaminaCostFields } from './chargedCost.js';
// Immutable per-run configuration snapshots. No mutable active-profile singleton.
import { gameProfileCatalog, gameProfileAuthors } from '../content/generated/gameProfiles.js';
import {
    resolveGameAuthor,
    freezeGameData,
    dataClone,
    GameConfigError,
} from '../../engine/kernel/gameConfig.js';
import { FastDataClone } from './gameDataClone.js';
import { MarkCanonicalVerifiedProfile, validateVerifiedProfile } from './verifiedProfiles.js';
import { SUPPORTED_CORE } from './retiredProfile.js';
import { coreEvasionCompatibleRuntime } from './coreEvasionCompatibility.js';
import {
    applyUpgradeSteps,
    upgradeCount,
    upgradeStepsOf,
    ApplyDrawbackSteps,
} from './cardUpgrade.js';
import { cardRank, rankedEffectsCapped } from './cardRank.js';
import { applyRamp, playsEverOf } from './cardRamp.js';
import { ProjectEnemyContent } from './enemyProjection.js';
import { ApplyEnemyHpOverrides } from './enemyHpOverride.js';
import { CardTraditionTags, SpellTraditionsActive } from './spellTraditions.js';
import { effectScales } from '../content/generated/effectScales.js';
import { WithoutLevelGrowth } from '../../engine/kernel/levelGrowth.js';
import { PerLevelGrowthEnabled } from './simpleCombatFlags.js';
import {
    ApplyFeatureReplacement,
    BuildActiveFeatureManifest,
    RECONCILE_STATUS,
    ReconcileCard,
    ReconcileContentBatch,
    SuggestFeatureReplacements,
} from './featureReconciler.js';
export { ApplyFeatureReplacement, BuildActiveFeatureManifest };
export { RECONCILE_STATUS, ReconcileContentBatch, SuggestFeatureReplacements };
export { GameConfigError };
const STAMINA_POOL = 'sp';
const MANA_POOL = 'mp';
// Catalog profiles are deterministic, so each id is resolved and digested once per process; later
// resolves return a fresh deep-frozen copy (callers rely on distinct snapshots) instead of re-hashing.
const resolvedById = new Map();
const resolveOnce = (key, make) =>
{
    const first = resolvedById.get(key);
    if (first)
    {
        return MarkCanonicalVerifiedProfile(freezeGameData(dataClone(first)));
    }
    const made = MarkCanonicalVerifiedProfile(freezeGameData(dataClone(make())));
    resolvedById.set(key, made);
    return made;
};
export function resolveGameProfile(idOrAuthor = 'default')
{
    if (typeof idOrAuthor === 'string')
    {
        if (Object.hasOwn(gameProfileCatalog.bundles, idOrAuthor))
        {
            return resolveOnce(
                'bundle:' + idOrAuthor,
                () =>
                    resolveGameAuthor(
                        { formatVersion: 1, core: idOrAuthor, modules: {} },
                        gameProfileCatalog,
                    ),
            );
        }
        if (!gameProfileAuthors[idOrAuthor])
        {
            throw new GameConfigError('$/profile', 'unknown profile ID');
        }
        return resolveOnce(
            'author:' + idOrAuthor,
            () => resolveGameAuthor(gameProfileAuthors[idOrAuthor], gameProfileCatalog),
        );
    }
    if (idOrAuthor?.hash)
    {
        return validateGameProfileSnapshot(idOrAuthor);
    }
    return resolveGameAuthor(idOrAuthor, gameProfileCatalog);
}
export function validateGameProfileSnapshot(profile)
{
    return validateVerifiedProfile(
        profile,
        coreEvasionCompatibleRuntime(profile, gameProfileCatalog.runtimeHash),
    );
}
const subjectProfile = SubjectProfile;
const EFFECTS_MODULE = 'effects';
const DISABLED_EFFECT_SCALES = Object.freeze([...effectScales.disabled]);
const neutralEffectsByRule = new WeakMap();
const NEUTRAL_SCALE = 1;
const SWITCHED_OFF_SCALE = 0;
// A disabled multiplier reads as 1 for every profile, saved snapshots included, without
// touching the hashed snapshot; an explicit 0 switches the factor off and stays 0.
function isScaledEffectKey(rule, key)
{
    const value = rule[key];
    return Number.isFinite(value) && value !== NEUTRAL_SCALE && value !== SWITCHED_OFF_SCALE;
}

function NeutralEffects(rule)
{
    if (!rule || typeof rule !== 'object')
    {
        return rule;
    }
    const cached = neutralEffectsByRule.get(rule);
    if (cached)
    {
        return cached;
    }
    const scaledKeys = DISABLED_EFFECT_SCALES.filter(key => isScaledEffectKey(rule, key));
    const neutralScales = Object.fromEntries(scaledKeys.map(key => [key, NEUTRAL_SCALE]));
    const neutralRule = scaledKeys.length
        ? Object.freeze({ ...rule, ...neutralScales })
        : rule;
    neutralEffectsByRule.set(rule, neutralRule);
    return neutralRule;
}
export function gameModule(subject, moduleId)
{
    const rule = RawGameModule(subject, moduleId);
    return moduleId === EFFECTS_MODULE
        ? NeutralEffects(rule)
        : rule;
}
/** The shipped default settings of a module, for reading a profile saved before a setting existed. */
export function GameModuleDefaults(moduleId)
{
    return gameProfileCatalog.modules?.[moduleId]?.defaults;
}
export function gameContent(subject, key)
{
    const profile = subjectProfile(subject);
    const value = profile?.content?.[key];
    if (key !== MarchCardsKey || (Array.isArray(subject?.deck) && !MarchRun(subject))) return value;
    return MarchCards(profile, value);
}
// The one "is this the Core game" predicate: a profile, or a run/registries carrying one, authored on the supported Core.
export function isCoreProfile(subject)
{
    return subjectProfile(subject)?.author?.core === SUPPORTED_CORE;
}
// `rampless` leaves a ramp unapplied: the registry copy of a card stays plain so resolveCard can ramp it with the instance's plays (SPEC §4.3).
export function projectGameCard(subject, idOrInstance, { rampless = false } = {})
{
    return projectGameCardCore(subject, idOrInstance, { rampless });
}
// Upgrade probes consume this fresh owned definition immediately. The same
// policy and strict dataClone run for every candidate; only public freezing
// is deferred, so no alternate formula or resource/rank policy can drift.
export function ProjectGameCardProbe(subject, idOrInstance)
{
    return projectGameCardCore(subject, idOrInstance, { probe: true });
}
function projectGameCardCore(subject, idOrInstance, { rampless = false, probe = false } = {})
{
    if (!gameModule(subject, 'cards') || gameModule(subject, 'cards').mode === 'legacy')
    {
        return null;
    }
    const id = typeof idOrInstance === 'string'
        ? idOrInstance
        : idOrInstance?.cardId || idOrInstance?.id;
    const def = DebugRecordOf(subject, 'cards', id)
        ?? gameContent(subject, 'cards')?.find(card => card.id === id);
    if (!def)
    {
        return null;
    }
    const pools = gameModule(subject, 'resources');
    const enabled = pools?.include || [];
    const variants = gameContent(subject, 'resourceVariants')?.[id];
    const variantKey = ['sp', 'mp'].filter(pool => enabled.includes(pool)).join(',') || 'none';
    const alternate = variants?.[variantKey];
    const chargeRules = CardChargeRules(subject?.registries ?? subject);
    const staminaPrice = NumericStaminaCost(def, 0, chargeRules);
    const paysDisabledSp = !enabled.includes(STAMINA_POOL) && staminaPrice > 0;
    const paysDisabledMp = !enabled.includes(MANA_POOL) && def.manaCost > 0;
    if (paysDisabledSp || paysDisabledMp)
    {
        if (!alternate)
        {
            throw new GameConfigError(
                `$/content/cards/${id}`,
                'missing authored disabled-resource variant',
            );
        }
    }
    let chosen = alternate
        ? { ...FastDataClone(def), ...FastDataClone(alternate) }
        : FastDataClone(def);
    chosen = ProjectRetreatRuleFace(
        chosen,
        subject?.gameProfile ? subject : { gameProfile: subjectProfile(subject) },
    );
    if (
        SpellTraditionsActive({ gameProfile: subject.gameProfile || subject })
        && chosen.tags?.includes('camp:spell')
    )
    {
        chosen.tags = [...new Set([...chosen.tags, ...CardTraditionTags(chosen)])];
    }
    // An upgraded copy applies def.upgrade once, over the base, exactly as Legacy resolveCard does (ability-grade cards excepted).
    const upgradedCopy = typeof idOrInstance === 'object' && upgradeCount(idOrInstance);
    if (upgradedCopy && !Array.isArray(chosen.gradeProfiles))
    {
        chosen = FastDataClone(
            applyUpgradeSteps(chosen, upgradeStepsOf(idOrInstance), chargeRules),
        );
    }
    else if (upgradedCopy)
    {
        // A ranked ability card keeps its grade numbers; only a drawback-removal step applies.
        chosen = FastDataClone(ApplyDrawbackSteps(chosen, upgradeStepsOf(idOrInstance)));
    }
    // An authored upgrade cost must still honor disabled resource pools (SP / MP off).
    if (upgradedCopy)
    {
        if (!enabled.includes(STAMINA_POOL))
        {
            for (const field of StaminaCostFields(chargeRules))
            {
                if (chosen[field] !== undefined)
                {
                    chosen[field] = 0;
                }
            }
        }
        if (!enabled.includes(MANA_POOL) && chosen.manaCost !== undefined)
        {
            chosen.manaCost = 0;
        }
    }
    // Card ranks (SPEC 13.4o) when the profile turns them on: each rank past 1 adds 1 to the primary number, as Legacy's resolveCard does.
    if (
        typeof idOrInstance === 'object' && gameModule(subject, 'progression')?.cardRanks === true
        && !Array.isArray(chosen.gradeProfiles) && cardRank(idOrInstance) > 1
    )
    {
        chosen = {
            ...chosen,
            effects: rankedEffectsCapped(chosen, cardRank(idOrInstance) - 1),
            rank: cardRank(idOrInstance),
        };
    }
    if (typeof idOrInstance === 'object' && idOrInstance?.rarityOverride)
    {
        chosen = { ...chosen, rarity: idOrInstance.rarityOverride };
    }
    // Ramp lands last, after upgrade and rank growth, so the amount it wraps is still a plain number (SPEC §4.3).
    if (chosen.ramp && !rampless)
    {
        chosen = applyRamp(
            chosen,
            chosen.ramp.scope === 'run' ? playsEverOf(idOrInstance) : 0,
            (chosen.tags || []).filter(tag => !tag.startsWith('classification.')),
        );
    }
    chosen.kindIds = ['classification.' + chosen.type];
    chosen.resourceCosts = {
        sp: NumericStaminaCost(chosen, 0, chargeRules),
        mp: chosen.manaCost || 0,
    };
    const faceContext = subject?.gameProfile
        ? subject
        : { gameProfile: subjectProfile(subject) };
    chosen = GateBlockBreakFace(chosen, faceContext);
    return probe ? chosen : freezeGameData(chosen);
}
function cloneLegacy(value, seen = new Map())
{
    if (!value || typeof value !== 'object')
    {
        return value;
    }
    if (seen.has(value))
    {
        return seen.get(value);
    }
    const out = Array.isArray(value)
        ? []
        : value instanceof Map
        ? new Map()
        : value instanceof Set
        ? new Set()
        : {};
    seen.set(value, out);
    if (value instanceof Map)
    {
        for (const [key, item] of value)
        {
            out.set(key, cloneLegacy(item, seen));
        }
    }
    else if (value instanceof Set)
    {
        for (const item of value)
        {
            out.add(cloneLegacy(item, seen));
        }
    }
    else
    {
        for (const [key, item] of Object.entries(value))
        {
            out[key] = cloneLegacy(item, seen);
        }
    }
    return out;
}
// Core weapon arts (owner 2026-11-01) are the legacy default-art cards. A configured profile that
// disables a resource pool refuses any card that still costs it (profileCardCosts), so the arts get
// the same rule every Core variant has: a disabled pool's cost is 0. Pools that are on are untouched.
function projectWeaponArtResources(bundle, profile)
{
    if (
        gameModule(profile, 'equipment')?.weaponArts !== true
        || gameModule(profile, 'cards')?.mode !== 'configured'
    )
    {
        return;
    }
    const pools = gameModule(profile, 'resources')?.include || [],
        sp = pools.includes('sp'),
        mp = pools.includes('mp');
    if (sp && mp)
    {
        return;
    }
    const ids = new Set(
        (bundle.equipment?.armaments || []).flatMap(
            piece => [
                ...(piece.weaponCardPackage?.weaponArtDefaults || []),
                ...(piece.weaponCardPackage?.learnableArts || []),
            ],
        ),
    );
    const zero = def =>
    {
        const out = { ...def };
        const freeFields = sp
            ? []
            : StaminaCostFields(CardChargeRules(bundle)).filter((field) =>
                out[field] !== undefined
            );
        freeFields.forEach((field) =>
        {
            out[field] = 0;
        });
        if (!mp && out.manaCost !== undefined)
        {
            out.manaCost = 0;
        }
        return out;
    };
    bundle.cards = (bundle.cards || []).map(def =>
    {
        if (!ids.has(def.id))
        {
            return def;
        }
        // 'fixed' keeps the derived action cost (src/model/actionCosts.js) from re-pricing a pool that is off.
        const out = { ...zero(def), costRule: 'fixed' };
        // An ability-grade art (a Riposte, a Frost Nova) takes its price from its grade row, not the card.
        if (Array.isArray(def.gradeProfiles))
        {
            out.gradeProfiles = def.gradeProfiles.map(row => ({
                ...row,
                ...(sp ? {} : { actionCost: 0 }),
                ...(mp ? {} : { manaCost: 0 }),
            }));
        }
        if (def.legacyFace && typeof def.legacyFace === 'object')
        {
            out.legacyFace = zero(def.legacyFace);
        }
        if (def.upgrade && typeof def.upgrade === 'object')
        {
            out.upgrade = zero(def.upgrade);
        }
        return out;
    });
}
// Item signatures (SPEC "The gear vocabulary", owner 2026-11-19). A profile-owned content.gear row may carry `signatureMods`; when the
// array is PRESENT (an empty one included) it replaces the matched piece's authored raw mods, and when it is absent the piece is untouched.
// The type / armour-group base is not here: GearPieceMods adds it on top of whatever `mods` the piece holds, so it still applies unchanged.
// Projecting the registry piece itself, once, is what makes stat pools (runMods), card rules and turn grants (GearSummary) and the
// equipment help text read one and the same piece; a per-reader override would be three facts that could disagree.
// Gated on typeEffectsVersion 1 as well as on presence: a saved profile without the type pass keeps its original item modifiers (SPEC,
// the `typeEffectsVersion` opt-in paragraph), and a signature without the type pass would strip the raw mods while the gear vocabulary that
// replaces them (turnGrant and the rest) stays switched off. Existing saves never carry the key, so presence alone already pins them.
// `bundle` is the caller's private clone (cloneLegacy) and every replaced piece is a new object, so neither the base content nor the
// frozen profile snapshot is written to.
function projectLevelGrowth(bundle, profile)
{
    if (PerLevelGrowthEnabled(profile))
    {
        return;
    }
    bundle.derivedStatRules = WithoutLevelGrowth(bundle.derivedStatRules);
    if (bundle.balance?.levels)
    {
        bundle.balance = {
            ...bundle.balance,
            levels: WithoutLevelGrowth(bundle.balance.levels),
        };
    }
}

function projectGearSignatures(bundle, profile)
{
    if (gameModule(profile, 'gear')?.typeEffectsVersion !== 1 || !bundle.equipment)
    {
        return;
    }
    const rows = (gameContent(profile, 'gear') || []).filter(row =>
        Array.isArray(row.signatureMods)
    );
    if (!rows.length)
    {
        return;
    }
    const signatureOf = piece =>
        rows.find(row =>
            (row.source?.id || row.id) === piece.id
            && (row.kind === 'armor') === (piece.kind === 'armor')
            && (piece.kind !== 'armor' || !row.classes || row.classes.includes(piece.classId))
        );
    for (const key of ['armaments', 'armour'])
    {
        bundle.equipment[key] = (bundle.equipment[key] || []).map(piece =>
        {
            const row = signatureOf(piece);
            return row ? { ...piece, mods: [...row.signatureMods] } : piece;
        });
    }
}
/** @param {string | object} [profileOrAuthor] */
// A passive class card is held, never dealt or offered, so the class keeps it off its deck
// and pool; any other special card is the class's signature.
function specialCardFields(def, row)
{
  if (row.specialCardPassive === true) return { specialCardPassive: row.specialCardId };
  return {
    cardPool: [...new Set([...(def.cardPool || []), row.specialCardId])],
    startingSignatureCard: row.specialCardId,
  };
}

/**
 * The content bundle with a game profile applied.
 * @param {object} baseBundle The authored content bundle.
 * @param {string | object} [profileOrAuthor] A profile id, author or resolved profile.
 * @returns {object} A new content bundle.
 */
export function applyGameProfileToContent(baseBundle, profileOrAuthor = 'default')
{
    const profile = resolveGameProfile(profileOrAuthor), bundle = cloneLegacy(baseBundle);
    bundle.cards = (bundle.cards || []).map(def =>
        ProjectRetreatRuleFace(def, { gameProfile: profile })
    );
    if (profile.foundation.mode === 'legacy')
    {
        return bundle;
    }
    if (gameModule(profile, 'cards')?.mode === 'configured')
    {
        const additions = gameContent(profile, 'cards').map(def =>
            projectGameCard(profile, def.id, { rampless: true })
        );
        // Existing registry schemas use tags through the tagging relation table.
        const raw = additions.map(({ tags, resourceCosts, kindIds, combatEffectsTiming, allowedClasses, powerDuration, ...def }) =>
        {
            const hasDamage = [...(def.effects || []), ...(def.upgrade?.effects || [])].some(
                effect => effect.op === 'damage',
            );
            return hasDamage && def.exposureBuildupPerHit === undefined
                ? { ...def, exposureBuildupPerHit: 0 }
                : def;
        });
        bundle.cards = [
            ...(bundle.cards || []).filter(def => !raw.some(row => row.id === def.id)),
            ...raw,
        ];
        bundle.equipment = {
            ...bundle.equipment,
            cardExposure: [
                ...(bundle.equipment?.cardExposure || []).filter(row =>
                    !raw.some(def => def.id === row.cardId)
                ),
                ...raw.filter(def =>
                    [...(def.effects || []), ...(def.upgrade?.effects || [])].some(effect =>
                        effect.op === 'damage'
                    )
                ).map(def => ({
                    cardId: def.id,
                    damageSchool: def.damageSchool,
                    exposureBuildupPerHit: def.exposureBuildupPerHit,
                })),
            ],
        };
        bundle.tagging = [
            ...(bundle.tagging || []).filter(row =>
                row.family !== 'card' || !raw.some(def => def.id === row.objectId)
            ),
            ...additions.flatMap(def =>
                (def.tags || []).map(tagId => ({ family: 'card', objectId: def.id, tagId }))
            ),
        ];
    }
    projectLevelGrowth(bundle, profile);
    projectWeaponArtResources(bundle, profile);
    projectGearSignatures(bundle, profile);
    if (gameModule(profile, 'class-selection'))
    {
        bundle.classes = (bundle.classes || []).map(def =>
        {
            const row = gameContent(profile, 'classes').find(item => item.id === def.id);
            if (!row)
            {
                return def;
            }
            return {
                ...def,
                maxHp: row.maxHp,
                ...(row.description === undefined ? {} : { description: row.description }),
                ...(gameModule(profile, 'cards')?.mode === 'configured'
                    ? specialCardFields(def, row)
                    : {}),
            };
        });
    }
    if (gameModule(profile, 'equipment')?.requirementsPolicy === 'none' && bundle.equipment)
    {
        // These six-point profiles deliberately omit the legacy attribute gates.
        // Strip both executable piece requirements and their authored table so
        // validation, equipment UI and mutation receipts see the same policy.
        bundle.equipment.equipmentRequirements = [];
        for (const key of ['armaments', 'armour'])
        {
            bundle.equipment[key] = (bundle.equipment[key] || []).map(piece => ({
                ...piece,
                requirements: { attributes: {} },
            }));
        }
    }
    if (Array.isArray(bundle.resources))
    {
        const pools = gameModule(profile, 'resources')?.include || [],
            defenses = gameModule(profile, 'defenses')?.include || [];
        bundle.resources = bundle.resources.filter(row =>
        {
            const id = row.source || row.id;
            if (['hp', 'health'].includes(id))
            {
                return true;
            }
            if (['mana', 'mp'].includes(id))
            {
                return pools.includes('mp');
            }
            if (['stamina', 'sp', 'energy', 'actions'].includes(id))
            {
                return pools.includes(id === 'energy' || id === 'actions' ? 'actions' : 'sp');
            }
            if (['poise', 'ward', 'block', 'barrier'].includes(id))
            {
                return defenses.includes(id);
            }
            return true;
        });
    }
    if (Array.isArray(bundle.enemies))
    {
        // The runtime enemy registry compiles the shared act enemy lists; each profile's
        // own pack pins the starting poiseMax it plays with (Core 2 halved, Core 1 kept).
        const pinned = new Map(
            (gameContent(profile, 'enemies') || []).filter(row => Number.isInteger(row.poiseMax))
                .map(row => [row.id, row.poiseMax]),
        );
        bundle.enemies = bundle.enemies.map(def =>
            pinned.has(def.id) && Number.isInteger(def.poiseMax)
                ? { ...def, poiseMax: pinned.get(def.id) }
                : def
        );
        // An authored HP override pins the rolled range, so each enemy still draws once on 'enemyHP'.
        bundle.enemies = ApplyEnemyHpOverrides(bundle.enemies, gameContent(profile, 'enemies'));
    }
    // A profile pins the enemy roster it was authored with. A run stamped with an older profile never meets an encounter that fields an
    // enemy its pack does not carry: that enemy would have no stamina pool, stats or moves under the profile's rules (the Codex roster,
    // 2026-11-18, is the first addition to meet an older pinned profile).
    const pinnedRoster = new Set((gameContent(profile, 'enemies') || []).map(row => row.id));
    if (pinnedRoster.size)
    {
        if (Array.isArray(bundle.enemies))
        {
            bundle.enemies = bundle.enemies.filter(def => pinnedRoster.has(def.id));
        }
        if (Array.isArray(bundle.enemyMoves))
        {
            bundle.enemyMoves = bundle.enemyMoves.filter(row => pinnedRoster.has(row.enemyId));
        }
        if (Array.isArray(bundle.encounters))
        {
            bundle.encounters = bundle.encounters.filter(row =>
                !Array.isArray(row.enemies) || row.enemies.every(id => pinnedRoster.has(id))
            );
        }
        // Rows tagging what was dropped would tag nothing, which the registry refuses.
        const allEnemies = new Set((baseBundle.enemies || []).map(def => def.id)),
            keptEncounters = new Set((bundle.encounters || []).map(row => row.id));
        const allEncounters = new Set((baseBundle.encounters || []).map(row => row.id));
        if (Array.isArray(bundle.tagging))
        {
            bundle.tagging = bundle.tagging.filter(row =>
                !((row.family === 'enemy' && allEnemies.has(row.objectId)
                    && !pinnedRoster.has(row.objectId))
                    || (row.family === 'enemyMove' && allEnemies.has(row.scope)
                        && !pinnedRoster.has(row.scope))
                    || (row.family === 'encounter' && allEncounters.has(row.objectId)
                        && !keptEncounters.has(row.objectId)))
            );
        }
    }
    if (gameModule(profile, 'effects')?.fixCoreVersion === 1)
    {
        ProjectEnemyContent(bundle, profile.content, baseBundle, cloneLegacy);
    }
    if (SpellTraditionsActive({ gameProfile: profile }))
    {
        // Base-library and enemy-projected cards also use the canonical tag join.
        // Derive their membership from authored school identity, in the same way
        // as profile cards, rather than leaving their visible icons unregistered.
        const tagsByCard = new Map();
        for (const row of bundle.tagging || [])
        {
            if (row.family === 'card')
            {
                if (!tagsByCard.has(row.objectId))
                {
                    tagsByCard.set(row.objectId, []);
                }
                tagsByCard.get(row.objectId).push(row.tagId);
            }
        }
        for (const card of bundle.cards || [])
        {
            const tags = tagsByCard.get(card.id) || [];
            if (!tags.includes('camp:spell'))
            {
                continue;
            }
            for (const tagId of CardTraditionTags({ ...card, tags }))
            {
                if (!tags.includes(tagId))
                {
                    bundle.tagging.push({ family: 'card', objectId: card.id, tagId });
                }
            }
        }
    }
    return bundle;
}
function wrapCardsForManifest(cardRegistry, manifest)
{
    if (!cardRegistry || !manifest)
    {
        return cardRegistry;
    }
    const rawRegistry = cardRegistry._rawCards || cardRegistry;
    const cache = new Map();
    let cachedAll = null;
    const resolve = (id) =>
    {
        if (cache.has(id))
        {
            return cache.get(id);
        }
        const raw = rawRegistry.get(id);
        const rec = ReconcileCard(raw, manifest);
        const entry = {
            def: rec.changed ? freezeGameData(rec.card) : raw,
            operational: rec.status !== RECONCILE_STATUS.nonOperational,
        };
        cache.set(id, entry);
        return entry;
    };
    return Object.freeze({
        _rawCards: rawRegistry,
        type: rawRegistry.type,
        get size()
        {
            return rawRegistry.size;
        },
        Replace: (def) =>
        {
            rawRegistry.Replace(def);
            cache.delete(def.id);
            cachedAll = null;
            return resolve(def.id).def;
        },
        has: (id) => rawRegistry.has(id),
        ids: () => rawRegistry.ids(),
        get: (id) => resolve(id).def,
        all: () =>
        {
            if (!cachedAll)
            {
                cachedAll = Object.freeze(rawRegistry.ids().map((id) => resolve(id).def));
            }
            return cachedAll;
        },
        isOperational: (id) => rawRegistry.has(id) && resolve(id).operational,
    });
}

export function bindGameProfileRegistries(registries, profile)
{
    const gameProfile = resolveGameProfile(profile);
    const activeFeatureManifest = BuildActiveFeatureManifest({
        systemModules: gameProfile.modules,
        includeProfileSwitches: false,
        actions: registries?.ruleActions,
        attributes: registries?.attributes?.all?.(),
        statuses: registries?.statuses?.all?.(),
        keywords: registries?.keywords?.all?.(),
        stances: registries?.stances?.all?.(),
    });
    const cards = wrapCardsForManifest(registries?.cards, activeFeatureManifest);
    return Object.freeze({
        ...registries,
        cards,
        activeFeatureManifest,
        gameProfile,
    });
}
