// The + Condition picker's config-driven catalogue: every engine condition is authored, hidden
// on purpose, or listed as authored elsewhere; each catalogue condition round-trips and reads in
// the trigger sentence; every Triggers editor host draws through the same rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VOCAB_KINDS, VocabEntries } from '../src/model/ruleVocab.js';

const fixture = JSON.parse(readFileSync(
    new URL('./fixtures/trigger-condition-catalogue.json', import.meta.url),
    'utf8',
));
const readRepoJson = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const catalogueConfig = readRepoJson(
    'tools/score-studio/studio/workspace/inspector/triggerConditionCatalogue.json',
);
const inspector = readRepoJson('tools/score-studio/studio/workspace/config/inspector.json');

const store = new Map();
globalThis.localStorage ??= {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};
globalThis.location ??= {
    pathname: '/',
    search: '',
    href: 'http://localhost/',
};
await import('../tools/score-studio/studio/cardEdit.js');
const catalogue = await import(
    '../tools/score-studio/studio/workspace/inspector/triggerConditionCatalogue.js'
);
const model = await import('../tools/score-studio/studio/workspace/inspector/triggersModel.js');
const edits = await import('../tools/score-studio/studio/workspace/inspector/triggersEdits.js');

function recordWith(base, predicate)
{
    const record = structuredClone(base);
    record.effects = [
        {
            op: 'block',
            target: 'self',
            amount: 1,
        },
    ];
    edits.AddTriggerTo(record, fixture.event, 'effect:block');
    edits.AddConditionPredicate(record, 0, predicate);
    return record;
}

function authoredByEditor()
{
    const triggers = inspector.triggersSection;
    return [
        ...triggers.conditionBuilders.map((entry) => entry.predicate),
        ...triggers.conditionPresets.map((entry) => entry.predicate.p),
    ];
}

test('every engine condition is authored, authored elsewhere, or hidden on purpose', () =>
{
    assert.deepEqual(catalogue.UncoveredPredicates(authoredByEditor()), []);
});

test('the catalogue only names predicates the engine vocabulary has, each with words', () =>
{
    const known = new Set(VocabEntries(VOCAB_KINDS.conditions).map((entry) => entry.id));
    for (const entry of catalogueConfig.conditions)
    {
        assert.ok(known.has(entry.predicate), entry.predicate);
        assert.notEqual(
            catalogue.CatalogueWord(entry.id, 'label'),
            `${catalogueConfig.wordsPath}.${entry.id}.label`,
        );
    }
    assert.equal(catalogue.CatalogueEntries().length, catalogueConfig.conditions.length);
});

for (const testCase of fixture.cases)
{
    test(`${testCase.name}: saved JSON round-trips and the sentence reads`, () =>
    {
        const record = recordWith(fixture.hosts.card, testCase.predicate);
        const saved = JSON.parse(JSON.stringify(record));
        assert.deepEqual(saved.triggers[0].if, testCase.predicate);
        assert.equal(catalogue.CatalogueSentence(testCase.predicate), testCase.sentence);
        const [row] = model.TriggerRows(saved);
        assert.ok(row.previewText.includes(testCase.sentence), row.previewText);
        assert.ok(row.conditions.some((item) => item.label && !item.isTagFilter));
    });
}

test('a negated catalogue condition reads as not (...)', () =>
{
    const record = recordWith(fixture.hosts.card, fixture.negatedChain.predicate);
    const [row] = model.TriggerRows(record);
    assert.ok(row.previewText.includes(fixture.negatedChain.sentence), row.previewText);
});

test('editing a chip parameter writes only that field, and a default is not saved', () =>
{
    const run = fixture.dropsDefaultRun;
    const record = recordWith(fixture.hosts.card, run.predicate);
    edits.UpdateIfPredicateField(record, 0, 0, run.patch);
    assert.deepEqual(record.triggers[0].if, run.result);
    const reset = fixture.familyResetsValue;
    const second = recordWith(fixture.hosts.card, reset.predicate);
    edits.UpdateIfPredicateField(second, 0, 0, reset.patch);
    assert.deepEqual(second.triggers[0].if, reset.result);
});

test('every host type reads a catalogue condition through the same rows', () =>
{
    const predicate = fixture.cases[0].predicate;
    for (const [host, base] of Object.entries(fixture.hosts))
    {
        const record = recordWith(base, predicate);
        const [row] = model.TriggerRows(record);
        assert.ok(row.previewText.includes(fixture.cases[0].sentence), host);
    }
});

test('every Triggers editor host builds its rows with the one shared TriggerRowNodes', () =>
{
    for (const file of fixture.hostFiles)
    {
        const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
        assert.ok(source.includes(fixture.hostImport), file);
    }
});

test('a formula amount is read as a formula the editor can author', () =>
{
    const { amount, op, entry, handHolds, entryHand } = fixture.formulaAmount;
    assert.equal(catalogue.FormulaEntryFor(amount)?.id, entry);
    assert.equal(catalogue.FormulaEntryFor(handHolds)?.id, entryHand);
    const record = structuredClone(fixture.hosts.card);
    record.effects = [];
    edits.AddTriggerTo(record, fixture.event, `effect:${op}`);
    edits.SetTriggerEffectField(record, 0, 0, 'amount', amount);
    const [row] = model.TriggerRows(JSON.parse(JSON.stringify(record)));
    assert.deepEqual(row.effects[0].count.raw, amount);
    assert.equal(row.effects[0].count.editable, false);
});
