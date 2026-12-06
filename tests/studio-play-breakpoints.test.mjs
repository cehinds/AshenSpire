import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BreakpointKinds,
    CreateRule,
    EventHits,
    RuleProblem,
    RuleText,
    StateHits,
    StateMatches,
} from '../tools/score-studio/studio/playDebug/breakpointRules.js';

const CARD = 'sample-card';
const OTHER_CARD = 'other-card';
const TAG = 'sample-tag';
const STATUS = 'sample-status';
const SOURCE = 'sample-source';
const LOW_HP = 5;
const HIGH_HP = 30;
const FIRST = 0;

function rule(kind, inputs = {})
{
    return CreateRule(kind, inputs);
}

function fighter(role, hp, alive = true)
{
    return {
        id: `${role}-id`,
        role,
        hp,
        alive,
    };
}

test('every kind is in the registry with words', () =>
{
    const kinds = BreakpointKinds().map((kind) => kind.id);
    assert.deepEqual(kinds, [
        'cardPlayed',
        'triggerFires',
        'tagInvolved',
        'statusApplied',
        'statusRemoved',
        'hpBelow',
        'turnReached',
        'anyEvent',
    ]);
    kinds.forEach((id) =>
    {
        const made = rule(id, {
            value: CARD,
            side: 'enemy',
        });
        assert.ok(RuleText(made).length > 0);
        assert.ok(!RuleText(made).includes('workspaceWatch'));
    });
});

test('a card rule hits the card played, not another', () =>
{
    const made = rule('cardPlayed', { value: CARD });
    const events = [
        {
            type: 'cardPlayed',
            cardId: OTHER_CARD,
        },
        {
            type: 'cardPlayed',
            cardId: CARD,
        },
        {
            type: 'damageDealt',
            cardId: CARD,
        },
    ];
    const hits = EventHits([made], events);
    assert.equal(hits.length, 1);
    assert.equal(hits[FIRST].event.cardId, CARD);
});

test('a tag rule hits any event whose card carries the tag', () =>
{
    const made = rule('tagInvolved', { value: TAG });
    const hits = EventHits([made], [
        {
            type: 'damageDealt',
            cardTags: [TAG, 'other'],
        },
        {
            type: 'damageDealt',
            cardTags: ['other'],
        },
    ]);
    assert.equal(hits.length, 1);
});

test('status rules read the status, and an empty value means any', () =>
{
    const applied = rule('statusApplied', { value: STATUS });
    const anyRemoved = rule('statusRemoved', { value: '' });
    const hits = EventHits([applied, anyRemoved], [
        {
            type: 'statusApplied',
            status: STATUS,
        },
        {
            type: 'statusApplied',
            status: 'other',
        },
        {
            type: 'statusExpired',
            status: 'other',
        },
    ]);
    assert.deepEqual(hits.map((hit) => hit.rule.kind), ['statusApplied', 'statusRemoved']);
});

test('a trigger rule reads the trigger event and the triggered-by source', () =>
{
    const made = rule('triggerFires', { value: SOURCE });
    const hits = EventHits([made], [
        {
            type: 'relicTriggered',
            relicId: SOURCE,
        },
        {
            type: 'blockGained',
            triggeredBy: { id: SOURCE },
        },
        {
            type: 'blockGained',
            triggeredBy: { id: 'other' },
        },
        {
            type: 'blockGained',
        },
    ]);
    assert.equal(hits.length, 2);
});

test('an any-event rule matches by type', () =>
{
    const made = rule('anyEvent', { value: 'playerTurnEnd' });
    const hits = EventHits([made], [{ type: 'playerTurnEnd' }, { type: 'enemyTurnEnd' }]);
    assert.equal(hits.length, 1);
});

test('a disabled rule never hits', () =>
{
    const made = rule('cardPlayed', { value: CARD });
    made.enabled = false;
    const hits = EventHits([made], [{ type: 'cardPlayed', cardId: CARD }]);
    assert.equal(hits.length, 0);
});

test('an HP rule watches one side and ignores the fallen', () =>
{
    const enemyLow = rule('hpBelow', {
        side: 'enemy',
        value: LOW_HP,
    });
    const snapshot = {
        turn: 1,
        sides: [fighter('player', LOW_HP - 1), fighter('enemy', LOW_HP - 1, false)],
    };
    assert.equal(StateMatches(enemyLow, snapshot), false);
    snapshot.sides[1].alive = true;
    assert.equal(StateMatches(enemyLow, snapshot), true);
});

test('a state rule fires when it becomes true, not while it stays true', () =>
{
    const made = rule('hpBelow', {
        side: 'player',
        value: LOW_HP,
    });
    const armed = new Map();
    const at = (hp) => ({
        turn: 1,
        sides: [fighter('player', hp)],
    });
    assert.equal(StateHits([made], at(HIGH_HP), armed).length, 0);
    assert.equal(StateHits([made], at(LOW_HP - 1), armed).length, 1);
    assert.equal(StateHits([made], at(LOW_HP - 2), armed).length, 0);
    assert.equal(StateHits([made], at(HIGH_HP), armed).length, 0);
    assert.equal(StateHits([made], at(LOW_HP - 1), armed).length, 1);
});

test('a rule that is true at the first snapshot waits for a fresh change', () =>
{
    const made = rule('turnReached', { value: 1 });
    const armed = new Map();
    assert.equal(StateHits([made], { turn: 1, sides: [] }, armed).length, 0);
    assert.equal(StateHits([made], { turn: 2, sides: [] }, armed).length, 0);
});

test('a turn rule fires on the turn it is reached', () =>
{
    const made = rule('turnReached', { value: 3 });
    const armed = new Map();
    [1, 2].forEach((turn) => StateHits([made], { turn, sides: [] }, armed));
    assert.equal(StateHits([made], { turn: 3, sides: [] }, armed).length, 1);
});

test('the form needs a value before a rule can be made', () =>
{
    assert.equal(RuleProblem('cardPlayed', { value: '  ' }), 'needs.text');
    assert.equal(RuleProblem('cardPlayed', { value: CARD }), null);
    assert.equal(RuleProblem('statusApplied', { value: '' }), null);
    assert.equal(RuleProblem('turnReached', { value: '' }), 'needs.number');
    assert.equal(RuleProblem('turnReached', { value: 'x' }), 'needs.number');
    assert.equal(RuleProblem('hpBelow', { value: 4 }), 'needs.choice');
    assert.equal(RuleProblem('nope', {}), 'noKind');
});

test('rules persist per project and count their hits', async () =>
{
    const stored = new Map();
    globalThis.location = {
        hostname: 'localhost',
        pathname: '/tools/score-studio/',
    };
    globalThis.localStorage = {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => stored.set(key, value),
    };
    const store = await import('../tools/score-studio/studio/playDebug/breakpointStore.js');
    const added = store.AddBreakpoint('cardPlayed', { value: CARD });
    store.AddBreakpoint('turnReached', { value: 3 });
    store.CountBreakpointHit(added.id);
    store.SetBreakpointEnabled(added.id, false);
    const [key] = [...stored.keys()];
    const saved = JSON.parse(stored.get(key));
    assert.equal(saved.length, 2);
    assert.equal(saved[FIRST].hits, 1);
    assert.equal(saved[FIRST].enabled, false);
    assert.notEqual(saved[0].id, saved[1].id);
    store.RemoveBreakpoint(added.id);
    assert.equal(JSON.parse(stored.get(key)).length, 1);
    store.ResetBreakpointHits();
    assert.equal(store.BreakpointRules()[FIRST].hits, 0);
});

test('a copy of a rule already in the list is refused', () =>
{
    const made = rule('cardPlayed', { value: CARD });
    assert.equal(RuleProblem('cardPlayed', { value: CARD }, [made]), 'duplicate');
    assert.equal(RuleProblem('cardPlayed', { value: OTHER_CARD }, [made]), null);
    const hp = rule('hpBelow', {
        side: 'player',
        value: LOW_HP,
    });
    assert.equal(RuleProblem('hpBelow', {
        side: 'enemy',
        value: LOW_HP,
    }, [hp]), null);
});

test('a matching event counts a hit and writes a breakpoint row; a replay is left alone', async () =>
{
    const stored = new Map();
    globalThis.location = {
        hostname: 'localhost',
        pathname: '/tools/score-studio/',
    };
    globalThis.localStorage = {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => stored.set(key, value),
    };
    const store = await import('../tools/score-studio/studio/playDebug/breakpointStore.js');
    const hits = await import('../tools/score-studio/studio/playDebug/breakpointHits.js');
    const { OutputLog } = await import(
        '../tools/score-studio/studio/workspace/hosted/outputLog.js'
    );
    store.BreakpointRules().forEach((made) => store.RemoveBreakpoint(made.id));
    const added = store.AddBreakpoint('cardPlayed', { value: CARD });
    const payload = {
        seq: 1,
        events: [
            {
                type: 'cardPlayed',
                cardId: CARD,
            },
        ],
    };
    hits.SetBreakpointsReplaying(true);
    hits.HandleBreakpointMessage('events', payload);
    assert.equal(store.BreakpointRules()[FIRST].hits, 0);
    hits.SetBreakpointsReplaying(false);
    hits.HandleBreakpointMessage('events', payload);
    assert.equal(store.BreakpointRules()[FIRST].hits, 1);
    const rows = OutputLog.Lines().filter((line) => line.level === 'breakpoint');
    assert.equal(rows.length, 1);
    assert.ok(rows[FIRST].message.includes(CARD));
    store.RemoveBreakpoint(added.id);
});
