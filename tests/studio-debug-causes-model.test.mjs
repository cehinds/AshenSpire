import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ApplyCauseChildren,
    ApplyCausePath,
    CauseRows,
    MoreCauses,
    NewCauseModel,
    Phase,
    StartCauses,
    ToggleCause,
} from '../tools/score-studio/studio/playDebug/playDebugCausesModel.js';

const FIRST = 0;

function node(id, childCount = FIRST)
{
    return {
        id,
        kind: 'event',
        summary: `record ${id}`,
        childCount,
    };
}

function started(pathNodes)
{
    const model = NewCauseModel();
    const requestId = StartCauses(model, pathNodes.at(-1).id);
    const toLoad = ApplyCausePath(model, {
        requestId,
        nodes: pathNodes,
    });
    return {
        model,
        requestId,
        toLoad,
    };
}

test('the path opens every record above the event and asks for their children', () =>
{
    const { model, toLoad } = started([node(1, 3), node(2, 2), node(3)]);
    assert.deepEqual(toLoad.map((entry) => entry.id), [1, 2]);
    assert.equal(model.phase, Phase.ready);
    assert.deepEqual(
        CauseRows(model).map((row) => [row.node.id, row.depth, row.focus]),
        [[1, 0, false], [2, 1, false], [3, 2, true]],
    );
});

test('a page of children fills in around the record on the path', () =>
{
    const { model, requestId } = started([node(1, 3), node(2)]);
    ApplyCauseChildren(model, {
        requestId,
        id: 1,
        offset: FIRST,
        total: 3,
        nodes: [node(5), node(2), node(6)],
    });
    assert.deepEqual(CauseRows(model).map((row) => row.node.id), [1, 5, 2, 6]);
});

test('a path record missing from its page is kept at the end', () =>
{
    const { model, requestId } = started([node(1, 3), node(9)]);
    ApplyCauseChildren(model, {
        requestId,
        id: 1,
        offset: FIRST,
        total: 3,
        nodes: [node(5), node(6)],
    });
    assert.deepEqual(CauseRows(model).map((row) => row.node.id), [1, 5, 6, 9]);
});

test('show more appends the next page and reports what is left', () =>
{
    const { model, requestId } = started([node(1, 4), node(2)]);
    ApplyCauseChildren(model, {
        requestId,
        id: 1,
        offset: FIRST,
        total: 4,
        nodes: [node(2), node(3)],
    });
    assert.deepEqual(MoreCauses(model, 1), { offset: 2, remaining: 2 });
    assert.equal(CauseRows(model).at(-1).more.remaining, 2);
    ApplyCauseChildren(model, {
        requestId,
        id: 1,
        offset: 2,
        total: 4,
        nodes: [node(4), node(5)],
    });
    assert.equal(MoreCauses(model, 1), null);
    assert.deepEqual(CauseRows(model).map((row) => row.node.id), [1, 2, 3, 4, 5]);
});

test('folding hides the children and opening asks for them only once', () =>
{
    const { model, requestId } = started([node(1, 1), node(2, 1)]);
    ApplyCauseChildren(model, {
        requestId,
        id: 1,
        offset: FIRST,
        total: 1,
        nodes: [node(2, 1)],
    });
    assert.equal(ToggleCause(model, 1), false);
    assert.deepEqual(CauseRows(model).map((row) => row.node.id), [1]);
    assert.equal(ToggleCause(model, 1), false, 'the children are already here');
    assert.equal(ToggleCause(model, 2), true, 'the event has children not asked for yet');
});

test('a reply for an older tree is ignored', () =>
{
    const model = NewCauseModel();
    const old = StartCauses(model, 4);
    StartCauses(model, 8);
    assert.deepEqual(ApplyCausePath(model, {
        requestId: old,
        nodes: [node(1)],
    }), []);
    assert.equal(model.phase, Phase.loading);
    assert.equal(ApplyCauseChildren(model, {
        requestId: old,
        id: 1,
        offset: FIRST,
        total: 0,
        nodes: [],
    }), false);
});

test('a path with no records leaves the tree empty', () =>
{
    const model = NewCauseModel();
    const requestId = StartCauses(model, 4);
    ApplyCausePath(model, {
        requestId,
        nodes: [],
    });
    assert.equal(model.phase, Phase.empty);
    assert.deepEqual(CauseRows(model), []);
});
