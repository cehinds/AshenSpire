// Code navigation's pure side (studio/workspace/nav/navData.js): the values a path names in a
// record, the code index lookups a record asks for, and the records that point at one.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    AllPlaces,
    CodeLinks,
    CodePlaces,
    GroupsWithoutRepeats,
    ReferencesTo,
    ValuesAtPath,
} from '../tools/score-studio/studio/workspace/nav/navData.js';

const KIND_ITEM = {
    id: 'thing',
    source: {
        idField: 'id',
        nameField: 'name',
    },
    code: {
        links: [
            { index: 'op', path: 'effects[].op' },
            { index: 'op', path: 'triggers[].do[].op' },
            { index: 'event', path: 'triggers[].on' },
            { index: 'schema', value: 'thing' },
        ],
    },
};
const RECORD = {
    id: 'one',
    effects: [{ op: 'alpha' }, { op: 'beta' }, { op: 'alpha' }],
    triggers: [{ on: 'ping', do: [{ op: 'gamma' }, { amount: 2 }] }],
};
const INDEX = {
    indexes: {
        kind: { thing: [{ role: 'definition', file: 'a/thing.json', line: 1 }] },
        op: {
            alpha: [{ role: 'handler', file: 'a/ops.js', line: 10 }],
            gamma: [{ role: 'handler', file: 'a/ops.js', line: 30 }],
        },
        event: { ping: [{ role: 'emitter', file: 'a/ops.js', line: 10 }] },
    },
};

test('a path takes every element of a list and keeps only text', () =>
{
    assert.deepEqual(ValuesAtPath(RECORD, 'effects[].op'), ['alpha', 'beta', 'alpha']);
    assert.deepEqual(ValuesAtPath(RECORD, 'triggers[].do[].op'), ['gamma']);
    assert.deepEqual(ValuesAtPath(RECORD, 'missing[].op'), []);
    assert.deepEqual(ValuesAtPath({ boxArt: { cardId: 'x' } }, 'boxArt.cardId'), ['x']);
});

test('a record asks for its kind and each link once', () =>
{
    const links = CodeLinks(KIND_ITEM, RECORD);
    assert.deepEqual(
        links.map(link => `${link.index}:${link.key}`),
        ['kind:thing', 'op:alpha', 'op:beta', 'op:gamma', 'event:ping', 'schema:thing'],
    );
});

test('a link with no place in the index is dropped, and places repeat only once', () =>
{
    const groups = CodePlaces(CodeLinks(KIND_ITEM, RECORD), INDEX);
    assert.deepEqual(
        groups.map(group => `${group.index}:${group.key}`),
        ['kind:thing', 'op:alpha', 'op:gamma', 'event:ping'],
    );
    assert.deepEqual(
        AllPlaces(groups).map(place => `${place.file}:${place.line}`),
        ['a/thing.json:1', 'a/ops.js:10', 'a/ops.js:30'],
    );
});

test('a kind with no code links still has its own kind', () =>
{
    const bare = { id: 'bare' };
    assert.deepEqual(CodeLinks(bare, {}), [{ index: 'kind', key: 'bare' }]);
});

test('references come from ref fields and the references a kind file lists', () =>
{
    const kinds = [
        {
            id: 'group',
            source: { idField: 'id', nameField: 'name' },
            references: [{ path: 'memberIds[]', kind: 'thing' }],
            fields: [{ id: 'ownerId', type: 'ref', kind: 'person' }],
        },
        {
            id: 'person',
            source: { idField: 'id', nameField: 'name' },
        },
        {
            id: 'thing',
            source: { idField: 'id', nameField: 'name' },
            fields: [{ id: 'ownerId', type: 'ref', kind: 'person' }],
        },
    ];
    const records = {
        group: [
            { id: 'g1', name: 'G1', memberIds: ['t1', 't2'], ownerId: 'p1' },
            { id: 'g2', name: 'G2', memberIds: ['t2'] },
        ],
        person: [{ id: 'p1', name: 'P1' }],
        thing: [{ id: 't1', name: 'T1', ownerId: 'p1' }],
    };
    const recordsOf = kindId => records[kindId];
    assert.deepEqual(
        ReferencesTo('thing', 't2', kinds, recordsOf).map(found => `${found.kind}:${found.id}`),
        ['group:g1', 'group:g2'],
    );
    assert.deepEqual(
        ReferencesTo('person', 'p1', kinds, recordsOf).map(found => `${found.kind}:${found.id}`),
        ['group:g1', 'thing:t1'],
    );
    assert.deepEqual(ReferencesTo('thing', 'nobody', kinds, recordsOf), []);
});

test('a place shared by several lookups is listed once, under the first', () =>
{
    const shared = { role: 'validator', file: 'a/check.js', line: 5 };
    const groups = [
        { index: 'op', key: 'one', places: [shared, { role: 'handler', file: 'a/one.js', line: 1 }] },
        { index: 'op', key: 'two', places: [shared] },
        { index: 'op', key: 'three', places: [shared, { role: 'handler', file: 'a/three.js', line: 9 }] },
    ];
    assert.deepEqual(
        GroupsWithoutRepeats(groups).map(group => [group.key, group.places.length]),
        [['one', 2], ['three', 1]],
    );
});
