import * as StanceHit from './stanceHit.js';
// Counter attack reach, Accuracy and base Evasion are independent of protection
// coverage and prepared Evade. One committed check gates the entire return.
import { accuracyFor, evasionFor, parseEvasionArmor } from './combatRounds/resolver.js';
import { EVASION_ARMOR_CSV } from '../content/combatRounds.js';
import { counterReturnRules } from '../content/counterReturnRules.js';
import { combatExpansionEquipment } from '../content/combatExpansionEquipment.js';
import { enemyAttributesOf } from '../model/actionCosts.js';
import { equippedIn } from '../model/loadout.js';

const armorDefaults = parseEvasionArmor(EVASION_ARMOR_CSV);
const finite = value =>
    Number.isFinite(value)
        ? value
        : 0;
const ATTR_KEYS = {
    strength: 'STR',
    dexterity: 'DEX',
    constitution: 'CON',
    wisdom: 'WIS',
    intelligence: 'INT',
};

function seatOf(combat, entity)
{
    const key = combat.playerIdForEntity?.(entity);
    return key
        ? combat.players?.get(key)
        : null;
}
function enemyDefinition(combat, entity)
{
    return entity?.enemyId && combat.registries?.enemies?.has?.(entity.enemyId)
        ? combat.registries.enemies.get(entity.enemyId)
        : null;
}
export function attributesOf(combat, entity)
{
    const seat = seatOf(combat, entity), enemy = enemyDefinition(combat, entity);
    return combat.attributesForEntity?.(entity) || entity?.attributes || seat?.attributes
        || (entity === combat.player
            ? combat.attributes
            : null)
        || (enemy
            ? enemyAttributesOf(enemy)
            : {});
}
export function timelineAttrs(attributes)
{
    return Object.fromEntries(
        Object.entries(ATTR_KEYS).filter(([id]) => Number.isFinite(Number(attributes?.[id])))
            .map(([id, key]) => [key, Number(attributes[id])]),
    );
}
function wornPieces(combat, entity)
{
    const seat = seatOf(combat, entity);
    const loadout = seat?.loadout || (entity === combat.player
        ? combat.loadout
        : null);
    if (!loadout || !combat.registries)
    {
        return [];
    }
    return (combat.registries.equipment?.slots || []).map(slot =>
        equippedIn(
            combat.registries,
            loadout,
            entity.classId || seat?.classId,
            slot.id,
        )
    ).filter(Boolean);
}

/** Base Evasion excludes a prepared Evade/card bonus. Explicit evasion is a full override. */
export function counterBaseEvasion(combat, entity)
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
    const rules = combat.counterReturnRules || counterReturnRules;
    if (definition && Number.isFinite(rules.enemyBaseEvasion[entity.enemyId]))
    {
        return rules.enemyBaseEvasion[entity.enemyId];
    }
    const attributes = timelineAttrs(attributesOf(combat, entity)),
        pieces = wornPieces(combat, entity);
    const armour = pieces.find(piece => piece.kind === 'armor');
    const equippedRules = combat.combatExpansionRules?.equipment || combatExpansionEquipment;
    const armourRule = armour
        && (equippedRules.armour?.[`${entity.classId}:${armour.id}`]
            || equippedRules.sharedArmour?.[armour.id]);
    const armor = armorDefaults;
    const explicit = entity?.evasionArmor || armour?.evasionArmor;
    const materialTag = (armour?.tags || []).find(tag => tag.startsWith('material:'))?.slice(9);
    const material = materialTag
        && [...armor.keys()].find(key => key.toLowerCase() === materialTag.toLowerCase());
    const named = armour
        && (rules.starterMaterials[`${entity.classId}:${armour.id}`]
            || rules.starterMaterials[armour.id]);
    const armorClass = armourRule?.armorClass || entity?.armorClass || entity?.combatArmorClass;
    const evasionArmor = explicit || material || named
        || (armour || definition
            ? rules.armorClassMaterials[armorClass]
            : null)
        || 'Cloth';
    const buckler = pieces.some(piece => piece.kind === 'shield' && piece.id === 'buckler');
    return evasionFor(
        {
            attrs: attributes,
            evasionArmor,
            shield: buckler
                ? 'buckler'
                : undefined,
        },
        { armor },
    );
}

/** An entity's level: the run level object or number, a seat's character level, or 0 (an enemy without a level field). */
export function levelOf(combat, entity)
{
    const seat = seatOf(combat, entity);
    return finite(
        entity?.level?.level ?? entity?.level ?? seat?.characterLevel
            ?? (entity === combat.player
                ? combat.characterLevel
                : 0),
    );
}
export function attackAccuracy(
    combat,
    source,
    carrier,
)
{
    const level = levelOf(combat, source);
    return accuracyFor({
        attrs: timelineAttrs(attributesOf(combat, source)),
        level,
        tags: carrier?.tags || [],
        accuracy: finite(source?.accuracy),
    });
}

export function counterAttackPreview(
    combat,
    source,
    target,
    carrier,
)
{
    if (combat.combatExpansionVersion !== 2 || !carrier?.counterReturnAttack)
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
export function resolveCounterAttack(
    combat,
    source,
    target,
    carrier,
)
{
    if (combat.combatExpansionVersion !== 2 || !carrier?.counterReturnAttack)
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
