// The Reaver's shipped starter hand is Studio-authored, so a range suite that needs a plain
// Core Strike hands itself one by what the card is (card-picks), never by a card id.
import { PickCard } from './card-picks.mjs';

const STRIKE_PICK = Object.freeze({
    type: 'attack',
    withOps: ['damage'],
});
const DEFAULT_COPIES = 3;
const INSTANCE_PREFIX = 'fixture-strike-';

function fixtureCount(combat)
{
    return Object.values(combat.piles)
        .flat()
        .filter(card => card.instanceId?.startsWith(INSTANCE_PREFIX)).length;
}

// The id of the plain attack the pick resolves to, for a suite that also builds its own instance.
export function StarterStrikeId(registries)
{
    return PickCard(registries, STRIKE_PICK).id;
}

// Fresh un-upgraded Strike instances placed in the hand; returns them in order.
export function HandStarterStrikes(combat, copies = DEFAULT_COPIES)
{
    const cardId = StarterStrikeId(combat.registries);
    const first = fixtureCount(combat);
    const added = [];
    for (let index = 0; index < copies; index += 1)
    {
        const instance = {
            cardId,
            instanceId: `${INSTANCE_PREFIX}${first + index}`,
            upgraded: false,
        };
        combat.piles.hand.push(instance);
        added.push(instance);
    }
    return added;
}

// One Strike in hand: the combat's first fixture Strike, handed on first use.
export function HandStrike(combat)
{
    const existing = combat.piles.hand.find(card => card.instanceId?.startsWith(INSTANCE_PREFIX));
    return existing ?? HandStarterStrikes(combat)[0];
}
