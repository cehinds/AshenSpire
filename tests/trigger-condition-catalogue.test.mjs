// The + Condition picker's config-driven catalogue: every engine condition is authored, hidden
// on purpose, or listed as authored elsewhere; each catalogue condition round-trips and reads in
// the trigger sentence; every Triggers editor host draws through the same rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VOCAB_KINDS, VocabEntries } from '../src/model/ruleVocab.js';
import './studioBrowserShim.mjs';
import '../tools/score-studio/studio/cardEdit.js';
import * as catalogue from '../tools/score-studio/studio/workspace/inspector/triggerConditionCatalogue.js';
import * as model from '../tools/score-studio/studio/workspace/inspector/triggersModel.js';
import * as edits from '../tools/score-studio/studio/workspace/inspector/triggersEdits.js';
import catalogueConfig from '../tools/score-studio/studio/workspace/inspector/triggerConditionCatalogue.json' with { type: 'json' };
import inspector from '../tools/score-studio/studio/workspace/config/inspector.json' with { type: 'json' };
import fixture from './fixtures/trigger-condition-catalogue.json' with { type: 'json' };

const { titles, names } = fixture;
const FIRST = 0;

function recordWith(base, predicate)
{
    const record = structuredClone(base);
    record.effects = [
        {
            op: names.block,
            target: names.blockTarget,
            amount: names.blockAmount,
        },
    ];
    edits.AddTriggerTo(record, fixture.event, names.addPrefix + names.block);
    edits.AddConditionPredicate(record, FIRST, predicate);
    return record;
}

function authoredByEditor()
{
    const { conditionBuilders, conditionPresets } = inspector.triggersSection;
    return [
        ...conditionBuilders.map((entry) => entry.predicate),
        ...conditionPresets.map((entry) => entry.predicate.p),
    ];
}

function rowOf(record)
{
    return model.TriggerRows(JSON.parse(JSON.stringify(record)))[FIRST];
}

test(titles.coverage, () =>
{
    assert.deepEqual(catalogue.UncoveredPredicates(authoredByEditor()), []);
});

test(titles.vocab, () =>
{
    const known = new Set(VocabEntries(VOCAB_KINDS.conditions).map((entry) => entry.id));
    for (const entry of catalogueConfig.conditions)
    {
        assert.ok(known.has(entry.predicate), entry.predicate);
        const wordKey = [
            catalogueConfig.wordsPath,
            entry.id,
            names.labelPart,
        ].join(names.wordSeparator);
        assert.notEqual(catalogue.CatalogueWord(entry.id, names.labelPart), wordKey);
    }
    assert.equal(catalogue.CatalogueEntries().length, catalogueConfig.conditions.length);
});

for (const testCase of fixture.cases)
{
    test(titles.case.replace(names.nameToken, testCase.name), () =>
    {
        const record = recordWith(fixture.hosts.card, testCase.predicate);
        assert.deepEqual(JSON.parse(JSON.stringify(record)).triggers[FIRST].if, testCase.predicate);
        assert.equal(catalogue.CatalogueSentence(testCase.predicate), testCase.sentence);
        const row = rowOf(record);
        assert.ok(
            row.previewText.includes(testCase.preview ?? testCase.sentence),
            row.previewText,
        );
        assert.ok(row.conditions.some((item) => item.label && !item.isTagFilter));
    });
}

test(titles.negated, () =>
{
    const record = recordWith(fixture.hosts.card, fixture.negatedChain.predicate);
    assert.ok(rowOf(record).previewText.includes(fixture.negatedChain.sentence));
});

test(titles.edit, () =>
{
    const run = fixture.dropsDefaultRun;
    const record = recordWith(fixture.hosts.card, run.predicate);
    edits.UpdateIfPredicateField(record, FIRST, FIRST, run.patch);
    assert.deepEqual(record.triggers[FIRST].if, run.result);
    const reset = fixture.familyResetsValue;
    const second = recordWith(fixture.hosts.card, reset.predicate);
    edits.UpdateIfPredicateField(second, FIRST, FIRST, reset.patch);
    assert.deepEqual(second.triggers[FIRST].if, reset.result);
});

test(titles.hosts, () =>
{
    const [sample] = fixture.cases;
    for (const base of Object.values(fixture.hosts))
    {
        const row = rowOf(recordWith(base, sample.predicate));
        assert.ok(row.previewText.includes(sample.preview ?? sample.sentence));
    }
});

test(titles.hostFiles, () =>
{
    for (const file of fixture.hostFiles)
    {
        const source = readFileSync(new URL(file, new URL(fixture.repoRoot, import.meta.url)), fixture.encoding);
        assert.ok(source.includes(fixture.hostImport), file);
    }
});

test(titles.formula, () =>
{
    const { amount, op, entry, handHolds, entryHand } = fixture.formulaAmount;
    assert.equal(catalogue.FormulaEntryFor(amount)?.id, entry);
    assert.equal(catalogue.FormulaEntryFor(handHolds)?.id, entryHand);
    const record = structuredClone(fixture.hosts.card);
    record.effects = [];
    edits.AddTriggerTo(record, fixture.event, names.addPrefix + op);
    edits.SetTriggerEffectField(record, FIRST, FIRST, names.amount, amount);
    const count = rowOf(record).effects[FIRST].count;
    assert.deepEqual(count.raw, amount);
    assert.equal(count.editable, false);
});
