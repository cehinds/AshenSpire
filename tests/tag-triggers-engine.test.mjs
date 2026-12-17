import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { evalPredicate } from '../src/engine/triggers.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-triggers.json', import.meta.url)));
const MOVER = fixture.cards.find(card => card.id === fixture.playerId);
const TAG_ID = 'custom:fixtureEmber';
const FILTER_TAG = 'custom:fixtureFire';
const CARRIER_ID = 'fixture.tag.carrier';
const OTHER_CARRIER_ID = 'fixture.tag.otherCarrier';
const FIRE_CARD_ID = 'fixture.tag.fireCard';
const ENEMY_IDS = ['wanderingSoldier'];
const TAG_BLOCK = 2;
const MOVER_BLOCK = 1;

const emberTrigger = overrides => (
    {
        on: 'cardPlayed',
        do: [
            {
                op: 'block',
                target: 'self',
                amount: TAG_BLOCK,
            },
        ],
        ...overrides,
    }
);

const CARD_TAG_FAMILY = 'card';
const EXTRA_TAGS = {
    [CARRIER_ID]: [TAG_ID],
    [OTHER_CARRIER_ID]: [TAG_ID],
    [FIRE_CARD_ID]: [FILTER_TAG],
};

function withTags(def)
{
    const own = EXTRA_TAGS[def?.id] || [];
    return def && own.length
        ? {
            ...def,
            tags: [...def.tags, ...own],
        }
        : def;
}

function registriesWith(triggers)
{
    const cards = [MOVER.id, ...Object.keys(EXTRA_TAGS)].map(id => (
        {
            ...MOVER,
            id,
        }
    ));
    const tagging = cards.flatMap(card => fixture.tags.map(tagId => (
        {
            family: CARD_TAG_FAMILY,
            scope: '',
            objectId: card.id,
            tagId,
        }
    )));
    const base = createRegistries({
        ...contentBundle,
        cards: [...contentBundle.cards, ...cards],
        tagging: [...contentBundle.tagging, ...tagging],
    });
    return {
        ...base,
        balance: {
            ...base.balance,
            customTags: {
                tags: [
                    {
                        id: TAG_ID,
                        members: [],
                        triggers,
                    },
                ],
            },
        },
        cards: {
            ...base.cards,
            get: id => withTags(base.cards.get(id)),
        },
    };
}

function ref(cardId, index)
{
    return {
        instanceId: `${cardId}#${index}`,
        cardId,
        upgraded: false,
    };
}

function startFight(registries, handIds)
{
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
            deck: Array.from({ length: 10 }, (unused, index) => ref(MOVER.id, `deck${index}`)),
        },
    });
    combat.piles.hand = handIds.map((cardId, index) => ref(cardId, index));
    combat.player.block = 0;
    return combat;
}

function play(combat, cardId)
{
    const card = ref(cardId, `play${combat.eventLog.length}`);
    combat.piles.hand.push(card);
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: card.instanceId,
    });
}

test('a tag trigger fires for a carrier in hand', () =>
{
    const combat = startFight(registriesWith([emberTrigger({})]), [CARRIER_ID]);
    play(combat, MOVER.id);
    assert.equal(combat.player.block, MOVER_BLOCK + TAG_BLOCK);
});

test('every carrier of the tag fires its own copy', () =>
{
    const combat = startFight(registriesWith([emberTrigger({})]), [CARRIER_ID, OTHER_CARRIER_ID]);
    play(combat, MOVER.id);
    assert.equal(combat.player.block, MOVER_BLOCK + TAG_BLOCK * 2);
});

test('a tag trigger is gated per carrier instance', () =>
{
    const combat = startFight(
        registriesWith([emberTrigger({ once: true })]),
        [CARRIER_ID, OTHER_CARRIER_ID],
    );
    play(combat, MOVER.id);
    play(combat, MOVER.id);
    assert.equal(combat.player.block, MOVER_BLOCK * 2 + TAG_BLOCK * 2);
});

test('a card without the tag, and a tag without triggers, change nothing', () =>
{
    const plain = startFight(registriesWith([emberTrigger({})]), []);
    play(plain, MOVER.id);
    assert.equal(plain.player.block, MOVER_BLOCK);
    const silent = startFight(registriesWith([]), [CARRIER_ID]);
    play(silent, MOVER.id);
    assert.equal(silent.player.block, MOVER_BLOCK);
});

test('a tag filter fires only for a played card carrying that tag', () =>
{
    const filter = emberTrigger({
        if: {
            p: 'cardTagIs',
            tag: FILTER_TAG,
        },
    });
    const combat = startFight(registriesWith([filter]), [CARRIER_ID]);
    play(combat, MOVER.id);
    assert.equal(combat.player.block, MOVER_BLOCK, 'a plain card does not match');
    play(combat, FIRE_CARD_ID);
    assert.equal(combat.player.block, MOVER_BLOCK * 2 + TAG_BLOCK);
});

test('a tag trigger stops when the carrier leaves the hand', () =>
{
    const combat = startFight(registriesWith([emberTrigger({})]), [CARRIER_ID]);
    combat.piles.discard.push(...combat.piles.hand.splice(0));
    play(combat, MOVER.id);
    assert.equal(combat.player.block, MOVER_BLOCK);
});

test('entityTagIs reads an enemy definition tags, and the target by default', () =>
{
    const combat = startFight(registriesWith([]), []);
    const [enemy] = combat.enemies;
    const [enemyTag] = combat.registries.enemies.get(enemy.enemyId).tags;
    const pctx = { target: enemy };
    assert.equal(evalPredicate(combat, { p: 'entityTagIs', tag: enemyTag }, pctx), true);
    assert.equal(evalPredicate(combat, { p: 'entityTagIs', tag: FILTER_TAG }, pctx), false);
    assert.equal(
        evalPredicate(combat, { p: 'entityTagIs', tag: enemyTag, of: 'player' }, pctx),
        false,
    );
});

const SCHOOL_CARD_ID = 'fixture.tag.schoolCard';
const BASE_SCHOOL = 'school:frost';
const UPGRADE_SCHOOL = 'school:fire';
const BASE_SCHOOL_BLOCK = 4;
const UPGRADE_SCHOOL_BLOCK = 2;

function schoolTrigger(amount)
{
    return emberTrigger({
        do: [
            {
                op: 'block',
                target: 'self',
                amount,
            },
        ],
    });
}

// A card with a base school; the two schools are custom tags that only carry triggers.
function schoolRegistries()
{
    const card = {
        ...MOVER,
        id: SCHOOL_CARD_ID,
    };
    const tagging = [card.id, MOVER.id].flatMap(objectId => fixture.tags.map(tagId => (
        {
            family: CARD_TAG_FAMILY,
            scope: '',
            objectId,
            tagId,
        }
    )));
    tagging.push({
        family: CARD_TAG_FAMILY,
        scope: '',
        objectId: card.id,
        tagId: BASE_SCHOOL,
    });
    const base = createRegistries({
        ...contentBundle,
        cards: [...contentBundle.cards, card, MOVER],
        tagging: [...contentBundle.tagging, ...tagging],
    });
    return {
        ...base,
        balance: {
            ...base.balance,
            customTags: {
                tags: [
                    {
                        id: BASE_SCHOOL,
                        members: [],
                        triggers: [schoolTrigger(BASE_SCHOOL_BLOCK)],
                    },
                    {
                        id: UPGRADE_SCHOOL,
                        members: [],
                        triggers: [schoolTrigger(UPGRADE_SCHOOL_BLOCK)],
                    },
                ],
            },
        },
    };
}

function schoolFight(overrides)
{
    const registries = schoolRegistries();
    const combat = startFight(registries, []);
    combat.piles.hand.push({
        ...ref(SCHOOL_CARD_ID, 'school'),
        ...overrides,
    });
    return combat;
}

const SCHOOL_UPGRADE = {
    upgraded: true,
    upgradeSteps: [
        {
            k: 'tag',
            tag: UPGRADE_SCHOOL,
        },
    ],
};

test('an un-upgraded instance fires the trigger of its base tag only', () =>
{
    const combat = schoolFight({});
    play(combat, MOVER.id);
    assert.equal(combat.player.block, MOVER_BLOCK + BASE_SCHOOL_BLOCK);
});

test('an upgrade that swaps the school gains the new tag trigger and drops the old', () =>
{
    const combat = schoolFight(SCHOOL_UPGRADE);
    play(combat, MOVER.id);
    assert.equal(combat.player.block, MOVER_BLOCK + UPGRADE_SCHOOL_BLOCK);
});

test('the same instance fires the same way on every run', () =>
{
    const blocks = [0, 1].map(() =>
    {
        const combat = schoolFight(SCHOOL_UPGRADE);
        play(combat, MOVER.id);
        return combat.player.block;
    });
    assert.equal(blocks[0], blocks[1]);
});
