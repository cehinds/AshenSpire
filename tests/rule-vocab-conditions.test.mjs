// The compare condition, its value sources, tagOn, inZone and macros, on fixture cards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { evalPredicate } from '../src/engine/triggers.js';
import { ValueSourceHandlers } from '../src/engine/valueSources.js';
import {
    AssertVocabHandlers,
    VALUE_SCOPES,
    VOCAB_KINDS,
    VocabScoped,
} from '../src/model/ruleVocab.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-triggers.json', import.meta.url)));
const CARD_TAG_FAMILY = 'card';
const ENEMY_IDS = ['wanderingSoldier'];
const PLAIN_ID = 'fixture.trigger.plain';
const COSTLY_ID = 'fixture.cond.costly';
const VARIABLE_ID = 'fixture.cond.variable';
const MIXED_VARIABLE_ID = 'fixture.cond.variableMixed';
const WATCH_ID = 'fixture.cond.compareWatch';
const GATED_ID = 'fixture.cond.effectGate';
const MOVER_ID = fixture.playerId;
const FIXTURE_TAG = fixture.tags[0];
const FIXTURE_KIND = 'skill';
const MOVER_BLOCK = 1;
const WATCH_BLOCK = 3;
const THRESHOLD = 3;

const countOf = (fields) => ({ f: 'count', zone: 'hand', of: 'owner', ...fields });
const compareTo = (source, operator, value) => ({ p: 'compare', args: [source, operator, value] });

const baseCard = fixture.cards.find((card) => card.id === PLAIN_ID);
const costlyCard = {
    ...baseCard,
    id: COSTLY_ID,
    cost: 2,
    staminaCost: 2,
};
const variableCard = {
    ...baseCard,
    id: VARIABLE_ID,
    cost: 'X',
    staminaCost: 'X',
};
// An X price in one cost field beside a numeric 0 in another: still a variable cost.
const mixedVariableCard = {
    ...baseCard,
    id: MIXED_VARIABLE_ID,
    cost: 'X',
    staminaCost: 0,
};
const watchCard = {
    ...baseCard,
    id: WATCH_ID,
    triggers: [
        {
            on: 'cardPlayed',
            if: {
                p: 'compare',
                args: [{ f: 'count', zone: 'hand', of: 'owner', tag: FIXTURE_TAG }, 'ge', THRESHOLD],
            },
            do: [{ op: 'block', target: 'self', amount: WATCH_BLOCK }],
        },
    ],
};

const gatedCard = {
    ...baseCard,
    id: GATED_ID,
    triggers: [
        {
            on: 'blockGained',
            limitPerTurn: 1,
            do: [
                {
                    op: 'block',
                    target: 'self',
                    amount: WATCH_BLOCK,
                    if: compareTo({ f: 'eventValue', field: 'amount' }, 'gt', 0),
                },
            ],
        },
    ],
};

function registriesWithFixtures()
{
    const cards = [...contentBundle.cards, ...fixture.cards, costlyCard, variableCard, mixedVariableCard, watchCard, gatedCard];
    const added = [costlyCard, variableCard, mixedVariableCard, watchCard, gatedCard].flatMap((card) => fixture.tags.map((tagId) => (
        {
            family: CARD_TAG_FAMILY,
            scope: '',
            objectId: card.id,
            tagId,
        }
    )));
    const tagRows = fixture.cards.flatMap((card) => fixture.tags.map((tagId) => (
        {
            family: CARD_TAG_FAMILY,
            scope: '',
            objectId: card.id,
            tagId,
        }
    )));
    return createRegistries({
        ...contentBundle,
        cards,
        tagging: [...contentBundle.tagging, ...tagRows, ...added],
    });
}

function ref(cardId, index)
{
    return {
        instanceId: `${cardId}#${index}`,
        cardId,
        upgraded: false,
    };
}

function startFight(handIds = [])
{
    const registries = registriesWithFixtures();
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: createRng(9),
        enemyIds: ENEMY_IDS,
        player: {
            classId: 'reaver',
            hp: 500,
            maxHp: 500,
            maxStamina: 50,
            stamina: 40,
            maxMana: 50,
            mana: 40,
            energyMax: 50,
            drawPerTurn: 5,
            deck: Array.from({ length: 10 }, (unused, index) => ref(MOVER_ID, `deck${index}`)),
        },
    });
    combat.piles.hand = handIds.map((cardId, index) => ref(cardId, index));
    combat.player.block = 0;
    return combat;
}

function holds(combat, condition, extra = {})
{
    return evalPredicate(
        combat,
        condition,
        {
            owner: combat.player,
            target: combat.enemies[0],
            event: {},
            ...extra,
        },
    );
}


test('the shipped condition value sources all have handlers', () =>
{
    const vocab = VocabScoped(VOCAB_KINDS.values, VALUE_SCOPES.condition);
    assert.doesNotThrow(() => AssertVocabHandlers(VOCAB_KINDS.values, ValueSourceHandlers(), vocab));
    const named = new Set(vocab.values.map((entry) => entry.handler));
    assert.deepEqual(Object.keys(ValueSourceHandlers()).filter((id) => !named.has(id)), []);
});

test('compare reads number literals on either side with every operator', () =>
{
    const combat = startFight();
    assert.equal(holds(combat, { p: 'compare', args: [2, 'lt', 3] }), true);
    assert.equal(holds(combat, { p: 'compare', args: [3, 'le', 3] }), true);
    assert.equal(holds(combat, { p: 'compare', args: [3, 'eq', 3] }), true);
    assert.equal(holds(combat, { p: 'compare', args: [3, 'ne', 3] }), false);
    assert.equal(holds(combat, { p: 'compare', args: [4, 'ge', 3] }), true);
    assert.equal(holds(combat, { p: 'compare', args: [3, 'gt', 3] }), false);
});

test('count reads a zone and filters by tag, type and cost', () =>
{
    const combat = startFight([PLAIN_ID, PLAIN_ID, COSTLY_ID]);
    assert.equal(holds(combat, compareTo(countOf({}), 'eq', 3)), true);
    assert.equal(holds(combat, compareTo(countOf({ tag: FIXTURE_TAG }), 'eq', 3)), true);
    assert.equal(holds(combat, compareTo(countOf({ tag: 'fixture.noSuchTag' }), 'eq', 0)), true);
    assert.equal(holds(combat, compareTo(countOf({ type: FIXTURE_KIND }), 'eq', 3)), true);
    assert.equal(holds(combat, compareTo(countOf({ cost: { op: 'ge', value: 2 } }), 'eq', 1)), true);
    assert.equal(holds(combat, compareTo(countOf({ cost: { op: 'lt', value: 2 } }), 'eq', 2)), true);
});

test('a variable-cost card is counted without a cost filter and matches no cost filter', () =>
{
    const combat = startFight([PLAIN_ID, VARIABLE_ID]);
    assert.equal(holds(combat, compareTo(countOf({}), 'eq', 2)), true);
    for (const operator of ['lt', 'le', 'eq', 'ne', 'ge', 'gt'])
    {
        const filtered = countOf({ cost: { op: operator, value: 0 } });
        const expected = operator === 'le' || operator === 'eq' || operator === 'ge' ? 1 : 0;
        assert.equal(holds(combat, compareTo(filtered, 'eq', expected)), true, operator);
    }
});

test('an X cost beside a numeric cost field still matches no cost filter', () =>
{
    const combat = startFight([MIXED_VARIABLE_ID]);
    assert.equal(holds(combat, compareTo(countOf({}), 'eq', 1)), true);
    for (const operator of ['lt', 'le', 'eq', 'ne', 'ge', 'gt'])
    {
        const filtered = countOf({ cost: { op: operator, value: 0 } });
        assert.equal(holds(combat, compareTo(filtered, 'eq', 0)), true, operator);
    }
});

test('count reads each zone, and any equals owner when nothing else holds cards', () =>
{
    const combat = startFight([PLAIN_ID]);
    combat.piles.discard = [ref(PLAIN_ID, 'd1'), ref(PLAIN_ID, 'd2')];
    combat.piles.exhaust = [];
    assert.equal(holds(combat, compareTo(countOf({ zone: 'discard' }), 'eq', 2)), true);
    assert.equal(holds(combat, compareTo(countOf({ zone: 'exhaust' }), 'eq', 0)), true);
    assert.equal(holds(combat, compareTo(countOf({ zone: 'draw' }), 'eq', combat.piles.draw.length)), true);
    assert.equal(holds(combat, compareTo(countOf({ zone: 'discard', of: 'any' }), 'eq', 2)), true);
});

test('a value that cannot be resolved makes the compare false and never throws', () =>
{
    const combat = startFight([PLAIN_ID]);
    const unresolved = [
        countOf({ zone: 'noSuchZone' }),
        countOf({ of: 'opponent' }),
        countOf({ cost: null }),
        countOf({ cost: 'cheap' }),
        countOf({ cost: { op: 'ge' } }),
        { f: 'stat', of: 'self', key: 'noSuchAttribute' },
        { f: 'resource', of: 'self', key: 'noSuchPool' },
        { f: 'hpPct', of: 'source' },
        { f: 'statusStacks', of: 'nobody', status: 'anything' },
        { f: 'eventValue', field: 'noSuchField' },
        { f: 'noSuchSource' },
        'not a value',
    ];
    for (const source of unresolved)
    {
        for (const operator of ['lt', 'le', 'eq', 'ne', 'ge', 'gt'])
        {
            assert.equal(holds(combat, compareTo(source, operator, 0)), false, JSON.stringify(source));
        }
    }
    assert.equal(holds(combat, { p: 'compare', args: [1, 'eq'] }), false);
    assert.equal(holds(combat, compareTo({ f: 'stat', of: 'target', key: 'k' }, 'eq', 0), { target: null }), false);
});

test('stat, resource, hpPct, statusStacks, turn and eventValue read their sources', () =>
{
    const combat = startFight();
    combat.player.attributes = { fixtureAttribute: 4 };
    combat.player.hp = 7;
    combat.player.maxHp = 12;
    combat.player.block = 5;
    combat.player.stamina = 3;
    combat.player.mana = 9;
    combat.player.statuses = { fixtureStatus: { stacks: 6 } };
    combat.turn = 4;
    const is = (source, value, extra) => holds(combat, compareTo(source, 'eq', value), extra);
    assert.equal(is({ f: 'stat', of: 'self', key: 'fixtureAttribute' }, 4), true);
    assert.equal(is({ f: 'resource', of: 'self', key: 'hp' }, 7), true);
    assert.equal(is({ f: 'resource', of: 'self', key: 'sp' }, 3), true);
    assert.equal(is({ f: 'resource', of: 'self', key: 'mp' }, 9), true);
    assert.equal(is({ f: 'resource', of: 'self', key: 'block' }, 5), true);
    assert.equal(is({ f: 'hpPct', of: 'self' }, 58), true);
    assert.equal(is({ f: 'statusStacks', of: 'self', status: 'fixtureStatus' }, 6), true);
    assert.equal(is({ f: 'statusStacks', of: 'self', status: 'fixtureOther' }, 0), true);
    assert.equal(is({ f: 'turn' }, 4), true);
    assert.equal(is({ f: 'eventValue', field: 'amount' }, 9, { event: { amount: 9 } }), true);
    assert.equal(is({ f: 'eventValue', field: 'amount' }, 9, { event: { amount: '9' } }), false);
    assert.equal(is({ f: 'stat', of: 'target', key: 'fixtureAttribute' }, 4), false);
});

test('source and target entities read from the event and the trigger', () =>
{
    const combat = startFight();
    const [enemy] = combat.enemies;
    enemy.hp = 1;
    enemy.maxHp = 4;
    const fromEnemy = { event: { sourceId: enemy.id } };
    assert.equal(holds(combat, compareTo({ f: 'hpPct', of: 'source' }, 'eq', 25), fromEnemy), true);
    assert.equal(holds(combat, compareTo({ f: 'hpPct', of: 'target' }, 'eq', 25)), true);
});

test('tagOn reads a card from the event and an entity from its definition', () =>
{
    const combat = startFight();
    const event = { cardTags: [FIXTURE_TAG] };
    assert.equal(holds(combat, { p: 'tagOn', of: 'card', tag: FIXTURE_TAG }, { event }), true);
    assert.equal(holds(combat, { p: 'tagOn', of: 'card', tag: 'fixture.noSuchTag' }, { event }), false);
    const [enemy] = combat.enemies;
    const [enemyTag] = combat.registries.enemies.get(enemy.enemyId).tags || [];
    if (enemyTag)
    {
        assert.equal(holds(combat, { p: 'tagOn', of: 'target', tag: enemyTag }), true);
        assert.equal(
            holds(combat, { p: 'tagOn', of: 'source', tag: enemyTag }, { event: { sourceId: enemy.id } }),
            true,
        );
        assert.equal(holds(combat, { p: 'entityTagIs', of: 'target', tag: enemyTag }), true);
    }
    assert.equal(holds(combat, { p: 'tagOn', of: 'target', tag: 'fixture.noSuchTag' }), false);
    assert.equal(holds(combat, { p: 'tagOn', of: 'source', tag: enemyTag }), false);
});

test('inZone finds the trigger card or the event card in a zone', () =>
{
    const combat = startFight([PLAIN_ID]);
    const [card] = combat.piles.hand;
    const own = { selfCard: card.instanceId };
    const fromEvent = { event: { cardInstanceId: card.instanceId } };
    const inZone = (cardRef, zone, of = 'owner') => ({ p: 'inZone', card: cardRef, zone, of });
    assert.equal(holds(combat, inZone('self', 'hand'), own), true);
    assert.equal(holds(combat, inZone('self', 'discard'), own), false);
    assert.equal(holds(combat, inZone('event', 'hand'), fromEvent), true);
    assert.equal(holds(combat, inZone('self', 'hand', 'any'), own), true);
    assert.equal(holds(combat, inZone('self', 'hand', 'opponent'), own), false);
    assert.equal(holds(combat, inZone('self', 'noSuchZone'), own), false);
    assert.equal(holds(combat, inZone('self', 'hand')), false);
    combat.piles.discard.push(combat.piles.hand.splice(0)[0]);
    assert.equal(holds(combat, inZone('self', 'discard'), own), true);
    assert.equal(holds(combat, inZone('self', 'hand'), own), false);
});

test('all, any and not compose with every new condition', () =>
{
    const combat = startFight([PLAIN_ID, PLAIN_ID]);
    const [card] = combat.piles.hand;
    const extra = { selfCard: card.instanceId, event: { cardTags: [FIXTURE_TAG], amount: 5 } };
    const twoInHand = compareTo(countOf({}), 'eq', 2);
    const tagged = { p: 'tagOn', of: 'card', tag: FIXTURE_TAG };
    const heldCard = { p: 'inZone', card: 'self', zone: 'hand', of: 'owner' };
    assert.equal(holds(combat, { p: 'all', preds: [twoInHand, tagged, heldCard] }, extra), true);
    assert.equal(holds(combat, { p: 'not', pred: { p: 'all', preds: [twoInHand, tagged] } }, extra), false);
    const never = compareTo({ f: 'eventValue', field: 'amount' }, 'gt', 9);
    assert.equal(holds(combat, { p: 'any', preds: [never, { p: 'not', pred: heldCard }, tagged] }, extra), true);
    assert.equal(holds(combat, { p: 'any', preds: [never, { p: 'not', pred: heldCard }] }, extra), false);
});

test('an unknown macro reference is refused when it is evaluated', () =>
{
    assert.throws(() => holds(startFight(), { p: 'macro', id: 'fixtureNoSuchMacro' }), /Unknown condition macro/);
});

function playMover(combat)
{
    const mover = ref(MOVER_ID, `play${combat.eventLog.length}`);
    combat.piles.hand.push(mover);
    dispatch(combat, { type: 'playCard', cardInstanceId: mover.instanceId });
}

test('a seeded fight: a compare over a hand count fires the trigger only when it holds', () =>
{
    const crowded = startFight([WATCH_ID, PLAIN_ID, PLAIN_ID]);
    playMover(crowded);
    assert.equal(crowded.player.block, MOVER_BLOCK + WATCH_BLOCK);
    const sparse = startFight([WATCH_ID]);
    playMover(sparse);
    assert.equal(sparse.player.block, MOVER_BLOCK);
    const again = startFight([WATCH_ID, PLAIN_ID, PLAIN_ID]);
    playMover(again);
    assert.deepEqual(again.eventLog, crowded.eventLog);
});

test('an effect-level gate reads the triggering event from the queued action meta', () =>
{
    const combat = startFight();
    const gate = compareTo({ f: 'eventValue', field: 'amount' }, 'gt', 0);
    const atEffect = (amount) => (
        {
            owner: combat.player,
            source: combat.player,
            target: combat.enemies[0],
            meta: { event: { type: 'blockGained', amount } },
        }
    );
    assert.equal(evalPredicate(combat, gate, atEffect(2)), true);
    assert.equal(evalPredicate(combat, gate, atEffect(0)), false);
    const heldCard = { p: 'inZone', card: 'self', zone: 'hand', of: 'owner' };
    combat.piles.hand = [ref(PLAIN_ID, 0)];
    const withCard = { ...atEffect(1), meta: { selfCard: combat.piles.hand[0].instanceId } };
    assert.equal(evalPredicate(combat, heldCard, withCard), true);
});

test('a seeded fight: an effect gated on the event amount fires for a positive amount', () =>
{
    const combat = startFight([GATED_ID]);
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK + WATCH_BLOCK);
});

test('stat reads an attribute, then a derived rating, from the vocabulary table order', () =>
{
    const combat = startFight();
    combat.player.attributes = { fixtureShared: 2, fixtureAttribute: 4 };
    combat.player.ratings = { fixtureShared: 9, fixtureRating: 7 };
    const is = (key, value) => holds(combat, compareTo({ f: 'stat', of: 'self', key }, 'eq', value));
    assert.equal(is('fixtureAttribute', 4), true);
    assert.equal(is('fixtureRating', 7), true);
    assert.equal(is('fixtureShared', 2), true);
    assert.equal(holds(combat, compareTo({ f: 'stat', of: 'self', key: 'fixtureNone' }, 'ge', 0)), false);
});

test('the derived ratings a configured fight holds are readable as stats', () =>
{
    const combat = startFight();
    combat.player.ratings = { ar: 3, dr: 1, pr: 0 };
    const is = (key, value) => holds(combat, compareTo({ f: 'stat', of: 'self', key }, 'eq', value));
    assert.equal(is('ar', 3), true);
    assert.equal(is('dr', 1), true);
    assert.equal(is('pr', 0), true);
});

test('a cost filter prices cards by the holder registries own charge rules', () =>
{
    const charge = contentBundle.balance.cardCharge;
    const pricedCard = { ...baseCard, id: 'fixture.cond.priced', spPrice: 4, staminaCost: 1 };
    const registries = createRegistries({
        ...contentBundle,
        cards: [...contentBundle.cards, ...fixture.cards, pricedCard],
        tagging: [
            ...contentBundle.tagging,
            ...fixture.tags.map((tagId) => (
                {
                    family: CARD_TAG_FAMILY,
                    scope: '',
                    objectId: pricedCard.id,
                    tagId,
                }
            )),
        ],
        balance: {
            ...contentBundle.balance,
            cardCharge: {
                ...charge,
                chargedCostField: { ...charge.chargedCostField, sp: 'spPrice' },
                costFields: { ...charge.costFields, spPrice: 'SP Price' },
            },
        },
    });
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: createRng(9),
        enemyIds: ENEMY_IDS,
        player: {
            classId: 'reaver',
            hp: 500,
            maxHp: 500,
            maxStamina: 50,
            stamina: 40,
            maxMana: 50,
            mana: 40,
            energyMax: 50,
            drawPerTurn: 5,
            deck: [],
        },
    });
    combat.piles.hand = [ref(pricedCard.id, 0)];
    assert.equal(holds(combat, compareTo(countOf({ cost: { op: 'eq', value: 4 } }), 'eq', 1)), true);
    assert.equal(holds(combat, compareTo(countOf({ cost: { op: 'eq', value: 1 } }), 'eq', 0)), true);
});
