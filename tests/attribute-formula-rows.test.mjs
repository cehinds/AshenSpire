// The formula rows: terms read from a rule row, term edits, and grouping of stat ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-formula-rows.json' with { type: 'json' };
import {
    FormatStatFormula,
    FormulaOf,
    FormulaTermKeys,
    FormulaTerms,
    GroupRuleIds,
    ParseStatFormula,
    RangeEntries,
    ReplaceFormula,
    SetFormulaTerm,
    SuggestFormulaTokens,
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

for (const formatCase of fixture.formatCases)
{
    test(formatCase.name, () =>
    {
        const row = fixture.rows[formatCase.row];
        assert.equal(FormatStatFormula(row, fixture.vocab), formatCase.expected);
    });
}

for (const parseCase of fixture.parseCases)
{
    test(parseCase.name, () =>
    {
        assert.deepEqual(
            ParseStatFormula(parseCase.text, fixture.vocab),
            parseCase.expected,
        );
    });
}

for (const roundTrip of fixture.roundTripRows)
{
    test(roundTrip.name, () =>
    {
        const row = fixture.rows[roundTrip.row];
        const parsed = ParseStatFormula(FormatStatFormula(row, fixture.vocab), fixture.vocab);
        const { ok, ...formula } = parsed;
        assert.equal(ok, true);
        assert.deepEqual(formula.terms, FormulaOf(row, fixture.vocab).terms);
        assert.equal(formula.base, FormulaOf(row, fixture.vocab).base);
        const again = FormatStatFormula(
            ReplaceFormula({
                row,
                formula,
                vocab: fixture.vocab,
                keepAtZero: fixture.keepAtZero,
            }),
            fixture.vocab,
        );
        assert.equal(again, FormatStatFormula(row, fixture.vocab));
    });
}

for (const replaceCase of fixture.replaceCases)
{
    test(replaceCase.name, () =>
    {
        const row = fixture.rows[replaceCase.row];
        const before = structuredClone(row);
        const parsed = ParseStatFormula(replaceCase.text, fixture.vocab);
        const next = ReplaceFormula({
            row,
            formula: parsed,
            vocab: fixture.vocab,
            keepAtZero: fixture.keepAtZero,
        });
        assert.equal(JSON.stringify(next), JSON.stringify(replaceCase.expected));
        assert.deepEqual(row, before);
    });
}

for (const suggestCase of fixture.suggestCases)
{
    test(suggestCase.name, () =>
    {
        const found = SuggestFormulaTokens(
            suggestCase.text,
            suggestCase.caret,
            fixture.vocab,
            suggestCase.force,
        );
        const shown = {
            word: found.word,
            start: found.start,
            end: found.end,
            items: found.items.map(({ kind, key, insert }) => (
                {
                    kind,
                    key,
                    insert,
                }
            )),
        };
        assert.deepEqual(shown, suggestCase.expected);
    });
}
