// The picker's New mechanic: the dialog's first values, the keyword a mechanic gets and the
// file that holds its base. The cases and every name live in the JSON fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/score-studio-mechanic-create.json' with { type: 'json' };
import inspector from '../tools/score-studio/studio/workspace/config/inspector.json'
    with { type: 'json' };
import mechanicCreate from '../tools/score-studio/studio/workspace/config/mechanicCreate.json'
    with { type: 'json' };
import words from '../tools/score-studio/studioText/workspaceInspector.json'
    with { type: 'json' };
import {
    FileHolding,
    KeywordRow,
    KeywordScoringEntry,
    MechanicDefaults,
} from '../tools/score-studio/studio/workspace/inspector/mechanicCreateModel.js';

const WORDS_ROOT = mechanicCreate.textRoot.split(mechanicCreate.keySeparator).slice(1);

function dialogWords()
{
    return WORDS_ROOT.reduce((node, key) => node[key], words);
}

test(cases.names.defaults, () =>
{
    const values = MechanicDefaults(cases.typed, cases.bases);
    assert.equal(values[mechanicCreate.baseRowKey], mechanicCreate.defaultBase);
    assert.equal(values[mechanicCreate.idRowKey], cases.typedId);
});

test(cases.names.fallback, () =>
{
    const values = MechanicDefaults(cases.typed, cases.fallbackBases);
    assert.equal(values[mechanicCreate.baseRowKey], cases.fallbackBases[0]);
});

test(cases.names.keywordRow, () =>
{
    for (const row of cases.keywordRows)
    {
        assert.deepEqual(KeywordRow(row.id, row.name, row.why), row.expect);
    }
});

test(cases.names.scoring, () =>
{
    const entry = KeywordScoringEntry();
    assert.deepEqual(entry, mechanicCreate.keywordEntry);
    entry.flat = 1;
    assert.notEqual(mechanicCreate.keywordEntry.flat, entry.flat);
});

test(cases.names.holder, () =>
{
    const roots = new Map(Object.entries(cases.roots));
    for (const row of cases.holders)
    {
        assert.equal(FileHolding(roots, row.id), row.expect, row.id);
    }
});

test(cases.names.creators, () =>
{
    const creator = inspector.tagsSection.creators.find((row) => row.id === cases.creatorId);
    assert.ok(creator);
    for (const key of cases.creatorWordKeys)
    {
        assert.equal(typeof words.tags[creator[key]], cases.wordType, key);
    }
    const dialog = dialogWords();
    for (const row of mechanicCreate.rows)
    {
        assert.equal(typeof dialog[row.label], cases.wordType, row.label);
        assert.equal(typeof dialog[row.tip], cases.wordType, row.tip);
    }
    for (const key of Object.values(mechanicCreate.textKeys))
    {
        assert.equal(typeof dialog[key], cases.wordType, key);
    }
});
