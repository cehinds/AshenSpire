import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { validateContent } from '../src/model/validate.js';
import { CARD_TRIGGER_EXCLUDED_EVENTS, TRIGGER_EVENTS } from '../src/model/schemas.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-triggers.json', import.meta.url)));
const CARD_TAG_FAMILY = 'card';
const BAD_EVENT = 'notAnEvent';
const COMBAT_END_EVENT = 'combatEnd';

function bundleWith(card)
{
    const tagRows = fixture.tags.map(tagId => (
        {
            family: CARD_TAG_FAMILY,
            scope: '',
            objectId: card.id,
            tagId,
        }
    ));
    return {
        ...contentBundle,
        cards: [
            ...contentBundle.cards,
            card,
        ],
        tagging: [
            ...contentBundle.tagging,
            ...tagRows,
        ],
    };
}

function triggerErrors(card)
{
    const result = validateContent(bundleWith(card));
    return result.errors.filter(error => error.path.includes(card.id));
}

test('a card with a valid triggers list validates', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    assert.deepEqual(triggerErrors(watch), []);
});

test('limitPerCombat validates positive integers and refuses invalid values', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const withCombatLimit = (limitPerCombat) => (
        {
            ...watch,
            triggers: [
                {
                    ...watch.triggers[0],
                    limitPerCombat,
                },
            ],
        }
    );
    assert.deepEqual(triggerErrors(withCombatLimit(3)), []);
    assert.ok(triggerErrors(withCombatLimit(0)).some(error => error.path.endsWith('triggers[0].limitPerCombat')));
    assert.ok(triggerErrors(withCombatLimit(1.5)).some(error => error.path.endsWith('triggers[0].limitPerCombat')));
});

test('a card trigger with an unknown event is refused by the relic checker', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const broken = {
        ...watch,
        triggers: [
            {
                ...watch.triggers[0],
                on: BAD_EVENT,
            },
        ],
    };
    const errors = triggerErrors(broken);
    assert.ok(errors.some(error => error.path.endsWith('triggers[0].on')), JSON.stringify(errors));
});

test('a card trigger with an unknown field is refused', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const broken = {
        ...watch,
        triggers: [
            {
                ...watch.triggers[0],
                bogus: true,
            },
        ],
    };
    assert.ok(triggerErrors(broken).some(error => error.path.endsWith('triggers[0].bogus')));
});

test('a card trigger on an enemy-phase event is refused with a clear error', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const broken = {
        ...watch,
        triggers: [
            {
                ...watch.triggers[0],
                on: CARD_TRIGGER_EXCLUDED_EVENTS[0],
            },
        ],
    };
    const errors = triggerErrors(broken).filter(error => error.path.endsWith('triggers[0].on'));
    assert.equal(errors.length, 1);
    assert.match(errors[0].msg, /never fires/);
});

test('a relic may still use every engine event the card list leaves out', () =>
{
    assert.ok(TRIGGER_EVENTS.includes(CARD_TRIGGER_EXCLUDED_EVENTS[0]));
});

test('entityTagIs is a known predicate that checks its tag against the tag tree', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const withIf = predicate => (
        {
            ...watch,
            triggers: [
                {
                    ...watch.triggers[0],
                    if: predicate,
                },
            ],
        }
    );
    assert.deepEqual(triggerErrors(withIf({ p: 'entityTagIs', tag: 'humanoid' })), []);
    const bad = triggerErrors(withIf({ p: 'entityTagIs', tag: 'notATag' }));
    assert.ok(bad.some(error => error.path.endsWith('triggers[0].if.tag')));
});

function bundleWithTagTriggers(triggers)
{
    return {
        ...contentBundle,
        balance: {
            ...contentBundle.balance,
            customTags: {
                tags: [
                    {
                        id: 'custom:fixtureTag',
                        members: [],
                        triggers,
                    },
                ],
            },
        },
    };
}

test('a custom tag trigger is checked like a card trigger', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const [good] = watch.triggers;
    const clean = validateContent(bundleWithTagTriggers([good]));
    assert.deepEqual(clean.errors.filter(error => error.path.includes('customTags')), []);
    const broken = validateContent(bundleWithTagTriggers([
        {
            ...good,
            on: BAD_EVENT,
        },
    ]));
    assert.ok(broken.errors.some(error => error.path.endsWith('custom:fixtureTag.triggers[0].on')));
    const phase = validateContent(bundleWithTagTriggers([
        {
            ...good,
            on: CARD_TRIGGER_EXCLUDED_EVENTS[0],
        },
    ]));
    assert.ok(phase.errors.some(error => error.msg.includes('never fires')));
});

const CHOICE_EFFECTS = [
    {
        op: 'discard',
        amount: 1,
        choose: true,
    },
    {
        op: 'moveCards',
        from: 'hand',
        to: 'discard',
        amount: 1,
        selection: 'choose',
    },
    {
        op: 'modifyCards',
        from: 'hand',
        amount: 1,
        selection: 'choose',
        changes: { retain: true },
    },
    {
        op: 'enterStance',
        choose: 'stance',
    },
];

test('a card or custom tag trigger that asks the player to choose is refused for each choice op', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    for (const effect of CHOICE_EFFECTS)
    {
        const card = {
            ...watch,
            triggers: [
                {
                    ...watch.triggers[0],
                    do: [effect],
                },
            ],
        };
        const cardErrors = triggerErrors(card).filter(error => error.msg.includes('asks the player to choose'));
        assert.equal(cardErrors.length, 1, `card ${effect.op}`);
        const tag = validateContent(bundleWithTagTriggers(card.triggers));
        assert.ok(tag.errors.some(error => error.msg.includes('asks the player to choose')), `tag ${effect.op}`);
    }
});

test('a discard that does not choose is still a valid trigger effect', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const card = {
        ...watch,
        triggers: [
            {
                ...watch.triggers[0],
                do: [
                    {
                        op: 'discard',
                        amount: 1,
                    },
                ],
            },
        ],
    };
    assert.deepEqual(triggerErrors(card), []);
});

test('every event the card list leaves out is refused on a card trigger', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    for (const event of CARD_TRIGGER_EXCLUDED_EVENTS)
    {
        const broken = {
            ...watch,
            triggers: [
                {
                    ...watch.triggers[0],
                    on: event,
                },
            ],
        };
        const errors = triggerErrors(broken).filter(error => error.path.endsWith('triggers[0].on'));
        assert.equal(errors.length, 1, event);
    }
    assert.ok(CARD_TRIGGER_EXCLUDED_EVENTS.includes(COMBAT_END_EVENT));
});

test('every excluded event is refused on a card trigger', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    for (const event of CARD_TRIGGER_EXCLUDED_EVENTS)
    {
        const card = {
            ...watch,
            triggers: [
                {
                    ...watch.triggers[0],
                    on: event,
                },
            ],
        };
        assert.ok(triggerErrors(card).some(error => error.msg.includes('never fires')), event);
    }
    assert.deepEqual([...CARD_TRIGGER_EXCLUDED_EVENTS].sort(), ['combatEnd', 'combatStart', 'hpBelowPct']);
});

test('a card trigger with a compare validates, and an opponent count warns without failing', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const withCondition = (source) => (
        {
            ...watch,
            triggers: [
                {
                    ...watch.triggers[0],
                    if: {
                        p: 'compare',
                        args: [source, 'ge', 1],
                    },
                },
            ],
        }
    );
    const own = validateContent(bundleWith(withCondition({ f: 'count', zone: 'hand', of: 'owner' })));
    assert.deepEqual(own.errors.filter(error => error.path.includes(watch.id)), []);
    assert.equal(own.warnings, undefined);
    const opponent = validateContent(bundleWith(withCondition({ f: 'count', zone: 'hand', of: 'opponent' })));
    assert.deepEqual(opponent.errors.filter(error => error.path.includes(watch.id)), []);
    assert.ok(opponent.warnings.some(warning => warning.path.includes(watch.id)));
});

test('card.upgrade.triggers validates valid triggers and refuses invalid ones', () =>
{
    const watch = fixture.cards.find(card => card.id === fixture.watchId);
    const validUpgrade = {
        ...watch,
        upgrade: {
            triggers: [
                {
                    ...watch.triggers[0],
                    limitPerCombat: 3,
                    do: [{ op: 'block', target: 'self', amount: 5 }],
                },
            ],
        },
    };
    assert.deepEqual(triggerErrors(validUpgrade), []);

    const invalidUpgrade = {
        ...watch,
        upgrade: {
            triggers: [
                {
                    ...watch.triggers[0],
                    on: BAD_EVENT,
                },
            ],
        },
    };
    assert.ok(triggerErrors(invalidUpgrade).some(error => error.path.includes('upgrade.triggers[0].on')));
});
