// Score Studio's surfaces hide what a switched-off feature owns and show it again when the
// feature is on. Cases are in tests/fixtures/feature-ownership/surfaces.json.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { MemoryStorage } from './helpers/studioStorage.mjs';
import {
    BuildActiveFeatureManifest,
    ReconcileCard,
} from '../src/model/featureReconciler.js';
import surfaces from './fixtures/feature-ownership/surfaces.json' with { type: 'json' };

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { TriggerEffectChoices, CardEffectChoices } = await import(
    '../tools/score-studio/studio/workspace/inspector/triggerEffectChoices.js'
);
const { OffFeatureKinds, SkippedWithOffFeature } = await import(
    '../tools/score-studio/studio/features/offFeatureFilter.js'
);
const { FieldVisibility } = await import('../tools/score-studio/contentEditor/fieldVisibility.js');
const { LoadEntries } = await import('../tools/score-studio/contentEditor/contentEntries.js');
const { IsFieldHidden, WithoutOffFeature } = await import(
    '../tools/score-studio/studio/features/offFeatureFilter.js'
);
const { OptionListState, SetOptionActive } = await import(
    '../tools/score-studio/contentEditor/optionListModel.js'
);
const { TriggerEventChoices } = await import(
    '../tools/score-studio/studio/workspace/inspector/triggersModel.js'
);

function valuesOf(choices)
{
    return choices.map((choice) =>
    {
        return choice.value;
    });
}

function withPoiseOff()
{
    state.gameContent = {
        [surfaces.gameFile]: JSON.stringify(surfaces.poiseOffGame),
    };
}

function withPoiseOn()
{
    state.gameContent = {};
}

function assertHides(listBuilder, hiddenIds, shownIds)
{
    withPoiseOn();
    const before = valuesOf(listBuilder());
    hiddenIds.forEach((id) => assert.ok(before.includes(id), id));
    withPoiseOff();
    const after = valuesOf(listBuilder());
    hiddenIds.forEach((id) => assert.ok(!after.includes(id), id));
    shownIds.forEach((id) => assert.ok(after.includes(id), id));
    withPoiseOn();
}

test(surfaces.titles.effects, () =>
{
    assertHides(TriggerEffectChoices, surfaces.effects.hidden, surfaces.stillShown.effects);
});

test(surfaces.titles.cardEffects, () =>
{
    assertHides(CardEffectChoices, surfaces.effects.hidden, surfaces.stillShown.effects);
});

test(surfaces.titles.events, () =>
{
    assertHides(TriggerEventChoices, surfaces.events.hidden, surfaces.stillShown.events);
});

function readJson(path)
{
    return JSON.parse(readFileSync(new URL(path, import.meta.url), surfaces.encoding));
}

function shownBonusKeys(rows)
{
    const skipped = SkippedWithOffFeature(
        OffFeatureKinds.stanceBonusKeys,
        surfaces.stanceBonus.configuredSkip,
    );

    return Object.values(rows)
        .filter((row) => row && typeof row === typeof surfaces)
        .flatMap((row) => Object.keys(row))
        .filter((key) => !skipped.includes(key));
}

test(surfaces.titles.stanceBonus, () =>
{
    const content = readJson(surfaces.stanceBonus.file);
    const rows = surfaces.stanceBonus.rowsPath.reduce((node, key) => node[key], content);
    withPoiseOn();
    const before = shownBonusKeys(rows);
    surfaces.stanceBonus.hidden.forEach((key) => assert.ok(before.includes(key), key));
    withPoiseOff();
    const after = shownBonusKeys(rows);
    surfaces.stanceBonus.hidden.forEach((key) => assert.ok(!after.includes(key), key));
    surfaces.stanceBonus.stillShown.forEach((key) => assert.ok(after.includes(key), key));
    withPoiseOn();
});

test(surfaces.titles.fields, () =>
{
    const visibility = new FieldVisibility(null);
    const { userHidden } = surfaces.fields;
    visibility.Save(userHidden.section, [userHidden.path]);
    withPoiseOff();
    for (const field of surfaces.fields.hidden)
    {
        assert.ok(visibility.EffectivelyHidden(field.section).has(field.path), field.path);
        assert.ok(!visibility.Hidden(field.section).has(field.path), field.path);
    }
    assert.ok(visibility.EffectivelyHidden(userHidden.section).has(userHidden.path));
    withPoiseOn();
    for (const field of surfaces.fields.hidden)
    {
        assert.ok(!visibility.EffectivelyHidden(field.section).has(field.path), field.path);
    }
});

function ignoreChange()
{
}

function fakeStore(root)
{
    return {
        Load: async () => root,
        Root: () => root,
        MarkChanged: ignoreChange,
    };
}

async function entryKeysShown()
{
    const store = fakeStore(structuredClone(surfaces.entries.fileRoot));
    const entries = await LoadEntries(surfaces.entries.section, {}, store);

    return entries.map((entry) => entry.key);
}

test(surfaces.titles.entries, async () =>
{
    withPoiseOn();
    const before = await entryKeysShown();
    surfaces.entries.hidden.forEach((key) => assert.ok(before.includes(key), key));
    withPoiseOff();
    const after = await entryKeysShown();
    surfaces.entries.hidden.forEach((key) => assert.ok(!after.includes(key), key));
    surfaces.entries.stillShown.forEach((key) => assert.ok(after.includes(key), key));
    assert.ok(!before.includes(surfaces.entries.switchedOff));
    assert.ok(!after.includes(surfaces.entries.switchedOff));
    withPoiseOn();
});

test(surfaces.titles.enemies, () =>
{
    const { poiseField, weaknessEffects, weaknessHidden } = surfaces.enemies;
    const optionsOf = () => WithoutOffFeature(
        weaknessEffects,
        OffFeatureKinds.weaknessEffects,
        (effect) => effect,
    );
    withPoiseOn();
    assert.ok(!IsFieldHidden(poiseField.section, poiseField.path));
    assert.ok(optionsOf().includes(weaknessHidden));
    withPoiseOff();
    assert.ok(IsFieldHidden(poiseField.section, poiseField.path));
    assert.ok(!optionsOf().includes(weaknessHidden));
    assert.deepEqual(readJson(surfaces.enemies.configFile).poiseFieldOwner, poiseField);
    withPoiseOn();
});

test(surfaces.titles.audit, () =>
{
    const manifest = BuildActiveFeatureManifest({ systemModules: surfaces.audit.systemModules });
    const report = ReconcileCard(surfaces.audit.card, manifest);
    assert.ok(report.reasons.includes(surfaces.audit.reason));
});

test(surfaces.titles.reader, () =>
{
    const list = surfaces.optionList;
    const idOf = (id) => id;
    const ids = Object.keys(list.root.rules);
    state.gameContent = { [list.file]: JSON.stringify(list.root) };
    const shown = WithoutOffFeature(ids, list.kind, idOf);
    assert.ok(shown.includes(list.on));
    assert.ok(!shown.includes(list.off));
    state.gameContent = {};
    assert.ok(WithoutOffFeature(ids, list.kind, idOf).includes(list.off));
});

test(surfaces.titles.editor, () =>
{
    const list = surfaces.optionList;
    const root = structuredClone(list.root);
    const store = fakeStore(root);
    const before = OptionListState(store, list.file, list.kind);
    assert.ok(before.active.includes(list.on));
    assert.ok(before.addable.includes(list.off));
    assert.ok(!before.addable.includes(list.retired));
    assert.ok(!before.active.includes(list.retired));
    SetOptionActive(store, list.file, list.kind, list.off, true);
    assert.ok(OptionListState(store, list.file, list.kind).active.includes(list.off));
    SetOptionActive(store, list.file, list.kind, list.on, false);
    assert.equal(root.rules[list.on][list.flag], false);
    assert.equal(root.rules[list.on][list.kept], list.root.rules[list.on][list.kept]);
    assert.ok(OptionListState(store, list.file, list.kind).addable.includes(list.on));
});
