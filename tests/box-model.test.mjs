import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CommitAll,
    CommitSide,
    ParseSide,
    SideShown,
} from '../src/model/boxModel.js';
import fixture from './fixtures/box-model.json' with { type: 'json' };

const [sideTitle, allTitle, inheritTitle, parseTitle] = fixture.titles;
const { keys, stored, blankShown } = fixture;

test(sideTitle, () =>
{
    const { side, text, expected } = fixture.sideEdit;

    assert.deepEqual(CommitSide(stored, side, text, keys), expected);
});

test(allTitle, () =>
{
    assert.deepEqual(CommitAll(stored, fixture.allEdit.text, keys), fixture.allEdit.expected);
});

test(inheritTitle, () =>
{
    for (const { side, text, inherited } of fixture.shown)
    {
        assert.deepEqual(SideShown(stored, side, keys, blankShown), { text, inherited });
    }
    const unset = fixture.unsetShown;

    assert.deepEqual(
        SideShown(unset.stored, unset.side, keys, blankShown),
        { text: unset.text, inherited: unset.inherited },
    );
});

test(parseTitle, () =>
{
    for (const { text, value } of fixture.parse)
    {
        assert.equal(ParseSide(text), value);
    }
});
