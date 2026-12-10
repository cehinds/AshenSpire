// The triggered rule clause model, run from JSON cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-rule-model.json' with { type: 'json' };
import {
    ReadClauses,
    ReadOdds,
    ReadDos,
    TreeAdd,
    TreeGroup,
    TreeRemove,
    TreeReplace,
    TreeToggle,
    WithItem,
    WithoutItem,
    WriteClauses,
    WriteTree,
    WriteWhens,
} from '../tools/score-studio/studio/triggerRuleModel.js';

test('an old rule reads as one row per clause', () =>
{
    assert.deepEqual(ReadClauses(fixture.legacyRule), fixture.legacyClauses);
});

test('an old rule is written in the new shape', () =>
{
    const clauses = ReadClauses(fixture.legacyRule);
    assert.deepEqual(WriteClauses(fixture.legacyRule, clauses), fixture.legacyWritten);
});

for (const ruleCase of fixture.newRules)
{
    test(`a new rule round-trips: ${ruleCase.name}`, () =>
    {
        const clauses = ReadClauses(ruleCase.rule);
        assert.deepEqual(WriteClauses(ruleCase.rule, clauses), ruleCase.rule);
    });
}

const treeOps = {
    add: (tree, step) => TreeAdd(tree, step.path, step.node),
    remove: (tree, step) => TreeRemove(tree, step.path),
    toggle: (tree, step) => TreeToggle(tree, step.path),
    group: (tree, step) => TreeGroup(tree, step.path),
    replace: (tree, step) => TreeReplace(tree, step.path, step.node),
    groupThenRemove: (tree, step) => TreeRemove(
        TreeGroup(tree, step.path),
        [...step.path, 0],
    ),
};

for (const treeCase of fixture.treeCases)
{
    test(treeCase.name, () =>
    {
        const next = treeOps[treeCase.op](fixture.treeStart, treeCase);
        assert.deepEqual(WriteTree(next), treeCase.expectedWritten);
    });
}

for (const listCase of fixture.listCases)
{
    test(listCase.name, () =>
    {
        const next = listCase.op === 'with'
            ? WithItem(listCase.list, listCase.index, listCase.item)
            : WithoutItem(listCase.list, listCase.index);
        assert.deepEqual(next, listCase.expected);
    });
}

for (const whenCase of fixture.whenCases)
{
    test(whenCase.name, () =>
    {
        assert.deepEqual(WriteWhens(whenCase.whens), whenCase.expected);
    });
}

for (const oddsCase of fixture.legacyOddsCases)
{
    test(oddsCase.name, () =>
    {
        assert.deepEqual(ReadOdds(oddsCase.rule), oddsCase.expected);
    });
}

for (const doCase of fixture.legacyDoCases)
{
    test(doCase.name, () =>
    {
        assert.deepEqual(ReadDos(doCase.rule), doCase.expected);
    });
}

for (const limitCase of fixture.legacyLimitCases)
{
    test(`an old limit: ${limitCase.name}`, () =>
    {
        const clauses = ReadClauses(limitCase.rule);
        assert.deepEqual(clauses.limits, limitCase.expectedLimits);
        const written = WriteClauses(limitCase.rule, clauses);
        assert.equal('limit' in written, false);
        assert.deepEqual(ReadClauses(written).limits, limitCase.expectedLimits);
    });
}
