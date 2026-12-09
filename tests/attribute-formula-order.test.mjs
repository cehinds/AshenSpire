// The saved order of formula groups and stats applies to the configured groups and survives moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-formula-order.json' with { type: 'json' };
import {
    EmptyOrderPrefs,
    OrderGroupEntries,
    OrderIds,
    WithGroupMoved,
    WithStatMoved,
} from '../tools/score-studio/studio/attributeFormulaOrder.js';

for (const idCase of fixture.orderIdCases)
{
    test(idCase.name, () =>
    {
        assert.deepEqual(OrderIds(idCase.ids, idCase.saved), idCase.expected);
    });
}

for (const entryCase of fixture.orderEntryCases)
{
    test(entryCase.name, () =>
    {
        const before = structuredClone(fixture.entries);
        const ordered = OrderGroupEntries(fixture.entries, entryCase.prefs);
        assert.deepEqual(ordered.map(entry => entry.id), entryCase.expectedGroups);
        for (const [groupId, ruleIds] of Object.entries(entryCase.expectedStats))
        {
            assert.deepEqual(ordered.find(entry => entry.id === groupId).ruleIds, ruleIds);
        }
        assert.deepEqual(fixture.entries, before);
    });
}

for (const moveCase of fixture.groupMoveCases)
{
    test(moveCase.name, () =>
    {
        const next = WithGroupMoved(EmptyOrderPrefs(), moveCase.shown, moveCase.from, moveCase.to);
        assert.deepEqual(next, moveCase.expected);
    });
}

for (const moveCase of fixture.statMoveCases)
{
    test(moveCase.name, () =>
    {
        const next = WithStatMoved(
            moveCase.prefs,
            moveCase.groupId,
            moveCase.shown,
            moveCase.from,
            moveCase.to,
        );
        assert.deepEqual(next, moveCase.expected);
    });
}
