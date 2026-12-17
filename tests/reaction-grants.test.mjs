// A carrier's reactionGrants make matching hand cards reaction-eligible. Cases are data in
// tests/fixtures/reaction-grants.json; the card is picked by type, never named.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import cases from './fixtures/reaction-grants.json' with { type: 'json' };

const { titles, grants } = cases;
const matchesPick = (card) => Object.entries(cases.pick)
    .every(([key, value]) => card[key] === value);
const cardId = contentBundle.cards.find(matchesPick).id;

function relicWith(carried)
{
    return {
        ...cases.relic,
        reactionGrants: carried,
    };
}

function reactionTags()
{
    return [
        {
            family: cases.taggingFamily,
            scope: '',
            objectId: cardId,
            tagId: cases.reactionTag,
        },
    ];
}

function patchedEnemy(enemy)
{
    return enemy.id === cases.enemyId
        ? { ...enemy, ...cases.enemyPatch }
        : enemy;
}

function fixture({ carried = null, stance = false, taggedReaction = false })
{
    const registries = createRegistries({
        ...contentBundle,
        relics: carried ? [...contentBundle.relics, relicWith(carried)] : contentBundle.relics,
        tagging: [...contentBundle.tagging, ...(taggedReaction ? reactionTags() : [])],
        enemies: contentBundle.enemies.map(patchedEnemy),
    });
    const combat = createCombat({
        registries,
        rng: createRng(cases.seed),
        ...cases.versions,
        enemyIds: [cases.enemyId],
        player: {
            ...cases.player,
            drawPerTurn: 1,
            relicIds: carried ? [cases.relic.id] : [],
            deck: [{ cardId, instanceId: cases.instancePrefix + 0, upgraded: false }],
        },
    });
    combat.player.block = cases.player.hp;
    combat.player.combatStance = stance ? structuredClone(cases.combatStance) : null;
    for (const enemy of combat.enemies)
    {
        enemy.intentRevealed = false;
        enemy.ratings = cases.enemyRatings;
    }
    return combat;
}

function offeredCardIds(combat)
{
    dispatch(combat, cases.endTurn);
    return (combat.pendingReaction?.options || []).map((option) => option.cardId);
}

function costsOf(combat)
{
    return combat.pendingReaction.options.map((option) => [option.staminaCost, option.manaCost]);
}

test(titles.gated, () =>
{
    const granted = fixture({ carried: grants.gated, stance: true });
    assert.deepEqual(offeredCardIds(granted), [cardId]);
    const outOfStance = fixture({ carried: grants.gated, stance: false });
    assert.deepEqual(offeredCardIds(outOfStance), []);
});

test(titles.bare, () =>
{
    assert.deepEqual(offeredCardIds(fixture({ stance: true })), []);
});

test(titles.mismatch, () =>
{
    assert.deepEqual(offeredCardIds(fixture({ carried: grants.mismatch, stance: true })), []);
});

test(titles.compose, () =>
{
    assert.deepEqual(offeredCardIds(fixture({ carried: grants.open })), [cardId]);
    assert.deepEqual(offeredCardIds(fixture({ carried: grants.closed })), []);
});

test(titles.costs, () =>
{
    const granted = fixture({ carried: grants.gated, stance: true });
    const tagged = fixture({ stance: true, taggedReaction: true });
    dispatch(granted, cases.endTurn);
    dispatch(tagged, cases.endTurn);
    assert.deepEqual(costsOf(granted), costsOf(tagged));
});
