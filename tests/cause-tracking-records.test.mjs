import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BeginActionCause,
    BeginEventCause,
    BeginTriggerCause,
    CAUSE_KINDS,
    CauseChain,
    CauseChildren,
    CauseIdOf,
    CauseTrackingEnabled,
    DisableCauseTracking,
    EnableCauseTracking,
    EndActionCause,
    EndEventCause,
    EndTriggerCause,
    RunCommandCause,
    TagQueuedActions,
} from '../src/engine/causeTracking.js';

const LIMITS = {
    maxRecords: 50,
    maxChainLength: 10,
};
const INTENT = {
    type: 'fixtureCommand',
};

function makeContext()
{
    return {
        queue: [],
        registries: {},
    };
}

function makeAction(op)
{
    return {
        effect: {
            op,
        },
    };
}

test('tracking is off until enabled and off again after disable', () =>
{
    const combat = makeContext();
    assert.equal(CauseTrackingEnabled(combat), false);
    EnableCauseTracking(combat, LIMITS);
    assert.equal(CauseTrackingEnabled(combat), true);
    DisableCauseTracking(combat);
    assert.equal(CauseTrackingEnabled(combat), false);
});

test('enabling without limits or config throws', () =>
{
    assert.throws(() => EnableCauseTracking(makeContext()), /causeTracking/);
});

test('a command, its action and the action event chain root first', () =>
{
    const combat = makeContext();
    EnableCauseTracking(combat, LIMITS);
    const event = {
        type: 'fixtureEvent',
    };
    RunCommandCause(combat, INTENT, () =>
    {
        const action = makeAction('fixtureOp');
        combat.queue.push(action);
        TagQueuedActions(combat);
        const actionToken = BeginActionCause(combat, action);
        const eventToken = BeginEventCause(combat, event);
        EndEventCause(eventToken);
        EndActionCause(actionToken);
    });
    const chain = CauseChain(combat, event);
    assert.deepEqual(
        chain.map((entry) => entry.kind),
        [CAUSE_KINDS.command, CAUSE_KINDS.action, CAUSE_KINDS.event],
    );
    assert.equal(chain[0].causedBy, null);
    assert.equal(chain[1].causedBy, chain[0].id);
    assert.equal(chain[2].causedBy, chain[1].id);
});

test('a trigger scope parents the actions it queued, and children list them', () =>
{
    const combat = makeContext();
    EnableCauseTracking(combat, LIMITS);
    const event = {
        type: 'fixtureEvent',
    };
    const reaction = makeAction('reactionOp');
    RunCommandCause(combat, INTENT, () =>
    {
        const eventToken = BeginEventCause(combat, event);
        const triggerToken = BeginTriggerCause(combat, {
            key: 'fixture:key',
        });
        combat.queue.push(reaction);
        EndTriggerCause(triggerToken);
        EndEventCause(eventToken);
    });
    const chain = CauseChain(combat, reaction);
    assert.deepEqual(
        chain.map((entry) => entry.kind),
        [
            CAUSE_KINDS.command,
            CAUSE_KINDS.event,
            CAUSE_KINDS.trigger,
            CAUSE_KINDS.action,
        ],
    );
    const triggerChildren = CauseChildren(combat, chain[2].id);
    assert.deepEqual(
        triggerChildren.map((entry) => entry.id),
        [CauseIdOf(combat, reaction)],
    );
});

test('hooks outside a command, or on another context, record nothing', () =>
{
    const combat = makeContext();
    EnableCauseTracking(combat, LIMITS);
    const stray = {
        type: 'strayEvent',
    };
    assert.equal(BeginEventCause(combat, stray), null);
    RunCommandCause(combat, INTENT, () =>
    {
        assert.equal(BeginEventCause(makeContext(), stray), null);
    });
    assert.equal(CauseIdOf(combat, stray), null);
});

test('a command that throws leaves no records and frees its ids', () =>
{
    const combat = makeContext();
    EnableCauseTracking(combat, LIMITS);
    const first = {
        type: 'firstEvent',
    };
    RunCommandCause(combat, INTENT, () => BeginEventCause(combat, first));
    const firstId = CauseIdOf(combat, first);
    const failed = {
        type: 'failedEvent',
    };
    assert.throws(() => RunCommandCause(combat, INTENT, () =>
    {
        BeginEventCause(combat, failed);
        throw new Error('rejected');
    }));
    assert.equal(CauseChain(combat, failed).length, 0);
    const retried = {
        type: 'retriedEvent',
    };
    RunCommandCause(combat, INTENT, () => BeginEventCause(combat, retried));
    assert.equal(CauseIdOf(combat, retried), firstId + 2);
});

test('the record cap drops the oldest causes and the chain reports the cut', () =>
{
    const combat = makeContext();
    EnableCauseTracking(combat, {
        maxRecords: 4,
        maxChainLength: 10,
    });
    const events = Array.from({length: 6}, (_, index) => (
        {
            type: `event${index}`,
        }
    ));
    RunCommandCause(combat, INTENT, () =>
    {
        const tokens = events.map((event) => BeginEventCause(combat, event));
        tokens.reverse().forEach(EndEventCause);
    });
    const chain = CauseChain(combat, events.at(-1));
    assert.equal(chain.length, 4);
    assert.notEqual(chain[0].causedBy, null);
});

test('the chain length limit stops a long chain at the event end', () =>
{
    const combat = makeContext();
    EnableCauseTracking(combat, {
        maxRecords: 50,
        maxChainLength: 3,
    });
    const events = Array.from({length: 6}, (_, index) => (
        {
            type: `event${index}`,
        }
    ));
    RunCommandCause(combat, INTENT, () =>
    {
        events.forEach((event) => BeginEventCause(combat, event));
    });
    const chain = CauseChain(combat, events.at(-1));
    assert.equal(chain.length, 3);
    assert.equal(chain.at(-1).label.type, 'event5');
});
