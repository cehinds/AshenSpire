// An enemy's guaranteed reaction opens for nested damage as it does for the same damage at the top.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import fixture from './fixtures/card-analysis-nested.json' with { type: 'json' };

const { reaction } = fixture;
const FIRST = 0;

function startFight(strike)
{
    const enemies = contentBundle.enemies.map(enemy => (
        enemy.id === reaction.enemyBaseId
            ? {
                ...enemy,
                firstMove: reaction.attackMoveId,
                moves: structuredClone(reaction.moves),
            }
            : enemy
    ));
    const base = createRegistries({
        ...contentBundle,
        enemies,
    });
    const source = contentBundle.cards.find(card => card.type === reaction.baseCardType);
    const card = {
        ...base.cards.get(source.id),
        id: reaction.cardId,
        effects: structuredClone(strike.effects),
    };
    const registries = {
        ...base,
        cards: {
            ...base.cards,
            get: id => (id === reaction.cardId ? card : base.cards.get(id)),
        },
    };
    return createCombat({
        registries,
        rng: createRng(reaction.seed),
        combatExpansionVersion: reaction.expansionVersion,
        reactionRulesVersion: reaction.reactionRulesVersion,
        enemyIds: [reaction.enemyBaseId],
        player: {
            ...reaction.player,
            deck: [
                {
                    cardId: reaction.cardId,
                    instanceId: reaction.instanceId,
                    upgraded: false,
                },
            ],
        },
    });
}

function stackedReaction(strike)
{
    const combat = startFight(strike);
    const out = dispatch(combat, {
        type: reaction.playCommand,
        cardInstanceId: reaction.instanceId,
        targetId: combat.enemies[FIRST].id,
    });
    return out.events.some(event => event.type === reaction.stackedEvent);
}

test('the plain strike opens the enemy reaction (control)', () =>
{
    assert.equal(stackedReaction(fixture.plainStrike), true);
});

test('the same damage inside a repeat opens it too', () =>
{
    assert.equal(stackedReaction(fixture.wrappedStrike), true);
});

test('a repeat whose if is unmet plans no contact, so no reaction opens', () =>
{
    assert.equal(stackedReaction(fixture.gatedWrappedStrike), false);
});

test('damage inside an if/else opens the enemy reaction too', () =>
{
    assert.equal(stackedReaction(fixture.ifElseStrike), true);
});
