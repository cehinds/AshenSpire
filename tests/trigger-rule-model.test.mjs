// The triggered rule clause model, run from JSON cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-rule-model.json' with { type: 'json' };
import {
    ReadClauses,
    ReadOdds,
    ReadTree,
    ReadDos,
    TreeAdd,
    TreeAddSub,
    TreeIndent,
    TreeMerge,
    TreeMove,
    TreeOutdent,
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

test(fixture.titles.oldReads, () =>
{
    assert.deepEqual(ReadClauses(fixture.legacyRule), fixture.legacyClauses);
});

test(fixture.titles.oldWritten, () =>
{
    const clauses = ReadClauses(fixture.legacyRule);
    assert.deepEqual(WriteClauses(fixture.legacyRule, clauses), fixture.legacyWritten);
});

for (const ruleCase of fixture.newRules)
{
    test([fixture.titles.newRound, ruleCase.name].join(fixture.titles.join), () =>
    {
        const clauses = ReadClauses(ruleCase.rule);
        assert.deepEqual(WriteClauses(ruleCase.rule, clauses), ruleCase.rule);
    });
}

const treeOps = {
    add: (tree, step) => TreeAdd(tree, step.args.path, step.args.node),
    remove: (tree, step) => TreeRemove(tree, step.args.path),
    toggle: (tree, step) => TreeToggle(tree, step.args.path, step.args.index),
    group: (tree, step) => TreeGroup(tree, step.args.path),
    replace: (tree, step) => TreeReplace(tree, step.args.path, step.args.node),
    indent: (tree, step) => TreeIndent(tree, step.args.path),
    outdent: (tree, step) => TreeOutdent(tree, step.args.path),
    addSub: (tree, step) => TreeAddSub(tree, step.args.path, step.args.node),
    move: (tree, step) => TreeMove(
        tree,
        step.args.fromPath,
        step.args.toGroupPath,
        step.args.toIndex,
    ),
    merge: (tree, step) => TreeMerge(tree, step.args.fromPath, step.args.ontoPath),
};

for (const trip of fixture.treeRoundTrips)
{
    test([fixture.titles.treeRound, trip.name].join(fixture.titles.join), () =>
    {
        const tree = ReadTree(trip.stored);
        const groups = tree.children.filter(child => child.kind === fixture.treeKinds.group);
        assert.deepEqual(WriteTree(tree), trip.expectedWritten);
        assert.deepEqual(tree.joiners, trip.joiners);
        assert.equal(groups.length, trip.groups);
    });
}

for (const edit of fixture.treeEdits)
{
    test([fixture.titles.treeEdit, edit.name].join(fixture.titles.join), () =>
    {
        const next = treeOps[edit.op](ReadTree(edit.stored), edit);
        assert.deepEqual(WriteTree(next), edit.expected);
    });
}

for (const listCase of fixture.listCases)
{
    test(listCase.name, () =>
    {
        const next = listCase.op === fixture.listOps.with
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
    test([fixture.titles.oldLimit, limitCase.name].join(fixture.titles.join), () =>
    {
        const clauses = ReadClauses(limitCase.rule);
        assert.deepEqual(clauses.limits, limitCase.expectedLimits);
        const written = WriteClauses(limitCase.rule, clauses);
        assert.equal(fixture.legacyLimitKey in written, false);
        assert.deepEqual(ReadClauses(written).limits, limitCase.expectedLimits);
    });
}
