// tests/checkers/studioCostsMatchFight.mjs — Studio shows the SP and MP a fight charges.
// Studio prices its normalized card; a fight of the card's own class prices the shipped one.

import { cardPlayCosts } from '../../src/engine/combat.js';
import { createRng } from '../../src/engine/rng.js';
import { createRunCombat } from '../../src/engine/runCombat.js';
import { createRunState } from '../../src/model/state.js';
import {
    ChargedCardCosts,
    IsXCostCard,
    NormalizeStudioCosts,
    ReferenceFight,
} from '../../tools/score-studio/studio/chargedCosts.js';
import {
    studioCardOverrides,
    studioRegistries,
} from '../../tools/score-studio/studio/studioCore.js';
import { GameRegistries } from './gameRegistries.mjs';
import { SingleData } from './load.mjs';

const GAME_CONFIG = 'game';
const EDITS_CONFIG = 'studioEdits';
const PRICING_CONFIG = 'pricing';
const FIGHT_INSTANCE_ID = 'studio-costs-fight-card';
const NAME_SEPARATOR = ' › ';
const UNPRICED_DETAIL = 'Studio could not price the card';
const PRICE_FIELDS = Object.freeze([
    'stamina',
    'mana',
]);

// The card as Studio's editor holds it: the shipped card, any planted edit, costs normalized.
function studioCard(cardId, editsById)
{
    const card = {
        ...structuredClone(studioRegistries.cards.get(cardId)),
        ...editsById.get(cardId),
    };
    NormalizeStudioCosts(card);
    return card;
}

function studioPrice(cardId, editsById)
{
    studioCardOverrides.set(cardId, studioCard(cardId, editsById));
    try
    {
        return ChargedCardCosts(cardId) ?? { error: UNPRICED_DETAIL };
    }
    finally
    {
        studioCardOverrides.delete(cardId);
    }
}

// The class the game would play the card as: its own class when it is a playable one.
function fightClassId(registries, reference, cardId)
{
    const cardClass = registries.cards.get(cardId).class;
    return registries.classes.has(cardClass)
        ? cardClass
        : reference.defaultClassId;
}

function classFight(registries, reference, classId)
{
    const run = createRunState({
        registries,
        classId,
        seed: reference.seed,
        profileMeta: {
            gameProfileUnlocks: {
                [registries.gameProfile.id]: {
                    completedRunIds: registries.classes.ids(),
                },
            },
        },
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(reference.seed),
        enemyIds: [reference.enemyId],
    });
}

// `(cardId) => price` in a fresh fight of the card's class, one fight per class.
function fightPricer(registries, reference)
{
    const fights = new Map();
    return cardId =>
    {
        const classId = fightClassId(registries, reference, cardId);
        if (!fights.has(classId))
        {
            fights.set(classId, classFight(registries, reference, classId));
        }
        const fight = fights.get(classId);
        fight.piles.hand.push({
            cardId,
            instanceId: FIGHT_INSTANCE_ID,
        });
        try
        {
            return cardPlayCosts(fight, FIGHT_INSTANCE_ID);
        }
        finally
        {
            fight.piles.hand.pop();
        }
    };
}

function priceOrError(read)
{
    try
    {
        return read();
    }
    catch (error)
    {
        return { error: error.message };
    }
}

function fieldResult(cardId, field, shown, charged)
{
    return {
        name: `${cardId}${NAME_SEPARATOR}${field}`,
        ok: shown[field] !== undefined && shown[field] === charged[field],
        detail: `Studio ${JSON.stringify(shown[field] ?? shown.error)}, `
            + `fight ${JSON.stringify(charged[field] ?? charged.error)}`,
    };
}

function cardResults(fightPrice, cardId, editsById)
{
    const shown = priceOrError(() => studioPrice(cardId, editsById));
    const charged = priceOrError(() => fightPrice(cardId));
    return PRICE_FIELDS.map(field => fieldResult(cardId, field, shown, charged));
}

function pricedCardIds(registries)
{
    return registries.cards
        .ids()
        .filter(cardId => !IsXCostCard(registries.cards.get(cardId)));
}

export function Check({ configs })
{
    const registries = GameRegistries(configs, GAME_CONFIG);
    const rawReference = SingleData(configs, PRICING_CONFIG).referenceFight;
    const reference = {
        ...ReferenceFight,
        ...rawReference,
    };
    const edits = SingleData(configs, EDITS_CONFIG);
    const editsById = new Map(edits.map(edit => [
        edit.id,
        edit,
    ]));
    const fightPrice = fightPricer(registries, reference);
    return pricedCardIds(registries).flatMap(cardId => cardResults(fightPrice, cardId, editsById));
}
