// The live state of a fight as plain data, for Studio's Watch panel and Breakpoints. Reads the
// combat by the paths in the protocol's `watch.snapshot` block and never changes it.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import { CardTriggerSources } from '../engine/cardTriggers.js';
import { triggerOwnerKey } from '../engine/triggers.js';
import { StatusTotals } from './studioDebugStatusTotals.js';

const config = protocol.watch.snapshot;
const PATH_SEPARATOR = '.';
const NO_TEXT = '';
const OBJECT_TYPE = 'object';
const NO_ITEMS = [];
const FIRST_COUNT = 0;

function valueAt(source, path)
{
    return path
        .split(PATH_SEPARATOR)
        .reduce((current, key) => current?.[key], source);
}

function pickFields(source, fields)
{
    const picked = {};
    fields.forEach((field) =>
    {
        if (source?.[field] !== undefined)
        {
            picked[field] = source[field];
        }
    });
    return picked;
}

function statusesOf(fighter)
{
    return StatusTotals({ statuses: valueAt(fighter, config.statuses.path) });
}

function nameOf(fighter, side)
{
    const field = side.nameFields.find((candidate) => fighter?.[candidate]);
    return field
        ? fighter[field]
        : fighter?.id;
}

function phasesOf(combat, fighter)
{
    const spec = config.phases;
    const registry = combat.registries?.[spec.registry];
    const key = fighter?.[spec.key];
    if (!registry || !key || !registry.has(key))
    {
        return NO_ITEMS;
    }
    const list = valueAt(registry.get(key), spec.path) ?? NO_ITEMS;
    const fired = combat[spec.stateMap];
    return list.map((phase, index) => (
        {
            ...pickFields(phase, spec.fields),
            fired:
                (fired?.get?.(spec.firedKey.replace('{id}', fighter.id).replace('{index}', index))
                    ?.[spec.firedField] ?? FIRST_COUNT) > FIRST_COUNT,
        }
    ));
}

function fighterOf(fighter, side, combat)
{
    const phases = side.role === 'enemy'
        ? phasesOf(combat, fighter)
        : NO_ITEMS;
    const intent = valueAt(fighter, config.intent.path);
    return {
        id: fighter.id,
        role: side.role,
        name: nameOf(fighter, side),
        ...pickFields(fighter, config.fighterFields),
        resources: pickFields(fighter, side.resources),
        statuses: statusesOf(fighter),
        ...(intent && typeof intent === OBJECT_TYPE
            ? { intent: pickFields(intent, config.intent.keys) }
            : {}),
        ...(phases.length > FIRST_COUNT
            ? { phases }
            : {}),
    };
}

function sidesOf(combat)
{
    const player = valueAt(combat, config.player.path);
    const enemies = valueAt(combat, config.enemies.path) ?? NO_ITEMS;
    return [
        ...(player
            ? [fighterOf(player, config.player, combat)]
            : NO_ITEMS),
        ...enemies.map((enemy) => fighterOf(enemy, config.enemies, combat)),
    ];
}

function pilesOf(combat)
{
    const piles = valueAt(combat, config.piles.path) ?? {};
    return Object.fromEntries(config.piles.names.map((name) => [
        name,
        (piles[name] ?? NO_ITEMS).map((card) => card?.[config.piles.cardIdField]),
    ]));
}

function pileCountsOf(combat)
{
    const piles = valueAt(combat, config.piles.path) ?? {};
    return Object.fromEntries(config.piles.names.map((name) => [
        name,
        (piles[name] ?? NO_ITEMS).length,
    ]));
}

function cardTriggersOf(combat)
{
    if (!combat?.player || !combat?.registries?.cards)
    {
        return NO_ITEMS;
    }
    const sources = CardTriggerSources(combat, null, (entity) => triggerOwnerKey(combat, entity));
    return sources.map((row) =>
    {
        const st = combat.triggerState?.get?.(row.key);
        const fires = st?.fires ?? FIRST_COUNT;
        const turnFires = st?.turn === combat.turn
            ? (st?.turnFires ?? FIRST_COUNT)
            : FIRST_COUNT;
        const trigger = row.trigger || {};
        const limitPerCombat = trigger.once && Number.isInteger(trigger.limitPerCombat)
            ? Math.min(1, trigger.limitPerCombat)
            : (Number.isInteger(trigger.limitPerCombat) && trigger.limitPerCombat >= 1
                ? trigger.limitPerCombat
                : (trigger.once ? 1 : null));
        const limitPerTurn = Number.isInteger(trigger.limitPerTurn) && trigger.limitPerTurn >= 1
            ? trigger.limitPerTurn
            : null;
        const cardDef = combat.registries.cards.has(row.origin?.id)
            ? combat.registries.cards.get(row.origin.id)
            : null;
        return {
            key: row.key,
            cardId: row.origin?.id || '',
            cardName: cardDef?.name || row.origin?.id || '',
            event: trigger.on || '',
            fires,
            turnFires,
            limitPerCombat,
            limitPerTurn,
            remainingCombat: limitPerCombat !== null
                ? Math.max(FIRST_COUNT, limitPerCombat - fires)
                : null,
            remainingTurn: limitPerTurn !== null
                ? Math.max(FIRST_COUNT, limitPerTurn - turnFires)
                : null,
        };
    });
}

/**
 * The fight's live state: { turn, phase, result, sides, piles: { name: [cardId] }, pileCounts,
 * triggers? }.
 */
export function WatchSnapshot(combat)
{
    const triggers = cardTriggersOf(combat);
    return {
        turn: valueAt(combat, config.turn),
        phase: valueAt(combat, config.phase),
        result: valueAt(combat, config.result) ?? NO_TEXT,
        sides: sidesOf(combat),
        piles: pilesOf(combat),
        [config.piles.countsKey]: pileCountsOf(combat),
        ...(triggers.length > FIRST_COUNT
            ? { triggers }
            : {}),
    };
}
