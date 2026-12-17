// The On column's model: which stats switch, whether each is on, and what a toggle changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-stat-switches.json' with { type: 'json' };
import { derivedStatCatalog } from '../src/content/generated/derivedStatCatalog.js';
import {
    GetPathBundleMap,
    PATH_BUNDLE_KEYS,
} from '../src/model/pathRegistry.js';
import {
    IsSectionDirty,
    SectionResetData,
    SectionSaveData,
} from '../tools/score-studio/studio/sectionSaveModel.js';
import {
    FeatureSwitchesFromCatalog,
    IsStatOn,
    IsSwitchable,
    StatToggleChange,
    SwitchModeOf,
} from '../tools/score-studio/studio/attributeStatSwitches.js';

const { catalog, table, featureSwitches } = fixture;

test(fixture.names.modes, () =>
{
    for (const [statId, mode] of Object.entries(fixture.modes))
    {
        assert.equal(SwitchModeOf(statId, catalog), mode, statId);
    }
});

test(fixture.names.switchable, () =>
{
    for (const [mode, expected] of Object.entries(fixture.switchable))
    {
        assert.equal(IsSwitchable(mode), expected, mode);
    }
});

test(fixture.names.on, () =>
{
    for (const [statId, expected] of Object.entries(fixture.on))
    {
        const isOn = IsStatOn({
            statId,
            table,
            featureSwitches,
            catalog,
        });
        assert.equal(isOn, expected, statId);
    }
});

for (const toggle of fixture.toggles)
{
    test(toggle.name, () =>
    {
        const change = StatToggleChange({
            statId: toggle.statId,
            isOn: toggle.isOn,
            table,
            featureSwitches,
            catalog,
        });
        assert.equal(JSON.stringify(change), JSON.stringify(toggle.expected));
    });
}

test(fixture.names.pure, () =>
{
    const before = structuredClone({ table, featureSwitches });
    for (const toggle of fixture.toggles)
    {
        StatToggleChange({
            statId: toggle.statId,
            isOn: toggle.isOn,
            table,
            featureSwitches,
            catalog,
        });
    }
    assert.deepEqual({ table, featureSwitches }, before);
});

test(fixture.names.shipped, () =>
{
    const allowed = Object.keys(GetPathBundleMap(PATH_BUNDLE_KEYS.attributeFeatureSwitches));
    const featureStats = Object.values(derivedStatCatalog.wired).filter(
        entry => entry.disable === derivedStatCatalog.disableModes.feature,
    );
    for (const entry of featureStats)
    {
        assert.ok(allowed.includes(entry.feature), entry.feature);
    }
});

test(fixture.names.fromCatalog, () =>
{
    const switches = FeatureSwitchesFromCatalog({
        catalog,
        featureCatalog: fixture.featureCatalog,
    });
    assert.deepEqual(switches, fixture.catalogSwitches);
});

test(fixture.names.section, () =>
{
    const { saved, draftOn, formulas } = fixture.section;
    const args = {
        saved,
        draft: draftOn,
        section: formulas,
        attributeId: null,
    };
    assert.equal(IsSectionDirty(args), true);
    assert.deepEqual(SectionSaveData(args).featureSwitches, draftOn.featureSwitches);
    assert.deepEqual(
        SectionResetData({
            ...args,
            saved,
            draft: draftOn,
        }).featureSwitches,
        saved.featureSwitches,
    );
    assert.equal(IsSectionDirty({
        ...args,
        draft: saved,
    }), false);
});
