// The selection overlay builds each node once and later paints change a style only on a move.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NodePool, SetNodeRect } from '../tools/score-studio/studio/overlayNodes.js';
import FIXTURE from './fixtures/overlay-nodes.json' with { type: 'json' };

function fakeNode()
{
    const writes = [];
    const style = new Proxy({}, {
        set(target, property, value)
        {
            writes.push(property);
            target[property] = value;
            return true;
        },
    });
    return {
        style,
        writes,
        dataset: {},
        removed: false,
        remove()
        {
            this.removed = true;
        },
    };
}

test(FIXTURE.title, () =>
{
    const children = [];
    const pool = NodePool({ append: (node) => children.push(node) }, fakeNode);
    const first = FIXTURE.keys.map((key) => pool.Node(key));
    const again = FIXTURE.keys.map((key) => pool.Node(key));
    assert.deepEqual(again, first);
    assert.equal(children.length, FIXTURE.keys.length);
    const [node] = first;
    SetNodeRect(node, FIXTURE.rect);
    const afterFirst = node.writes.length;
    SetNodeRect(node, FIXTURE.nudgedWithinEpsilon);
    assert.equal(node.writes.length, afterFirst);
    SetNodeRect(node, FIXTURE.moved);
    assert.equal(node.writes.length - afterFirst, FIXTURE.expectedWritesAfterMove);
    pool.Keep(FIXTURE.keepKeys);
    assert.equal(first[1].removed, true);
    assert.equal(first[0].removed, false);
});
