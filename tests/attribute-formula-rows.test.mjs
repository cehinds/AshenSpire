// The formula rows: terms read from a rule row, term edits, and grouping of stat ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-formula-rows.json' with { type: 'json' };
import {
    FormulaTermKeys,
    FormulaTerms,
    GroupRuleIds,
    RangeEntries,
    SetFormulaTerm,
    UnusedTermKeys,
} from '../tools/score-studio/studio/attributeFormulaRows.js';

const termKeys = FormulaTermKeys({
    attributeIds: fixture.attributeIds,
    perLevelKey: fixture.perLevelKey,
});

for (const termCase of fixture.termCases)
{
    test(termCase.name, () =>
    {
        const row = fixture.rows[termCase.row];
        assert.deepEqual(FormulaTerms({ row, termKeys }), termCase.expected);
    });
}

for (const unusedCase of fixture.unusedCases)
{
    test(unusedCase.name, () =>
    {
        const row = fixture.rows[unusedCase.row];
        assert.deepEqual(UnusedTermKeys({ row, termKeys }), unusedCase.expected);
    });
}

for (const setCase of fixture.setCases)
{
    test(setCase.name, () =>
    {
        const row = fixture.rows[setCase.row];
        const before = structuredClone(row);
        const next = SetFormulaTerm({
            row,
            key: setCase.key,
            weight: setCase.weight,
            keepAtZero: fixture.keepAtZero,
        });
        assert.equal(JSON.stringify(next), JSON.stringify(setCase.expected));
        assert.deepEqual(row, before);
        assert.notEqual(next, row);
    });
}

for (const rangeCase of fixture.rangeCases)
{
    test(rangeCase.name, () =>
    {
        const row = fixture.rows[rangeCase.row];
        assert.deepEqual(RangeEntries({ row, rangeKeys: fixture.rangeKeys }), rangeCase.expected);
    });
}

for (const groupCase of fixture.groupCases)
{
    test(groupCase.name, () =>
    {
        const grouped = GroupRuleIds({
            ruleIds: groupCase.ruleIds,
            groups: fixture.groups,
            otherGroup: fixture.otherGroup,
        });
        const summary = grouped.map(entry => (
            {
                id: entry.id,
                ids: entry.ruleIds,
                ...(entry.isOther
                    ? {
                        isOther: true,
                        open: entry.open,
                    }
                    : {}),
            }
        ));
        assert.deepEqual(summary, groupCase.expected);
    });
}
