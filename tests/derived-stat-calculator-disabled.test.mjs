// The Studio calculator reads authored rows; a switched-off row must read at its base there too.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/derived-stat-calculator-disabled.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { DefaultAttributeIds } from '../src/model/attributeIds.js';
import {
    deriveStat,
    resolveDerivedStatRules,
    resolvedRuleRow,
    statRowValue,
} from '../src/model/derivedStats.js';

const attributeIds = DefaultAttributeIds();

function tableWith(enabled)
{
    const table = structuredClone(contentBundle.derivedStatRules);
    table.rules[fixture.statId].enabled = enabled;
    return table;
}

function attributesBoosted()
{
    return Object.fromEntries(attributeIds.map(id => [
        id,
        id === fixture.boostedAttribute
            ? fixture.boostedValue
            : 0,
    ]));
}

function calculatorValue(table)
{
    const row = resolvedRuleRow(table, fixture.statId, fixture.classId);
    return statRowValue(row, {
        attributes: attributesBoosted(),
        level: fixture.level,
        statId: fixture.statId,
    }).value;
}

function engineValue(table)
{
    const rules = resolveDerivedStatRules(table, { attributeIds });
    return deriveStat(rules, fixture.statId, {
        attributes: attributesBoosted(),
        level: fixture.level,
    }).value;
}

test(fixture.names.parity, () =>
{
    const table = tableWith(false);
    assert.equal(calculatorValue(table), engineValue(table));
});

test(fixture.names.base, () =>
{
    const table = tableWith(false);
    assert.equal(calculatorValue(table), table.rules[fixture.statId].base);
});

test(fixture.names.on, () =>
{
    const table = tableWith(true);
    assert.ok(calculatorValue(table) > table.rules[fixture.statId].base);
    assert.equal(calculatorValue(table), engineValue(table));
});
