// Studio card definitions: reference contexts, card faces, play style, schools, targets and scores.
import { createRunState } from '../../../src/model/state.js';
import {
    CreateRng,
    CreateRunCombat,
    Dispatch,
} from '../engineAdapter.js';
import {
    CardKind,
    CardCategories,
    ScoreCard,
    CombatPower,
    RankOf,
    CardName,
    ApplyScoringOverride,
} from '../../../src/model/combatPower.js';
import { CardDefinitionToScoreFace } from '../../../src/model/cardUpgradeCp.js';
import { balance } from '../../../src/content/balance.js';
import { state } from './studioState.js';
import { CardTypeRows } from './liveCardTypes.js';
import {
    SafeNum,
    studioCardOverrides,
    studioRegistries,
    UNLOCK_META,
} from './studioCore.js';
import { NamingScoring } from './naming.js';
import { ProjectEditedCard } from './cardText.js';
import {
    NormalizeStudioCosts,
    StudioLiveCard,
} from './chargedCosts.js';
import {
    CLASS_IDS,
    DEFAULT_CLASS_ID,
    DEFAULT_ENEMY_ID,
    SPELL_CLASS_ID,
} from './contentIds.js';
import { TextGroup } from './kit/text.js';
import { HybridMagicShare } from './scoringRules.js';
import modelConfig from './cardModel.json' with { type: 'json' };

export const REF_CLASSES = CLASS_IDS;
const SPELL_REFERENCE_CLASS = SPELL_CLASS_ID;
const MARTIAL_REFERENCE_CLASS = DEFAULT_CLASS_ID;
// The reference run, enemy and resources every card is measured under.
const ReferenceCombat = Object.freeze({
    ...modelConfig.referenceCombat,
    enemyId: DEFAULT_ENEMY_ID,
});
const SET_REACTIONS_ACTION = modelConfig.setReactionsAction;
const PHYSICAL_SCHOOL = modelConfig.schools.physical;
const MAGIC_SCHOOL = modelConfig.schools.magic;
const SPELL_CAMP = modelConfig.schools.spellCamp;
const SPELL_CAMP_TAG = modelConfig.tags.spellCamp;
const PHYSICAL_CAMP_TAG = modelConfig.tags.physicalCamp;
const SPELL_SOURCE_TAG = modelConfig.tags.spellSource;
const CASTING_MANEUVER_TAG = modelConfig.tags.castingManeuver;
const CAMP_TAG_PREFIX = modelConfig.tags.campPrefix;
const MANEUVER_TAG_PREFIX = modelConfig.tags.maneuverPrefix;
const CLASSIFICATION_TAG_PREFIX = modelConfig.tags.classificationPrefix;
const DAMAGE_OP = modelConfig.ops.damage;
const APPLY_STATUS_OP = modelConfig.ops.applyStatus;
const TARGETED_EFFECT_OPS = Object.freeze(modelConfig.ops.targeted);
const KIND_BY_TYPE = Object.freeze(modelConfig.kindByType);
const DEFAULT_KIND = KIND_BY_TYPE.attack;
const ATTACK_ICON = modelConfig.icons.attack;
const SKILL_ICON = modelConfig.icons.skill;
const ATTACK_ICON_TYPES = Object.freeze(modelConfig.icons.attackTypes);
export const LIVE_ID_PREFIX = modelConfig.liveIdPrefix;
// The studio's Card Type is the play style: the type plus the maneuver tag combatProfileFor reads.
// Martial is the physical camp, Magic the spell camp.
// Every Card Type is a row of balance.cardTypes (games/ashenspire/content/settings/cards.json#balanceCardTypes).
export { CardTypeRows };
// The scoring categories the types are read as, in first-seen order.
export const CARD_KINDS = Object.freeze([...new Set(balance.cardTypes.types.map(row => row.scoringKind))]);
const AUTO_BASE_TYPE = modelConfig.types.auto;
const ATTACK_TYPE = modelConfig.types.attack;
const SKILL_TYPE = modelConfig.types.skill;
const SPELL_KIND = modelConfig.types.spell;
const PLAIN_BASE_TYPES = Object.freeze(modelConfig.types.plain);
export const SCHOOL_CATEGORIES = Object.freeze(modelConfig.schoolCategories);
// Maneuvers outside the Card Type list; an Attack pick keeps them.
const KEPT_ATTACK_MANEUVERS = Object.freeze(modelConfig.keptAttackManeuvers);
// Each target and the tags that mark it, tested in this order; the single enemy is the default.
const TargetTags = Object.freeze(modelConfig.targets.tagsByTarget);
const DEFAULT_TARGET = modelConfig.targets.default;
const SELF_TARGET = modelConfig.targets.self;
const DefaultTargetByType = Object.freeze(modelConfig.targets.defaultByType);
const OpDefaultTargets = Object.freeze(modelConfig.targets.opDefaults);
const KNOWN_TARGETS = Object.freeze([
    modelConfig.targets.default,
    ...Object.keys(modelConfig.targets.tagsByTarget),
]);
const SINGLE_TARGET_TAGS = Object.freeze(modelConfig.targets.singleTags);
const TARGETING_TAG_PREFIXES = Object.freeze(modelConfig.targets.prefixes);
const ACT_TIER_PREFIX = modelConfig.actTierPrefix;
const actText = TextGroup(modelConfig.actTextGroup);
const refContexts = new Map();

/** Clears cached reference runs so live Game rules edits reach card faces and scoring. */
export function ResetRefContexts()
{
    refContexts.clear();
}

function tagsOf(def)
{
    return def.tags || [];
}

function hasDamageEffect(def)
{
    return (def.effects || []).some(effect => effect.op === DAMAGE_OP);
}

function isSpellDefinition(def)
{
    const magicSchool = def.damageSchool && def.damageSchool !== PHYSICAL_SCHOOL;
    return tagsOf(def).includes(SPELL_CAMP_TAG) || magicSchool;
}

function referenceClassFor(def)
{
    if (REF_CLASSES.includes(def.class))
    {
        return def.class;
    }
    return isSpellDefinition(def)
        ? SPELL_REFERENCE_CLASS
        : MARTIAL_REFERENCE_CLASS;
}

function prepareReferenceEnemy(enemy)
{
    enemy.actorIntentRevealed = true;
    enemy.weaknesses = [];
    enemy.hp = enemy.maxHp = ReferenceCombat.enemyHp;
    enemy.ratings = {
        ...enemy.ratings,
        poise: ReferenceCombat.enemyPoise,
    };
    enemy.persistentPoise = {
        value: ReferenceCombat.enemyPoise,
        max: ReferenceCombat.enemyPoise,
    };
}

function createReferenceRun(classId)
{
    return createRunState({
        registries: studioRegistries,
        classId,
        seed: ReferenceCombat.seed,
        profileMeta: UNLOCK_META,
        ignoreClassLocks: true,
    });
}

// A class the registry lacks is measured as the first class that can start a run.
function createOpenReferenceRun(wantedClass)
{
    const candidates = [wantedClass, ...studioRegistries.classes.ids()];
    let lastError = null;
    for (const classId of candidates)
    {
        try
        {
            return {
                classId,
                run: createReferenceRun(classId),
            };
        }
        catch (error)
        {
            lastError = error;
        }
    }
    throw lastError;
}

// No class could start a run (a project class with no starting kit, say): cards are still drawn,
// from the profile alone, and carry no measured values.
function unavailableReferenceContext()
{
    return {
        cls: null,
        unavailable: true,
        run: {
            gameProfile: studioRegistries.gameProfile,
            relics: [],
        },
        combat: null,
        enemy: null,
    };
}

function createReferenceContext(wantedClass)
{
    try
    {
        return createMeasuredContext(wantedClass);
    }
    catch (error)
    {
        console.error(wantedClass, error);
        return unavailableReferenceContext();
    }
}

function createMeasuredContext(wantedClass)
{
    const { classId: referenceClass, run } = createOpenReferenceRun(wantedClass);
    run.relics = [];
    const combat = CreateRunCombat({
        registries: studioRegistries,
        run,
        rng: CreateRng(ReferenceCombat.seed),
        enemyIds: [ReferenceCombat.enemyId],
    });
    Dispatch(combat, {
        type: SET_REACTIONS_ACTION,
        enabled: false,
    });
    const enemy = combat.enemies[0];
    prepareReferenceEnemy(enemy);
    Object.assign(combat.player, ReferenceCombat.playerResources);
    return {
        cls: referenceClass,
        run,
        combat,
        enemy,
    };
}

function normalizeSchool(def)
{
    const isSpell = def.tags.includes(SPELL_CAMP_TAG);
    const physicalOrUnset = !def.damageSchool || def.damageSchool === PHYSICAL_SCHOOL;
    if (isSpell && physicalOrUnset)
    {
        def.damageSchool = MAGIC_SCHOOL;
        return;
    }
    if (!isSpell && !(def.magicShare > 0))
    {
        def.damageSchool = PHYSICAL_SCHOOL;
    }
}

function typeRow(kind)
{
    return CardTypeRows().find(row => row.id === kind);
}

function typeForKind(def, kind)
{
    const baseType = typeRow(kind)?.baseType ?? AUTO_BASE_TYPE;
    if (baseType !== AUTO_BASE_TYPE)
    {
        return baseType;
    }
    return hasDamageEffect(def)
        ? ATTACK_TYPE
        : SKILL_TYPE;
}

function maneuverForKind(def, kind)
{
    const keptManeuver = kind === ATTACK_TYPE
        ? tagsOf(def).find(tag => KEPT_ATTACK_MANEUVERS.includes(tag))
        : null;
    return keptManeuver
        ? keptManeuver.slice(MANEUVER_TAG_PREFIX.length)
        : typeRow(kind)?.maneuver;
}

function isKindTag(tag)
{
    return tag.startsWith(MANEUVER_TAG_PREFIX)
        || tag === SPELL_SOURCE_TAG
        || tag.startsWith(CLASSIFICATION_TAG_PREFIX);
}

// Leaving Spell for a martial play style makes the card Martial; Power, Curse and Status keep it.
function syncSchoolsToKind(def, kind)
{
    if (kind === SPELL_KIND)
    {
        SetCardSchools(def, {
            martial: false,
            magic: true,
        });
        return;
    }
    const schools = CardSchoolsOf(def);
    if (!PLAIN_BASE_TYPES.includes(typeRow(kind)?.baseType) && schools.magic && !schools.martial)
    {
        SetCardSchools(def, {
            martial: true,
            magic: false,
        });
    }
}

function applySchoolDamage(
    def,
    spellOnly,
    magic,
)
{
    if (spellOnly)
    {
        const magicSchool = def.damageSchool && def.damageSchool !== PHYSICAL_SCHOOL;
        def.damageSchool = magicSchool
            ? def.damageSchool
            : MAGIC_SCHOOL;
        return;
    }
    if (!magic && def.damageSchool && def.damageSchool !== PHYSICAL_SCHOOL)
    {
        def.damageSchool = PHYSICAL_SCHOOL;
    }
}

function applyMagicShare(
    def,
    martial,
    magic,
)
{
    if (!(magic && martial))
    {
        delete def.magicShare;
        return;
    }
    const share = SafeNum(def.magicShare, 0);
    def.magicShare = share > 0 && def.magicShare < 1
        ? def.magicShare
        : HybridMagicShare();
}

// A spell plays by casting; leaving Magic drops casting back to a plain attack or skill.
function syncCastingToSchools(def, spellOnly)
{
    const casting = def.tags.includes(CASTING_MANEUVER_TAG);
    if (spellOnly && !casting && !PLAIN_BASE_TYPES.includes(def.type))
    {
        SetCardKind(def, SPELL_KIND);
        return;
    }
    if (!spellOnly && casting)
    {
        SetCardKind(
            def,
            hasDamageEffect(def)
                ? ATTACK_TYPE
                : SKILL_TYPE,
        );
    }
}

function isTargetingTag(tag)
{
    return TARGETING_TAG_PREFIXES.some(prefix => tag.startsWith(prefix));
}

function targetTagsFor(target)
{
    return Object.hasOwn(TargetTags, target)
        ? TargetTags[target]
        : SINGLE_TARGET_TAGS;
}

function isTargetedEffect(effect)
{
    return TARGETED_EFFECT_OPS.includes(effect.op)
        || (effect.op === APPLY_STATUS_OP && targetOfEffect(effect) !== SELF_TARGET);
}

function mergedOverride(def, scoringRef)
{
    const tableOverride = scoringRef.overrides?.[def.id];
    const cardOverride = def.scoringOverride;
    if (!tableOverride && !cardOverride)
    {
        return null;
    }
    return {
        ...(tableOverride || {}),
        ...(cardOverride || {}),
    };
}

// One reference run and combat per class; scoring measures each card's in-play values here.
export function RefContextFor(def)
{
    // Card faces are drawn under the same run, so a card reads as its class would see it.
    const referenceClass = referenceClassFor(def);
    if (!refContexts.has(referenceClass))
    {
        refContexts.set(referenceClass, createReferenceContext(referenceClass));
    }
    return refContexts.get(referenceClass);
}

export function SafeCardName(face, scoringRef)
{
    return CardName(
        face,
        0,
        NamingScoring(scoringRef),
    );
}

export function NormalizeStudioCard(def)
{
    if (!def || Object.isFrozen(def))
    {
        return def;
    }
    const kind = KIND_BY_TYPE[def.type] || DEFAULT_KIND;
    def.tags = Array.isArray(def.tags)
        ? def.tags.filter(tag => !tag.startsWith(CLASSIFICATION_TAG_PREFIX))
        : [];
    def.tags.push(kind);
    def.kindIds = [kind];
    const defaultIcon = ATTACK_ICON_TYPES.includes(def.type)
        ? ATTACK_ICON
        : SKILL_ICON;
    def.icon = def.icon || defaultIcon;
    normalizeSchool(def);
    NormalizeStudioCosts(def);
    def.effects = Array.isArray(def.effects)
        ? def.effects
        : [];
    def.keywords = Array.isArray(def.keywords)
        ? def.keywords
        : [];
    return def;
}

// The id previewCard, dispatch and renderCard read: edited and custom cards get a live copy.
export function LiveCardIdFor(def)
{
    NormalizeStudioCard(def);
    if (!def._edited && !def._custom)
    {
        studioCardOverrides.set(def.id, def);
        return def.id;
    }
    const liveId = `${LIVE_ID_PREFIX}${def.id}`;
    // The live copy is projected the way the game projects the shipped card.
    // So previewCard prices it with the same rules instead of charging spell costs twice.
    const liveDef = {
        ...structuredClone(StudioLiveCard(ProjectEditedCard(def), def)),
        id: liveId,
    };
    studioCardOverrides.set(def.id, def);
    studioCardOverrides.set(liveId, liveDef);
    return liveId;
}

export function CardDefToFace(def, scoringRef)
{
    return CardDefinitionToScoreFace(def, {
        scoring: scoringRef,
        registries: studioRegistries,
        rules: RefContextFor(def).run,
    });
}

// The same play style ScoreCard scores (CardKind), so the studio and the shipped table agree.
export function CardKindOf(def)
{
    return CardKind(def);
}

// The Card Type picker's choice: the type stored on the card, else the type its tags read as
// (an Attack carrying the smash maneuver reads as Smash, as it always printed).
export function PickerKindOf(def)
{
    if (typeRow(def.cardType))
    {
        return def.cardType;
    }
    const kind = CardKind(def);
    const tags = tagsOf(def);
    const tagged = CardTypeRows().find(row =>
        row.scoringKind === kind
        && row.maneuver
        && row.id !== kind
        && tags.includes(`${MANEUVER_TAG_PREFIX}${row.maneuver}`));
    return tagged?.id ?? kind;
}

/** The Card Type's name as the picker shows it (Defend, Smash), else the base type's name. */
export function CardTypeNameOf(def)
{
    const row = typeRow(PickerKindOf(def));
    return row?.name ?? String(def.type || '');
}

function applyKindTags(def, kind)
{
    const keptTags = tagsOf(def).filter(tag => !isKindTag(tag));
    const maneuver = maneuverForKind(def, kind);
    def.type = typeForKind(def, kind);
    const maneuverTags = maneuver
        ? [`${MANEUVER_TAG_PREFIX}${maneuver}`]
        : [];
    def.tags = [
        ...keptTags,
        ...maneuverTags,
        `${CLASSIFICATION_TAG_PREFIX}${def.type}`,
    ];
}

// The target an effect names: the first effect that targets, else the first that has one.
function canonicalTarget(value)
{
    const wanted = String(value ?? '').toLowerCase();
    return KNOWN_TARGETS.find(target => target.toLowerCase() === wanted) ?? value ?? null;
}

function targetOfEffect(effect)
{
    return canonicalTarget(effect.target ?? OpDefaultTargets[effect.op]);
}

function effectTargetOf(def)
{
    const effects = def.effects || [];
    const named = effects.find(isTargetedEffect) ?? effects.find(targetOfEffect);
    return named
        ? targetOfEffect(named)
        : null;
}

function tagTargetOf(def)
{
    const tags = tagsOf(def);
    if (!tags.some(isTargetingTag))
    {
        return null;
    }
    return Object.keys(TargetTags).find(target =>
        TargetTags[target].some(tag => tags.includes(tag))
    ) ?? DEFAULT_TARGET;
}

function sameTags(first, second)
{
    return first.length === second.length && first.every(tag => second.includes(tag));
}

/**
 * Rewrites the tags that follow from the card's fields (its type's maneuver and classification,
 * and its targeting) from the card as it is now, so none is ever copied from another card.
 */
export function RefreshDerivedTags(def)
{
    if (!def || Object.isFrozen(def))
    {
        return;
    }
    const before = tagsOf(def);
    if (typeRow(def.cardType))
    {
        applyKindTags(def, def.cardType);
    }
    const target = effectTargetOf(def)
        ?? tagTargetOf(def)
        ?? DefaultTargetByType[def.type]
        ?? DEFAULT_TARGET;
    const wanted = targetTagsFor(target);
    const current = tagsOf(def).filter(isTargetingTag);
    if (!sameTags(current, wanted))
    {
        def.tags = [
            ...tagsOf(def).filter(tag => !isTargetingTag(tag)),
            ...wanted,
        ];
    }
    // Tags that came out the same keep their order, so an unchanged card stays unchanged.
    if (sameTags(before, tagsOf(def)))
    {
        def.tags = before;
    }
}

export function SetCardKind(def, kind)
{
    def.cardType = kind;
    applyKindTags(def, kind);
    if (!effectTargetOf(def))
    {
        def.tags = tagsOf(def).filter(tag => !isTargetingTag(tag));
    }
    syncSchoolsToKind(def, kind);
    RefreshDerivedTags(def);
}

export function CardSchoolsOf(def)
{
    const spell = tagsOf(def).includes(SPELL_CAMP_TAG);
    return {
        martial: !spell,
        magic: spell || SafeNum(def.magicShare, 0) > 0,
    };
}

export function SetCardSchools(def, { martial, magic })
{
    const tags = tagsOf(def).filter(tag =>
        !tag.startsWith(CAMP_TAG_PREFIX) && tag !== SPELL_SOURCE_TAG
    );
    const spellOnly = magic && !martial;
    tags.push(
        spellOnly
            ? SPELL_CAMP_TAG
            : PHYSICAL_CAMP_TAG,
    );
    if (spellOnly)
    {
        tags.push(SPELL_SOURCE_TAG);
    }
    applySchoolDamage(
        def,
        spellOnly,
        magic,
    );
    applyMagicShare(
        def,
        martial,
        magic,
    );
    def.tags = tags;
    syncCastingToSchools(def, spellOnly);
}

// The scoring categories the studio card belongs to (ScoreCard's scoring.categories).
export function CardCategoriesOf(def)
{
    const camp = tagsOf(def).includes(SPELL_CAMP_TAG)
        ? SPELL_CAMP
        : PHYSICAL_SCHOOL;
    return CardCategories({
        type: def.type,
        tags: def.tags,
        camp,
        magicShare: SafeNum(def.magicShare, 0),
    });
}

export function GetCardTarget(def)
{
    const tags = tagsOf(def);
    const tagged = Object.keys(TargetTags).find(target =>
        TargetTags[target].some(tag => tags.includes(tag))
    );
    if (tagged)
    {
        return tagged;
    }
    const firstTargeted = (def.effects || []).find(effect => effect.target);
    return firstTargeted?.target || DEFAULT_TARGET;
}

export function SetCardTarget(def, target)
{
    def.tags = tagsOf(def).filter(tag => !isTargetingTag(tag));
    def.tags.push(...targetTagsFor(target));
    for (const effect of def.effects || [])
    {
        if (isTargetedEffect(effect))
        {
            effect.target = target;
        }
    }
}

export function ScoreCardEntry(def, scoringRef = state.scoring)
{
    const face = CardDefToFace(def, scoringRef);
    const result = ScoreCard(face, scoringRef);
    const cp = CombatPower(
        result.raw,
        face.rarity,
        scoringRef,
    );
    const baseRow = {
        raw: result.raw,
        cp,
        rank: RankOf(cp, scoringRef),
        rarity: face.rarity,
    };
    const finalRow = ApplyScoringOverride(
        baseRow,
        mergedOverride(def, scoringRef),
        scoringRef,
    );
    return {
        ...finalRow,
        parts: result.parts,
        face,
    };
}

export function ActForRank(rank, scoringRef = state.scoring)
{
    const tiers = scoringRef.levelLists?.tiers || [];
    const actPrefix = actText.actPrefix();
    const hits = tiers
        .filter(tier => rank >= tier.minRank && rank <= tier.maxRank)
        .map(tier => tier.id.replace(ACT_TIER_PREFIX, () => actPrefix));
    return hits.length
        ? hits[0]
        : actText.beyond();
}
