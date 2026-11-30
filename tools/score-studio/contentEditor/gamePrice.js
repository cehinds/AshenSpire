// A card row's price as the game charges it, from the engine's own cardPlayCosts in a short fight.
// The fight plays the composed card with this session's edits laid over it, so lessons apply.
import { isCostOptOut } from '../../../src/model/actionCosts.js';
import { cardPlayCosts } from '../../../src/engine/combat.js';
import { createRng } from '../../../src/engine/rng.js';
import { createRunCombat } from '../../../src/engine/runCombat.js';
import { createRunState } from '../../../src/model/state.js';
import { registries, UNLOCK_META } from '../studio/studioCore.js';
import { CloneJson, GetFieldValue } from './fieldPaths.js';

// Each card id's row as first shown, so only keys edited since then replace the composed card's.
// Keyed by id, so a row the JSON view replaces keeps the same baseline.
const shownRows = new Map();
const lastCharged = new Map();

function shownRow(card)
{
    if (!shownRows.has(card.id))
    {
        shownRows.set(card.id, CloneJson(card));
    }
    return shownRows.get(card.id);
}

function editedKeys(card)
{
    const shown = shownRow(card);
    const keys = new Set([
        ...Object.keys(shown),
        ...Object.keys(card),
    ]);
    return [...keys].filter((key) => JSON.stringify(shown[key]) !== JSON.stringify(card[key]));
}

// The card the game composed for this id, with copies of the row's edited keys set or removed.
// Copies, because the resolver freezes what it reads and the editor keeps changing its rows.
function gameDefinition(card)
{
    if (!registries.cards.has(card.id))
    {
        return CloneJson(card);
    }
    const definition = { ...registries.cards.get(card.id) };
    for (const key of editedKeys(card))
    {
        if (key in card)
        {
            definition[key] = CloneJson(card[key]);
            continue;
        }
        delete definition[key];
    }
    return definition;
}

function registriesWith(definition)
{
    return {
        ...registries,
        cards: {
            ...registries.cards,
            has: (id) => id === definition.id || registries.cards.has(id),
            get: (id) =>
                id === definition.id
                    ? definition
                    : registries.cards.get(id),
        },
    };
}

/** A copy of the value at `path` in the card's row as first shown; undefined when it had none. */
export function ShownValue(card, path)
{
    return CloneJson(GetFieldValue(shownRow(card), path));
}

/** The value at `path` on the card the game composed for this id, as play reads it. */
export function ComposedValue(card, path)
{
    const composed = registries.cards.has(card.id)
        ? registries.cards.get(card.id)
        : card;
    return GetFieldValue(composed, path);
}

/** True when the composed card holds `key` (its ability grades), which set its price in play. */
export function IsGradePriced(card, key)
{
    const composed = registries.cards.has(card.id)
        ? registries.cards.get(card.id)
        : null;
    return Array.isArray(composed?.[key]) && composed[key].length > 0;
}

/** True when the game prices the card by the cost formula, once lessons and edits apply. */
export function IsFormulaPriced(card)
{
    shownRow(card);
    return !isCostOptOut(gameDefinition(card));
}

// The class the reference fight plays: the card's own when the game has it, else the fight's.
function fightClassId(card, fight)
{
    return registries.classes.has(card.class)
        ? card.class
        : fight.classId;
}

/** { stamina, mana, energy } the engine charges to play the card in the reference fight. */
export function ChargedCosts(card, fight)
{
    const fightRegistries = registriesWith(gameDefinition(card));
    const run = createRunState({
        registries: fightRegistries,
        classId: fightClassId(card, fight),
        seed: fight.seed,
        profileMeta: UNLOCK_META,
    });
    const combat = createRunCombat({
        registries: fightRegistries,
        run,
        rng: createRng(fight.seed),
        enemyIds: [fight.enemyId],
    });
    combat.piles.hand.unshift({
        instanceId: fight.instanceId,
        cardId: card.id,
        upgraded: fight.upgraded,
    });
    const costs = cardPlayCosts(combat, fight.instanceId);
    lastCharged.set(card.id, costs);
    return costs;
}

/** The costs ChargedCosts last found for the card, before any edit since; null before one. */
export function LastChargedCosts(card)
{
    return lastCharged.get(card.id) ?? null;
}
