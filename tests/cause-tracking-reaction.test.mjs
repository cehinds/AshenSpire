import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { dispatch } from '../src/engine/combat.js';
import {
    CauseChain,
    CauseIdOf,
    EnableCauseTracking,
} from '../src/engine/causeTracking.js';
import { bandsFight } from './helpers/bands-fight.mjs';

const REACTING_CLASS = 'rogue';
const STAMINA = 40;

// The first card of the class whose hand makes ending the turn offer the player a reaction.
function fightWithPendingReaction()
{
    const cardIds = contentBundle.cards
        .filter((card) => card.class === REACTING_CLASS)
        .map((card) => card.id);
    for (const cardId of cardIds)
    {
        const combat = tryReactionFight(cardId);
        if (combat?.pendingReaction)
        {
            return combat;
        }
    }
    return null;
}

function tryReactionFight(cardId)
{
    try
    {
        const combat = bandsFight({
            hand: [cardId, cardId],
            classId: REACTING_CLASS,
            stamina: STAMINA,
        });
        combat.player.reactionsEnabled = true;
        EnableCauseTracking(combat);
        dispatch(combat, {type: 'endTurn'});
        return combat;
    }
    catch
    {
        return null;
    }
}

test('an action left waiting by a reaction keeps its cause when it resumes', () =>
{
    const combat = fightWithPendingReaction();
    assert.ok(combat, 'some hand must pause the turn on a reaction');
    const waiting = combat.queue.map((action) => CauseIdOf(combat, action));
    assert.ok(waiting.length > 0);
    assert.ok(waiting.every((id) => Number.isInteger(id)));
    const {events} = dispatch(combat, {
        type: 'chooseReaction',
        offerId: combat.pendingReaction.id,
        optionId: null,
    });
    const damage = events.find((event) => event.type === 'damageDealt');
    const chain = CauseChain(combat, damage);
    assert.equal(chain[0].label.type, 'endTurn');
    assert.ok(chain.some((entry) => entry.id === waiting[0]));
    assert.ok(chain.every((entry) => entry.label.type !== 'chooseReaction'));
});
