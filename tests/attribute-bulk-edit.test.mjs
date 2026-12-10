// Enable all and Disable all: what they change and what they leave alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-bulk-edit.json' with { type: 'json' };
import stats from './fixtures/attribute-stat-switches.json' with { type: 'json' };
import {
    RulesNeedChange,
    RulesWithEnabled,
    StatsSwitchChange,
} from '../tools/score-studio/studio/attributeBulkEdit.js';

const { catalog, table, featureSwitches } = stats;

function change(isOn, currentTable = table, currentSwitches = featureSwitches)
{
    return StatsSwitchChange({
        statIds: fixture.statIds,
        isOn,
        table: currentTable,
        featureSwitches: currentSwitches,
        catalog,
    });
}

test(fixture.names.enable, () =>
{
    const result = change(true);
    assert.deepEqual(Object.keys(result.rules), fixture.enableAll.ruleIds);
    fixture.enableAll.enabledFieldGone.forEach(statId =>
    {
        assert.equal(Object.hasOwn(result.rules[statId], fixture.enabledField), false, statId);
    });
    assert.deepEqual(result.featureSwitches, fixture.enableAll.featureSwitches);
    fixture.unchangedIds.forEach(statId => assert.equal(statId in result.rules, false));
});

test(fixture.names.disable, () =>
{
    const result = change(false);
    assert.deepEqual(Object.keys(result.rules), fixture.disableAll.ruleIds);
    fixture.disableAll.enabledFalse.forEach(statId =>
    {
        assert.equal(result.rules[statId].enabled, false, statId);
    });
    assert.equal(result.featureSwitches, fixture.disableAll.featureSwitches ?? undefined);
});

test(fixture.names.nothing, () =>
{
    const everythingOn = change(true);
    const nextTable = {
        ...table,
        rules: {
            ...table.rules,
            ...everythingOn.rules,
        },
    };
    assert.deepEqual(change(true, nextTable, everythingOn.featureSwitches), {});
});

test(fixture.names.rulesEnabled, () =>
{
    const result = RulesWithEnabled(fixture.rules.mixed, false);
    assert.deepEqual(result.map(rule => rule.enabled), [false, false]);
    assert.deepEqual(result.map(rule => rule.id), fixture.rules.mixed.map(rule => rule.id));
    assert.equal(RulesWithEnabled(undefined, true).length, 0);
});

test(fixture.names.rulesNeed, () =>
{
    assert.equal(RulesNeedChange(fixture.rules.mixed, true), true);
    assert.equal(RulesNeedChange(fixture.rules.mixed, false), true);
    assert.equal(RulesNeedChange(fixture.rules.allOn, true), false);
    assert.equal(RulesNeedChange(fixture.rules.allOff, false), false);
    assert.equal(RulesNeedChange(undefined, true), false);
});
