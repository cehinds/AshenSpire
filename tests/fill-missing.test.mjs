import test from 'node:test';
import assert from 'node:assert/strict';
import { FillMissing } from '../src/model/fillMissing.js';
import fixture from './fixtures/fill-missing.json' with { type: 'json' };

const [fillTitle, listTitle] = fixture.titles;

test(fillTitle, () =>
{
    assert.deepEqual(FillMissing(fixture.shipped, fixture.draft), fixture.expected);
});

test(listTitle, () =>
{
    const shipped = structuredClone(fixture.shipped);
    const draft = structuredClone(fixture.draft);
    const merged = FillMissing(shipped, draft);

    assert.deepEqual(merged.list, fixture.draft.list);
    assert.deepEqual(shipped, fixture.shipped);
    assert.deepEqual(draft, fixture.draft);
});
