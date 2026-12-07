import * as StanceHit from './stanceHit.js';
// Counter attack reach, Accuracy and base Evasion are independent of protection
// coverage and prepared Evade. One committed check gates the entire return.
import { accuracyFor, evasionFor, parseEvasionArmor } from './combatRounds/resolver.js';
import { EVASION_ARMOR_CSV } from '../content/combatRounds.js';
import { counterReturnRules } from '../content/counterReturnRules.js';
import { balance } from '../content/balance.js';
import { combatExpansionEquipment } from '../content/combatExpansionEquipment.js';
import { enemyAttributesOf } from '../model/actionCosts.js';
import { equippedIn } from '../model/loadout.js';
import { ActiveAttributes } from '../model/attributeCatalog.js';

const ARMOR_DEFAULTS = parseEvasionArmor(EVASION_ARMOR_CSV);
const ATTRIBUTE_KEYS = Object.fromEntries(
    ActiveAttributes().map(attr => [attr.id, attr.shortLabel]),
);
const ARMOR_KIND = 'armor';
const COUNTER_EXPANSION_VERSION = 2;
const NO_LEVEL = 0;

const finite = value =>
    Number.isFinite(value)
        ? value
        : 0;

// Registries carry the run's configured balance; the authored balance covers a fight without them.
function evasionDefaults(combat)
{
    const configured = combat.registries?.balance?.counterReturn;
    return (configured ?? balance.counterReturn).evasionDefaults;
}

function seatOf(combat, entity)
{
    const key = combat.playerIdForEntity?.(entity);
    return key
        ? combat.players?.get(key)
        : null;
}

function enemyDefinition(combat, entity)
{
    const enemies = combat.registries?.enemies;
    return entity?.enemyId && enemies?.has?.(entity.enemyId)
        ? enemies.get(entity.enemyId)
        : null;
}

function wornPieces(combat, entity)
{
    const seat = seatOf(combat, entity);
    const ownLoadout = entity === combat.player
        ? combat.loadout
        : null;
    const loadout = seat?.loadout || ownLoadout;
    if (!loadout || !combat.registries)
    {
        return [];
    }
    const classId = entity.classId || seat?.classId;
    const slots = combat.registries.equipment?.slots || [];
    return slots.map(slot =>
        equippedIn(
            combat.registries,
            loadout,
            classId,
            slot.id,
        )
    ).filter(Boolean);
}

function classPieceKey(entity, piece)
{
    return `${entity.classId}:${piece.id}`;
}

function armourRuleOf(
    combat,
    entity,
    armour,
)
{
    if (!armour)
    {
        return armour;
    }
    const equippedRules = combat.combatExpansionRules?.equipment || combatExpansionEquipment;
    return equippedRules.armour?.[classPieceKey(entity, armour)]
        || equippedRules.sharedArmour?.[armour.id];
}

function taggedMaterial(armour, materialTagPrefix)
{
    const tags = armour?.tags || [];
    const materialTag = tags.find(tag => tag.startsWith(materialTagPrefix))
        ?.slice(materialTagPrefix.length);
    if (!materialTag)
    {
        return materialTag;
    }
    const wanted = materialTag.toLowerCase();
    return [...ARMOR_DEFAULTS.keys()].find(key => key.toLowerCase() === wanted);
}

function namedMaterial(
    rules,
    entity,
    armour,
)
{
    return armour
        && (rules.starterMaterials[classPieceKey(entity, armour)]
            || rules.starterMaterials[armour.id]);
}

function evasionMaterial(
    combat,
    entity,
    armour,
    definition,
)
{
    const rules = combat.counterReturnRules || counterReturnRules;
    const defaults = evasionDefaults(combat);
    const explicit = entity?.evasionArmor || armour?.evasionArmor;
    const material = taggedMaterial(armour, defaults.materialTagPrefix);
    const named = namedMaterial(
        rules,
        entity,
        armour,
    );
    const armourRule = armourRuleOf(
        combat,
        entity,
        armour,
    );
    const armorClass = armourRule?.armorClass || entity?.armorClass || entity?.combatArmorClass;
    const classMaterial = armour || definition
        ? rules.armorClassMaterials[armorClass]
        : null;
    return explicit || material || named || classMaterial || defaults.material;
}

function presetEvasion(combat, entity)
{
    if (Number.isFinite(entity?.evasion))
    {
        return Math.max(0, entity.evasion);
    }
    const definition = enemyDefinition(combat, entity);
    if (Number.isFinite(definition?.evasion))
    {
        return Math.max(0, definition.evasion);
    }
    if (!definition)
    {
        return null;
    }
    const rules = combat.counterReturnRules || counterReturnRules;
    const enemyEvasion = rules.enemyBaseEvasion[entity.enemyId];
    return Number.isFinite(enemyEvasion)
        ? enemyEvasion
        : null;
}

function counterReturnActive(combat, carrier)
{
    return combat.combatExpansionVersion === COUNTER_EXPANSION_VERSION
        && carrier?.counterReturnAttack;
}

export function AttributesOf(combat, entity)
{
    const seat = seatOf(combat, entity);
    const enemy = enemyDefinition(combat, entity);
    const ownAttributes = entity === combat.player
        ? combat.attributes
        : null;
    const known = combat.attributesForEntity?.(entity) || entity?.attributes || seat?.attributes
        || ownAttributes;
    if (known)
    {
        return known;
    }
    return enemy
        ? enemyAttributesOf(enemy)
        : {};
}

export function TimelineAttrs(attributes)
{
    const present = Object.entries(ATTRIBUTE_KEYS)
        .filter(([id]) => Number.isFinite(Number(attributes?.[id])));
    return Object.fromEntries(present.map(([id, key]) => [
        key,
        Number(attributes[id]),
    ]));
}

/** Base Evasion excludes a prepared Evade/card bonus. Explicit evasion is a full override. */
export function CounterBaseEvasion(combat, entity)
{
    const preset = presetEvasion(combat, entity);
    if (preset !== null)
    {
        return preset;
    }
    const attributes = TimelineAttrs(AttributesOf(combat, entity));
    const pieces = wornPieces(combat, entity);
    const armour = pieces.find(piece => piece.kind === ARMOR_KIND);
    const definition = enemyDefinition(combat, entity);
    const evasionArmor = evasionMaterial(
        combat,
        entity,
        armour,
        definition,
    );
    // The shield kind is named here so the mechanics generator files Shield under this reader.
    const shieldKind = 'shield';
    const { shieldId } = evasionDefaults(combat);
    const holdsShield = pieces.some(piece => piece.kind === shieldKind && piece.id === shieldId);
    const shield = holdsShield
        ? shieldId
        : undefined;
    return evasionFor(
        {
            attrs: attributes,
            evasionArmor,
            shield,
        },
        { armor: ARMOR_DEFAULTS },
    );
}

/** An entity's level: the run level, a seat's character level, or 0 (an enemy without one). */
export function LevelOf(combat, entity)
{
    const seat = seatOf(combat, entity);
    const ownLevel = entity === combat.player
        ? combat.characterLevel
        : NO_LEVEL;
    return finite(entity?.level?.level ?? entity?.level ?? seat?.characterLevel ?? ownLevel);
}

export function AttackAccuracy(
    combat,
    source,
    carrier,
)
{
    const level = LevelOf(combat, source);
    return accuracyFor({
        attrs: TimelineAttrs(AttributesOf(combat, source)),
        level,
        tags: carrier?.tags || [],
        accuracy: finite(source?.accuracy),
    });
}

export function CounterAttackPreview(
    combat,
    source,
    target,
    carrier,
)
{
    if (!counterReturnActive(combat, carrier))
    {
        return null;
    }
    return StanceHit.attackHitPreview(
        combat,
        source,
        target,
        carrier,
    );
}

/** Counter replies use the same group Accuracy and Evasion decision as other offense. */
export function ResolveCounterAttack(
    combat,
    source,
    target,
    carrier,
)
{
    if (!counterReturnActive(combat, carrier))
    {
        return null;
    }
    return StanceHit.resolveAttackHit(
        combat,
        source,
        target,
        carrier,
    );
}

// Lowercase names stay for existing importers until they move to the PascalCase names.
export const attributesOf = AttributesOf;
export const timelineAttrs = TimelineAttrs;
export const counterBaseEvasion = CounterBaseEvasion;
export const levelOf = LevelOf;
export const attackAccuracy = AttackAccuracy;
export const counterAttackPreview = CounterAttackPreview;
export const resolveCounterAttack = ResolveCounterAttack;
