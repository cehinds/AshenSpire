import test from 'node:test';
import assert from 'node:assert/strict';
import { CustomTagNodes } from '../tools/custom-tag-nodes.mjs';

const PARENT = 'fixtureRoot';
const EXISTING = 'fixtureExisting';
const NEW_TAG = 'custom:fixtureNew';
const nodes = [
    {
        id: PARENT,
        parentId: '',
        label: 'Root',
        color: '',
        glyph: '',
        blurb: '',
    },
    {
        id: EXISTING,
        parentId: PARENT,
        label: 'Existing',
        color: 'FFFFFF',
        glyph: 'x',
        blurb: '',
    },
];
const config = {
    parentNode: PARENT,
    chip: {
        color: '123456',
        glyph: 'o',
    },
    tags: [
        {
            id: NEW_TAG,
            name: 'Fixture New',
        },
        {
            id: EXISTING,
            triggers: [],
        },
    ],
};

test('a custom tag becomes a node under the configured parent, with the configured chip', () =>
{
    const [row, ...rest] = CustomTagNodes(config, nodes);
    assert.deepEqual(rest, []);
    assert.equal(row.id, NEW_TAG);
    assert.equal(row.parentId, PARENT);
    assert.equal(row.label, 'Fixture New');
    assert.deepEqual([row.color, row.glyph], ['123456', 'o']);
    assert.deepEqual(Object.keys(row), Object.keys(nodes[0]));
});

test('a tag that is already a node adds none, and no tags add none', () =>
{
    const only = { ...config, tags: [config.tags[1]] };
    assert.deepEqual(CustomTagNodes(only, nodes), []);
    assert.deepEqual(CustomTagNodes({ ...config, tags: [] }, nodes), []);
    assert.deepEqual(CustomTagNodes(undefined, nodes), []);
});

test('a missing parent node is refused by name', () =>
{
    assert.throws(
        () => CustomTagNodes({ ...config, parentNode: 'nope' }, nodes),
        /parentNode 'nope' is not a node/,
    );
});
