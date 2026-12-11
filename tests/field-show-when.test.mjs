import test from 'node:test';
import assert from 'node:assert/strict';
import { FieldShown } from '../tools/score-studio/contentEditor/fieldPaths.js';
import fixture from './fixtures/field-show-when.json' with { type: 'json' };

test(fixture.title, () =>
{
    for (const { wants, entry, shown } of fixture.cases)
    {
        const field = { showWhen: { path: fixture.path, ...wants } };

        assert.equal(FieldShown(field, entry), shown, JSON.stringify({ wants, entry }));
    }
});
