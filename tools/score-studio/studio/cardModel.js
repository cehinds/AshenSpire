// Studio card definitions: reference contexts, card faces, play style, schools, targets and scores.
import { createRunState } from '../../../src/model/state.js';
import { createRng } from '../../../src/engine/rng.js';
import { createRunCombat } from '../../../src/engine/runCombat.js';
import { dispatch } from '../../../src/engine/combat.js';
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
import {
    SafeNum,
    studioCardOverrides,
    studioRegistries,
    UNLOCK_META,
} from './studioCore.js';
import { NamingScoring } from './naming.js';
import { ProjectEditedCard } from './cardText.js';
import { StudioText } from '../studioText.js';
import {
    NormalizeStudioCosts,
    StudioLiveCard,
} from './chargedCosts.js';

export const REF_CLASSES = Object.freeze([
    'reaver',
    'starseer',
    'rogue',
    'herald',
]);
const SPELL_REFERENCE_CLASS = 'starseer';
const MARTIAL_REFERENCE_CLASS = 'reaver';
// The reference run, enemy and resources every card is measured under.
const ReferenceCombat = Object.freeze({
    seed: 31,
    enemyId: 'wanderingSoldier',
    enemyHp: 5000,
    enemyPoise: 1000,
    playerResources: Object.freeze({
        stamina: 10,
        maxStamina: 10,
        mana: 10,
        maxMana: 10,
        energy: 10,
        energyMax: 10,
    }),
});
const SET_REACTIONS_ACTION = 'setReactions';
const PHYSICAL_SCHOOL = 'physical';
const MAGIC_SCHOOL = 'magic';
const SPELL_CAMP_TAG = 'camp:spell';
const PHYSICAL_CAMP_TAG = 'camp:physical';
const SPELL_SOURCE_TAG = 'source:spell';
const CASTING_MANEUVER_TAG = 'maneuver:casting';
const CAMP_TAG_PREFIX = 'camp:';
const MANEUVER_TAG_PREFIX = 'maneuver:';
const CLASSIFICATION_TAG_PREFIX = 'classification.';
const DAMAGE_OP = 'damage';
const KIND_BY_TYPE = Object.freeze({
    attack: 'classification.attack',
    skill: 'classification.skill',
    power: 'classification.power',
    guard: 'classification.guard',
    strike: 'classification.strike',
    curse: 'classification.curse',
    status: 'classification.statusCard',
});
const DEFAULT_KIND = KIND_BY_TYPE.attack;
const ATTACK_ICON = 'attack';
const SKILL_ICON = 'skill';
const ATTACK_ICON_TYPES = Object.freeze([
    'attack',
    'strike',
]);
export const LIVE_ID_PREFIX = '__studio_live_';
// The studio's Card Type is the play style: the type plus the maneuver tag combatProfileFor reads.
// Martial is the physical camp, Magic the spell camp.
// Every Card Type is a row of balance.cardTypes (content/source/balanceCardTypes.json).
export const CARD_TYPE_ROWS = Object.freeze(balance.cardTypes.types);
// The scoring categories the types are read as, in first-seen order.
export const CARD_KINDS = Object.freeze([...new Set(CARD_TYPE_ROWS.map(row => row.scoringKind))]);
const AUTO_BASE_TYPE = 'auto';
const ATTACK_TYPE = 'attack';
const SKILL_TYPE = 'skill';
const SPELL_KIND = 'spell';
const PLAIN_BASE_TYPES = Object.freeze([
    'power',
    'curse',
    'status',
]);
const SPELL_CAMP = 'spell';
// Both schools is a physical hit with a magic share (the game's packet hit).
const HYBRID_MAGIC_SHARE = 0.5;
export const SCHOOL_CATEGORIES = Object.freeze([
    'martial',
    'magic',
    'hybrid',
]);
// Maneuvers outside the Card Type list; an Attack pick keeps them.
const KEPT_ATTACK_MANEUVERS = Object.freeze([
    'maneuver:ranged',
]);
const AREA_TARGET_TAGS = Object.freeze([
    'targeting:area',
    'targeting.allEnemies',
]);
// Each target and the tags that mark it, tested in this order; the single enemy is the default.
const TargetTags = Object.freeze({
    allEnemies: AREA_TARGET_TAGS,
    randomEnemy: Object.freeze(['targeting.randomEnemy']),
    self: Object.freeze(['targeting.self']),
    ally: Object.freeze(['targeting.ally']),
    allAllies: Object.freeze(['targeting.allAllies']),
});
const DEFAULT_TARGET = 'enemy';
const SINGLE_TARGET_TAGS = Object.freeze([
    'targeting:single',
    'targeting.enemy',
]);
const TARGETING_TAG_PREFIXES = Object.freeze([
    'targeting:',
    'targeting.',
]);
const TARGETED_EFFECT_OPS = Object.freeze([
    'damage',
    'poiseDamage',
]);
const APPLY_STATUS_OP = 'applyStatus';
const SELF_TARGET = 'self';
const ACT_TIER_PREFIX = 'act';
const ActText = Object.freeze({
    prefix: 'editorDock.acts.actPrefix',
    beyond: 'editorDock.acts.beyond',
});
const refContexts = new Map();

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

function createReferenceContext(referenceClass)
{
    const run = createRunState({
        registries: studioRegistries,
        classId: referenceClass,
        seed: ReferenceCombat.seed,
        profileMeta: UNLOCK_META,
    });
    run.relics = [];
    const combat = createRunCombat({
        registries: studioRegistries,
        run,
        rng: createRng(ReferenceCombat.seed),
        enemyIds: [ReferenceCombat.enemyId],
    });
    dispatch(combat, {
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
    return CARD_TYPE_ROWS.find(row => row.id === kind);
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
        : HYBRID_MAGIC_SHARE;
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
        || (effect.op === APPLY_STATUS_OP && effect.target !== SELF_TARGET);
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
    const tagged = CARD_TYPE_ROWS.find(row =>
        row.scoringKind === kind
        && row.maneuver
        && row.id !== kind
        && tags.includes(`${MANEUVER_TAG_PREFIX}${row.maneuver}`));
    return tagged?.id ?? kind;
}

export function SetCardKind(def, kind)
{
    def.cardType = kind;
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
    syncSchoolsToKind(def, kind);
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
    const actPrefix = StudioText(ActText.prefix);
    const hits = tiers
        .filter(tier => rank >= tier.minRank && rank <= tier.maxRank)
        .map(tier => tier.id.replace(ACT_TIER_PREFIX, () => actPrefix));
    return hits.length
        ? hits[0]
        : StudioText(ActText.beyond);
}
