import assert from 'node:assert/strict';
import test from 'node:test';
import {
    FlowAttach,
    FlowDetach,
    FlowOrdered,
    FlowReorder,
    IsDetached,
} from '../src/model/partFlow.js';
import fixture from './fixtures/part-flow.json' with { type: 'json' };

const [orderTitle, moveTitle, detachTitle] = fixture.titles;

test(orderTitle, () =>
{
    assert.deepEqual(FlowOrdered(fixture.ids, fixture.order), fixture.expectedOrdered);
});

test(moveTitle, () =>
{
    const moved = FlowReorder(fixture.flow, fixture.ids, fixture.moveId, fixture.moveIndex);

    assert.deepEqual(moved.order, fixture.expectedMoved);
});

test(detachTitle, () =>
{
    const detached = FlowDetach(fixture.flow, fixture.moveId, fixture.frame);
    const attached = FlowAttach(detached, fixture.moveId);

    assert.equal(IsDetached(detached, fixture.moveId), true);
    assert.equal(IsDetached(attached, fixture.moveId), false);
    assert.deepEqual(attached, fixture.flow);
});
