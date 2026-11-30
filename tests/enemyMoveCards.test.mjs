import test from 'node:test';
import assert from 'node:assert/strict';
import { enemyMoveCards } from '../src/model/enemyMoveCards.js';
import { act1Enemies } from '../src/content/enemies/act1.js';
import { act2Enemies } from '../src/content/enemies/act2.js';
import { act3Enemies } from '../src/content/enemies/act3.js';

const all = [
    ...act1Enemies,
    ...act2Enemies,
    ...act3Enemies,
];
const warden = all.find((e) => e.id === 'fellWarden');
const chargingEnemy = { unlockedMoves: [], pendingMove: { moveId: 'heldBlade', resolveOnTurn: 3 } };
const chargingPreview = { moveId: 'heldBlade', damage: 19, hits: 1, pending: true };

function enemyCard(enemyId, moveId)
{
    return enemyMoveCards(all.find((e) => e.id === enemyId)).find((c) => c.moveId === moveId);
}

test('every enemy move becomes an inactive card without changing its definition', () =>
{
    for (const def of all)
    {
        const before = JSON.stringify(def);
        const cards = enemyMoveCards(def);
        assert.equal(cards.length, Object.keys(def.moves).length);
        for (const card of cards)
        {
            assert(card.detail && card.name && card.meta);
            assert.deepEqual(card.tags, def.moves[card.moveId].tags || []);
            assert.equal(card.active, false);
        }
        assert.equal(JSON.stringify(def), before);
    }
});

test('a charging move is the one active card and shows its preview, delay and charge state', () =>
{
    const before = JSON.stringify({ warden, chargingEnemy, chargingPreview });
    const cards = enemyMoveCards(warden, { enemy: chargingEnemy, preview: chargingPreview });
    assert.equal(cards.filter((c) => c.active).length, 1);
    const heldBlade = cards.find((c) => c.moveId === 'heldBlade');
    assert.match(heldBlade.detail, /19 projected damage.*Delayed 1 turn/);
    assert.match(heldBlade.meta, /Charging/);
    assert.equal(JSON.stringify({ warden, chargingEnemy, chargingPreview }), before);
});

test('a locked move says when it unlocks, and an unlocked one is not locked', () =>
{
    assert.match(enemyCard('fellWarden', 'twinDaggers').meta, /Locked.*50% HP/);
    const unlocked = enemyMoveCards(warden, { enemy: { unlockedMoves: ['twinDaggers'] } });
    assert.equal(unlocked.find((c) => c.moveId === 'twinDaggers').locked, false);
});

test('a staggered preview leaves no card active', () =>
{
    const cards = enemyMoveCards(warden, { preview: { kind: 'staggered', moveId: null } });
    assert.equal(cards.some((c) => c.active), false);
});

test('a status move names the status and the pile it targets', () =>
{
    assert.match(enemyCard('graveWisp', 'curse').detail, /Dazed to Draw \(random\)/);
});

test('move cards print the authored enemy numbers', () =>
{
    const cards = enemyMoveCards(warden, { enemy: chargingEnemy, preview: chargingPreview });
    assert.match(cards.find((c) => c.moveId === 'heldBlade').detail, /8 base Block while charging/);
    assert.match(enemyCard('blightHound', 'lunge').detail, /3 × 2 base damage/);
    assert.match(enemyCard('wanderingSoldier', 'warcry').detail, /Apply 2 Strength to self/);
    assert.match(enemyCard('ashRevenant', 'reform').detail, /Heal self for 6.*6 base Block/);
});
