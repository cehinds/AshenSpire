import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import cases from './fixtures/reaction-grants.json' with { type: 'json' };

const TAGGING_FAMILY = 'card';

function relicWith(grants)
{
    return {
        id: cases.relicId,
        name: 'Fixture Adept Relic',
        rarity: 'common',
        textTemplate: 'Fixture.',
        reactionGrants: grants,
    };
}

function fixture({ grants = null, stance = null, cardIds, taggedReaction = false })
{
    const reactionTagging = taggedReaction
        ? cardIds.map((objectId) => ({
            family: TAGGING_FAMILY,
            scope: '',
            objectId,
            tagId: cases.reactionTag,
        }))
        : [];
    const registries = createRegistries({
        ...contentBundle,
        relics: grants ? [...contentBundle.relics, relicWith(grants)] : contentBundle.relics,
        tagging: [...contentBundle.tagging, ...reactionTagging],
        enemies: contentBundle.enemies.map((enemy) => (enemy.id === cases.enemyId
            ? { ...enemy, ...cases.enemyPatch }
            : enemy)),
    });
    const combat = createCombat({
        registries,
        rng: createRng(cases.seed),
        combatExpansionVersion: 2,
        reactionRulesVersion: 2,
        enemyIds: [cases.enemyId],
        player: {
            ...cases.player,
            drawPerTurn: cardIds.length,
            relicIds: grants ? [cases.relicId] : [],
            deck: cardIds.map((cardId, index) => ({ cardId, instanceId: `r${index}`, upgraded: false })),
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
    dispatch(combat, { type: 'endTurn' });
    return (combat.pendingReaction?.options || []).map((option) => option.cardId);
}

const inDefend = { p: 'inStance', stance: cases.stance };
const attackCards = { p: 'cardTypeIs', type: cases.grantedType };
const physicalCards = { p: 'cardTagIs', tag: cases.physicalTag };

test('a grant makes a matching hand card reaction-eligible only while its condition holds', () =>
{
    const grants = [{ cards: attackCards, if: inDefend }];
    const granted = fixture({ grants, stance: cases.stance, cardIds: [cases.strikeId] });
    assert.deepEqual(offeredCardIds(granted), [cases.strikeId]);

    const outOfStance = fixture({ grants, stance: null, cardIds: [cases.strikeId] });
    assert.deepEqual(offeredCardIds(outOfStance), []);
});

test('without the carrier the same card in the same stance is not a reaction', () =>
{
    const bare = fixture({ stance: cases.stance, cardIds: [cases.strikeId] });
    assert.deepEqual(offeredCardIds(bare), []);
});

test('a card the grant does not match is not offered', () =>
{
    const skillCards = { p: 'cardTypeIs', type: cases.otherType };
    const grants = [{ cards: skillCards, if: inDefend }];
    const other = fixture({ grants, stance: cases.stance, cardIds: [cases.strikeId] });
    assert.deepEqual(offeredCardIds(other), []);
});

test('a grant without a state condition is always active, and all/any compose', () =>
{
    const both = { p: 'all', preds: [attackCards, physicalCards] };
    const neither = { p: 'any', preds: [{ p: 'cardTagIs', tag: cases.missingTag }, both] };
    const open = fixture({ grants: [{ cards: neither }], cardIds: [cases.strikeId] });
    assert.deepEqual(offeredCardIds(open), [cases.strikeId]);

    const wrong = { p: 'all', preds: [attackCards, { p: 'cardTagIs', tag: cases.missingTag }] };
    const closed = fixture({ grants: [{ cards: wrong }], cardIds: [cases.strikeId] });
    assert.deepEqual(offeredCardIds(closed), []);
});

test('a granted reaction costs what the same trait:reaction card costs', () =>
{
    const grants = [{ cards: attackCards, if: inDefend }];
    const granted = fixture({ grants, stance: cases.stance, cardIds: [cases.strikeId] });
    const tagged = fixture({ stance: cases.stance, cardIds: [cases.strikeId], taggedReaction: true });
    dispatch(granted, { type: 'endTurn' });
    dispatch(tagged, { type: 'endTurn' });
    const costsOf = (combat) => combat.pendingReaction.options.map((option) => [
        option.staminaCost,
        option.manaCost,
    ]);
    assert.deepEqual(costsOf(granted), costsOf(tagged));
});
