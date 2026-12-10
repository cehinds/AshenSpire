// A row of the rule editor edited as text: the row's text, and the rows after the text is read
// back in its place (a typed joiner or parenthesis opens a group, removing it closes the group).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TriggerRuleVocab } from '../src/model/triggerRuleText.js';
import { ReadClauses } from '../tools/score-studio/studio/triggerRuleModel.js';
import {
    ApplyNodeText,
    IfScopePath,
    NodeText,
} from '../tools/score-studio/studio/triggerRuleNodeEdit.js';

const vocab = TriggerRuleVocab({
    id: 'might',
    label: 'Might',
    shortLabel: 'MGT',
});
const rule = {
    id: 'r',
    when: 'cardPlayed',
    if: { cardType: 'spell' },
    do: [
        {
            op: 'block',
            scaleByAttribute: false,
            flat: 3,
        },
    ],
};
const IF_TARGET = {
    band: 'tree',
    where: [0],
};

function rowPaths(tree, prefix = [])
{
    return tree.children.flatMap((child, index) => (
        child.kind === 'group'
            ? rowPaths(child, [...prefix, index])
            : [[...prefix, index].join('.')]
    ));
}

test('a leaf row types into two levels of rows and back', () =>
{
    const twoRows = {
        ...rule,
        if: {
            all: [
                { cardType: 'attack' },
                { cardType: 'spell' },
            ],
        },
    };
    const clauses = ReadClauses(twoRows);
    const second = {
        band: 'tree',
        where: [1],
    };
    assert.equal(NodeText(clauses, second, vocab), '{Spell}');
    const grown = ApplyNodeText(
        clauses,
        second,
        '{Spell} or ({Tag ember} and {Spell})',
        vocab,
    );
    assert.equal(grown.ok, true);
    assert.deepEqual(rowPaths(grown.clauses.tree), ['0', '1.0', '1.1', '1.2']);
    const parent = {
        band: 'tree',
        where: [1, 0],
    };
    assert.equal(
        NodeText(grown.clauses, parent, vocab),
        '{Spell} or {Tag ember} and {Spell}',
    );
    const back = ApplyNodeText(grown.clauses, parent, '{Spell}', vocab);
    assert.equal(back.ok, true);
    assert.deepEqual(rowPaths(back.clauses.tree), ['0', '1']);
});

test('a row that starts a group edits the whole group', () =>
{
    assert.deepEqual(IfScopePath([1, 0, 0]), [1]);
    assert.deepEqual(IfScopePath([0]), [0]);
    assert.deepEqual(IfScopePath([2, 1]), [2, 1]);
});

test('text that does not read changes nothing', () =>
{
    const clauses = ReadClauses(rule);
    const failed = ApplyNodeText(clauses, IF_TARGET, '{Nonsense}', vocab);
    assert.equal(failed.ok, false);
    assert.equal(typeof failed.message, 'string');
});

test('a do row, a when row and an odds row are edited the same way', () =>
{
    const clauses = ReadClauses({
        ...rule,
        odds: [{ pct: 50 }],
    });
    const doTarget = {
        band: 'dos',
        where: 0,
    };
    assert.equal(NodeText(clauses, doTarget, vocab), '{Gain Block} {3} to {Self}');
    const changed = ApplyNodeText(clauses, doTarget, '{Gain Block} {5} to {Self}', vocab);
    assert.equal(changed.clauses.dos[0].flat, 5);
    const whens = ApplyNodeText(clauses, {
        band: 'whens',
        where: 0,
    }, '{Card Played} or {Player Turn Start}', vocab);
    assert.equal(whens.clauses.whens.length, 2);
    const odds = ApplyNodeText(clauses, {
        band: 'odds',
        where: 0,
    }, '{25%}', vocab);
    assert.deepEqual(odds.clauses.odds, [25]);
});
