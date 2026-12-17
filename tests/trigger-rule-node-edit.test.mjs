// A row of the rule editor edited as text: the row's text, and the rows after the text is read
// back in its place (a typed joiner or parenthesis opens a group, removing it closes the group).
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-studio/nodeEdit.json' with { type: 'json' };
import { TriggerRuleVocab } from '../src/model/triggerRuleText.js';
import { ReadClauses } from '../tools/score-studio/studio/triggerRuleModel.js';
import {
    ApplyNodeText,
    IfScopePath,
    NodeText,
} from '../tools/score-studio/studio/triggerRuleNodeEdit.js';

const vocab = TriggerRuleVocab(fixture.attribute);

function rowPaths(tree, prefix = [])
{
    return tree.children.flatMap((child, index) => (
        child.kind === fixture.groupKind
            ? rowPaths(child, [...prefix, index])
            : [[...prefix, index].join(fixture.pathJoin)]
    ));
}

test(fixture.growCase.title, () =>
{
    const grow = fixture.growCase;
    const clauses = ReadClauses(grow.rule);
    assert.equal(NodeText(clauses, grow.leaf, vocab), grow.leafText);
    const grown = ApplyNodeText(clauses, grow.leaf, grow.typed, vocab);
    assert.equal(grown.ok, true);
    assert.deepEqual(rowPaths(grown.clauses.tree), grow.grownPaths);
    assert.equal(NodeText(grown.clauses, grow.parent, vocab), grow.parentText);
    const back = ApplyNodeText(grown.clauses, grow.parent, grow.leafText, vocab);
    assert.equal(back.ok, true);
    assert.deepEqual(rowPaths(back.clauses.tree), grow.backPaths);
});

test(fixture.scopeCase.title, () =>
{
    fixture.scopeCase.pairs.forEach(pair =>
    {
        assert.deepEqual(IfScopePath(pair.path), pair.scope);
    });
});

test(fixture.failCase.title, () =>
{
    const failed = ApplyNodeText(
        ReadClauses(fixture.rule),
        fixture.failCase.target,
        fixture.failCase.text,
        vocab,
    );
    assert.equal(failed.ok, false);
    assert.equal(typeof failed.message, typeof fixture.failCase.text);
});

test(fixture.bandCase.title, () =>
{
    const { rule, do: doCase, when, odds } = fixture.bandCase;
    const clauses = ReadClauses(rule);
    assert.equal(NodeText(clauses, doCase.target, vocab), doCase.text);
    const changed = ApplyNodeText(clauses, doCase.target, doCase.typed, vocab);
    assert.equal(changed.clauses.dos[0].flat, doCase.flat);
    const whens = ApplyNodeText(clauses, when.target, when.typed, vocab);
    assert.equal(whens.clauses.whens.length, when.count);
    const oddsResult = ApplyNodeText(clauses, odds.target, odds.typed, vocab);
    assert.deepEqual(oddsResult.clauses.odds, odds.result);
});
