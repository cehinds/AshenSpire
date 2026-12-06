// The Code view's JSON places: the range of the value at a path, the path under a caret and the
// siblings of a path, on a made-up document (no real card ids).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ParseNodes,
    PathAt,
    PathRange,
    SiblingsOf,
} from '../tools/score-studio/studio/workspace/code/codeJsonPath.js';

const DOCUMENT = {
    id: 'sample.one',
    tags: ['a', 'b'],
    effects: [
        {
            kind: 'first',
            amount: 3,
        },
        {
            kind: 'second',
            note: 'has "quotes", commas } and ] inside',
        },
    ],
};
const TEXT = JSON.stringify(DOCUMENT, null, 2);

test('the range of the root is the whole text', () =>
{
    const range = PathRange(TEXT, []);
    assert.equal(range.start, 0);
    assert.equal(range.end, TEXT.length);
    assert.equal(range.startLine, 1);
    assert.equal(range.endLine, TEXT.split('\n').length);
});

test('the range of a nested value is its own braces', () =>
{
    const range = PathRange(TEXT, ['effects', 1]);
    assert.equal(
        TEXT.slice(range.start, range.end),
        JSON.stringify(DOCUMENT.effects[1], null, 2)
            .replaceAll('\n', '\n    '),
    );
});

test('a path that is not in the text has no range', () =>
{
    assert.equal(PathRange(TEXT, ['missing']), null);
    assert.equal(PathRange('{ not json', []), null);
});

test('the path under a caret is the deepest value it is in', () =>
{
    const caret = TEXT.indexOf('"amount"');
    assert.deepEqual(PathAt(TEXT, caret), ['effects', 0, 'amount']);
    assert.deepEqual(PathAt(TEXT, TEXT.indexOf('"b"')), ['tags', 1]);
    assert.deepEqual(PathAt(TEXT, 0), []);
});

test('strings holding braces and quotes do not confuse the scan', () =>
{
    const caret = TEXT.indexOf('inside');
    assert.deepEqual(PathAt(TEXT, caret), ['effects', 1, 'note']);
    assert.ok(ParseNodes(TEXT));
});

test('siblings are the values beside a path, in text order', () =>
{
    assert.deepEqual(
        SiblingsOf(TEXT, ['effects', 0, 'kind']).map((sibling) => sibling.segment),
        ['kind', 'amount'],
    );
    assert.deepEqual(
        SiblingsOf(TEXT, ['effects', 1]).map((sibling) => sibling.path),
        [['effects', 0], ['effects', 1]],
    );
    assert.equal(SiblingsOf(TEXT, []), null);
});

test('text that is not JSON answers null', () =>
{
    assert.equal(PathAt('{"a": ', 3), null);
    assert.equal(ParseNodes('{"a": 1} extra'), null);
});

test('a property name with an invalid escape is unreadable JSON, not a crash', () =>
{
    const invalid = String.raw`{"\q": 1}`;
    assert.equal(ParseNodes(invalid), null);
});
