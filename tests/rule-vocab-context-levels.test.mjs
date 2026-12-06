// Every condition that reads the firing event answers the same at trigger level (the event on the
// gate context) and effect level (the event in the queued action's meta).
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { evalPredicate } from '../src/engine/triggers.js';

const ENEMY_IDS = ['wanderingSoldier'];
const FIXTURE_TAG = 'fixture.contextTag';
const FIXTURE_STATUS = 'fixture.contextStatus';
const CARD_INSTANCE = 'fixture.context#1';
const HAND_CARD = { instanceId: CARD_INSTANCE, cardId: 'fixture.context', upgraded: false };

function startFight()
{
    const registries = createRegistries(contentBundle);
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: createRng(9),
        enemyIds: ENEMY_IDS,
        player: {
            classId: 'reaver',
            hp: 100,
            maxHp: 100,
            maxStamina: 10,
            stamina: 10,
            maxMana: 10,
            mana: 10,
            energyMax: 10,
            drawPerTurn: 5,
            deck: [],
        },
    });
    combat.piles.hand = [HAND_CARD];
    return combat;
}

const compareEventValue = (field, operator, value) => (
    { p: 'compare', args: [{ f: 'eventValue', field }, operator, value] }
);

// [name, condition, event, expected answer, extra context]
const CASES = [
    ['tagOn card', { p: 'tagOn', of: 'card', tag: FIXTURE_TAG }, { cardTags: [FIXTURE_TAG] }, true],
    ['tagOn card, other tag', { p: 'tagOn', of: 'card', tag: FIXTURE_TAG }, { cardTags: [] }, false],
    ['cardTagIs', { p: 'cardTagIs', tag: FIXTURE_TAG }, { cardTags: [FIXTURE_TAG] }, true],
    ['eventValue positive', compareEventValue('amount', 'gt', 0), { amount: 2 }, true],
    ['eventValue zero', compareEventValue('amount', 'gt', 0), { amount: 0 }, false],
    ['eventValue missing', compareEventValue('amount', 'gt', 0), {}, false],
    ['inZone event card', { p: 'inZone', card: 'event', zone: 'hand', of: 'owner' }, { cardInstanceId: CARD_INSTANCE }, true],
    ['inZone event card elsewhere', { p: 'inZone', card: 'event', zone: 'discard', of: 'owner' }, { cardInstanceId: CARD_INSTANCE }, false],
    ['eventIsAttack', { p: 'eventIsAttack' }, { isAttack: true }, true],
    ['eventStatusIs', { p: 'eventStatusIs', status: FIXTURE_STATUS }, { status: FIXTURE_STATUS }, true],
    ['cardTypeIs', { p: 'cardTypeIs', type: 'skill' }, { cardType: 'skill' }, true],
    ['cardAbilityKindIs', { p: 'cardAbilityKindIs', kind: 'spell' }, { abilityKind: 'spell' }, true],
    ['cardTargetsAllEnemies', { p: 'cardTargetsAllEnemies' }, { cardTargetsAllEnemies: true }, true],
    ['hpDamagePositive', { p: 'hpDamagePositive' }, { type: 'damageDealt', amount: 5, blocked: 1 }, true],
    ['healPositive', { p: 'healPositive' }, { type: 'healed', amount: 3 }, true],
    ['manaPositive', { p: 'manaPositive' }, { type: 'manaRestored', amount: 0 }, false],
    ['eventChargeConsumed', { p: 'eventChargeConsumed', key: 'fixtureKey' }, { type: 'cardChargeConsumed', keys: ['fixtureKey'] }, true],
    ['eventDiscardExplicit', { p: 'eventDiscardExplicit' }, { type: 'cardDiscarded', explicit: true, reason: 'effect' }, true],
    ['nested in all and not', {
        p: 'all',
        preds: [compareEventValue('amount', 'ge', 1), { p: 'not', pred: { p: 'eventIsAttack' } }],
    }, { amount: 1 }, true],
];

function contexts(combat, event)
{
    const base = {
        owner: combat.player,
        target: combat.enemies[0],
    };
    return {
        trigger: {
            ...base,
            event,
            selfCard: CARD_INSTANCE,
        },
        effect: {
            ...base,
            source: combat.player,
            meta: {
                event,
                selfCard: CARD_INSTANCE,
            },
        },
    };
}

for (const [name, condition, event, expected] of CASES)
{
    test(`${name} answers the same at trigger level and effect level`, () =>
    {
        const combat = startFight();
        const { trigger, effect } = contexts(combat, event);
        assert.equal(evalPredicate(combat, condition, trigger), expected, 'trigger level');
        assert.equal(evalPredicate(combat, condition, effect), expected, 'effect level');
    });
}

test('inZone self and a source entity read the same at both levels', () =>
{
    const combat = startFight();
    const [enemy] = combat.enemies;
    enemy.hp = 1;
    enemy.maxHp = 4;
    const { trigger, effect } = contexts(combat, { sourceId: enemy.id });
    const held = { p: 'inZone', card: 'self', zone: 'hand', of: 'owner' };
    const sourceHealth = { p: 'compare', args: [{ f: 'hpPct', of: 'source' }, 'eq', 25] };
    for (const context of [trigger, effect])
    {
        assert.equal(evalPredicate(combat, held, context), true);
        assert.equal(evalPredicate(combat, sourceHealth, context), true);
    }
});

test('a source-less event has no source at either level, and no event falls back to the action source', () =>
{
    const combat = startFight();
    const fullHealth = { p: 'compare', args: [{ f: 'hpPct', of: 'source' }, 'eq', 100] };
    const { trigger, effect } = contexts(combat, { type: 'combatStart' });
    assert.equal(evalPredicate(combat, fullHealth, trigger), false, 'trigger level');
    assert.equal(evalPredicate(combat, fullHealth, effect), false, 'effect level');
    const noEvent = {
        owner: combat.player,
        source: combat.player,
        target: combat.enemies[0],
    };
    assert.equal(evalPredicate(combat, fullHealth, noEvent), true, 'no event: the action source');
    const [enemy] = combat.enemies;
    const named = contexts(combat, { type: 'damageDealt', sourceId: enemy.id });
    assert.equal(evalPredicate(combat, fullHealth, named.effect), true, 'a named source still reads');
});
