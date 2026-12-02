import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { SetFieldWithMirrors, FieldShown } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { MoveCollectionRow } from '../tools/score-studio/contentEditor/collectionRows.js';

const config = JSON.parse(readFileSync(new URL(
    '../tools/score-studio/contentEditor/contentEditor.json', import.meta.url,
), 'utf8'));
const fixture = JSON.parse(readFileSync(new URL(
    './fixtures/card-art-overrides.json', import.meta.url,
), 'utf8'));
const section = config.sections.find(row => row.id === 'cardArtByTag');
const field = section.fields.find(row => row.path === 'tagArtPriority.object');

test('main object priority edits and reorders only the configured list of mapped tags', () =>
{
    const entry = { tagArt: { object: fixture.priorityArt }, unrelated: { retained: true } };
    const before = JSON.stringify(entry.unrelated);
    const options = SourceOptions(field.from, { entryValue: entry });
    assert.deepEqual(options, Object.keys(fixture.priorityArt));
    assert.equal(FieldShown(field, entry), true);
    assert.equal(FieldShown(field, { label: 'Status treatment' }), false);
    const priorities = [...options];
    MoveCollectionRow(priorities, 1, 0);
    SetFieldWithMirrors(entry, field, priorities);
    assert.deepEqual(entry.tagArtPriority.object, options.toReversed());
    assert.equal(JSON.stringify(entry.unrelated), before);
    assert.equal(field.collectionActions, true);
    assert.equal(field.itemType, 'select');
});
