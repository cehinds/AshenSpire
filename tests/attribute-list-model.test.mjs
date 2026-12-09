// The Attributes list's pure rules: copy ids, copies, moves and copied weights.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-list-model.json' with { type: 'json' };
import {
    DuplicateAttribute,
    MoveAttribute,
    UniqueCopyId,
    WithCopiedWeights,
} from '../tools/score-studio/studio/attributeListModel.js';

function idsOf(list)
{
    return list.map(attribute => attribute.id);
}

function ordersOf(list)
{
    return list.map(attribute => attribute.order);
}

for (const idCase of fixture.copyIdCases)
{
    test(idCase.name, () =>
    {
        assert.equal(UniqueCopyId(idCase.id, idCase.existing), idCase.expected);
    });
}

for (const duplicateCase of fixture.duplicateCases)
{
    test(duplicateCase.name, () =>
    {
        const before = structuredClone(fixture.list);
        const result = DuplicateAttribute(fixture.list, duplicateCase.id);
        assert.deepEqual(idsOf(result.attributes), duplicateCase.expectedIds);
        assert.deepEqual(ordersOf(result.attributes), duplicateCase.expectedOrders);
        assert.equal(result.newId, duplicateCase.expectedNewId);
        assert.deepEqual(fixture.list, before);
        if (duplicateCase.expectedCopyLabel)
        {
            const copy = result.attributes.find(attribute => attribute.id === result.newId);
            assert.equal(copy.label, duplicateCase.expectedCopyLabel);
            assert.deepEqual(idsOf(copy.triggeredRules), duplicateCase.expectedRuleIds);
        }
    });
}

for (const moveCase of fixture.moveCases)
{
    test(moveCase.name, () =>
    {
        const before = structuredClone(fixture.list);
        const moved = MoveAttribute(fixture.list, moveCase.from, moveCase.to);
        if (moveCase.unchanged)
        {
            assert.equal(moved, fixture.list);
            return;
        }
        assert.deepEqual(idsOf(moved), moveCase.expectedIds);
        assert.deepEqual(ordersOf(moved), moveCase.expectedOrders);
        assert.deepEqual(fixture.list, before);
    });
}

test('a copy gets the same weight on every stat the original governs', () =>
{
    const { rules, fromId, toId, expected } = fixture.weights;
    const before = structuredClone(rules);
    assert.deepEqual(WithCopiedWeights(rules, fromId, toId), expected);
    assert.deepEqual(rules, before);
});
