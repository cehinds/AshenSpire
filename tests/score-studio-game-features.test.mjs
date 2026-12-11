// Score Studio's Features section model: the rows, the confirm a switch off may need, and the game
// file after a switch or a start mode choice. Cases are in tests/fixtures/game-features/.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ApplyModeSetting,
    ApplyStartMode,
    ApplySwitch,
    FeatureRows,
    HiddenSections,
    StartModeView,
    SwitchRequest,
    SyncSwitches,
} from '../tools/score-studio/contentEditor/featuresModel.js';
import {
    ReadJson,
    REGISTRY,
    realGame,
    WORDS,
} from './helpers/gameFeaturesFixture.mjs';

const { keys } = WORDS;
const cases = ReadJson(WORDS.paths.studioCases);
const stock = realGame();
const known = [
    ...cases.sectionIds,
    cases.otherSection,
];

function rowOf(rows, id)
{
    return rows.find((row) =>
    {
        return row.id === id;
    });
}

test(cases.titles.rows, () =>
{
    const rows = FeatureRows(REGISTRY, stock, known);
    assert.equal(rows.length, REGISTRY.features.length);
    const row = rowOf(rows, cases.rowFeature);
    assert.equal(row.on, true);
    assert.deepEqual(row.requireNames, cases.rowNeeds);
    assert.deepEqual(row.sectionIds, cases.rowSections);
    assert.deepEqual(rowOf(rows, cases.sectionFeature).sectionIds, cases.sectionIds);
});

test(cases.titles.confirm, () =>
{
    const request = SwitchRequest(REGISTRY, stock, cases.confirmFeature, false);
    assert.equal(request.needsConfirm, true);
    assert.deepEqual([...request.followNames].sort(), cases.confirmFollowers);
});

test(cases.titles.noConfirm, () =>
{
    assert.equal(SwitchRequest(REGISTRY, stock, cases.leafFeature, false).needsConfirm, false);
    const off = ApplySwitch(REGISTRY, stock, cases.confirmFeature, false);
    assert.equal(SwitchRequest(REGISTRY, off, cases.confirmFeature, true).needsConfirm, false);
});

test(cases.titles.apply, () =>
{
    const off = ApplySwitch(REGISTRY, stock, cases.leafFeature, false);
    assert.equal(rowOf(FeatureRows(REGISTRY, off, known), cases.leafFeature).on, false);
    assert.deepEqual(ApplySwitch(REGISTRY, off, cases.leafFeature, true), stock);
});

test(cases.titles.sync, () =>
{
    const held = structuredClone(stock);
    const off = ApplySwitch(REGISTRY, stock, cases.leafFeature, false);
    SyncSwitches(REGISTRY, held, off);
    assert.deepEqual(held, off);
    SyncSwitches(REGISTRY, held, stock);
    assert.deepEqual(held, stock);
});

test(cases.titles.mode, () =>
{
    const chosen = ApplyStartMode(REGISTRY, stock, cases.mode);
    const withCharacter = ApplyModeSetting(
        REGISTRY,
        chosen,
        keys.character,
        cases.fight[keys.character],
    );
    const withEnemy = ApplyModeSetting(
        REGISTRY,
        withCharacter,
        keys.enemy,
        cases.fight[keys.enemy],
    );
    assert.deepEqual(withEnemy[keys.features], cases.storedMode);
    const view = StartModeView(REGISTRY, withEnemy);
    assert.equal(view.modeId, cases.mode);
    assert.deepEqual(
        view.settings.map((setting) => setting.value),
        [cases.fight[keys.character], cases.fight[keys.enemy]],
    );
    const cleared = ApplyModeSetting(REGISTRY, withEnemy, keys.enemy, WORDS.empty);
    assert.equal(cleared[keys.features][cases.mode][keys.enemy], undefined);
    assert.deepEqual(ApplyStartMode(REGISTRY, chosen, REGISTRY.startModes.default), stock);
});

test(cases.titles.hidden, () =>
{
    assert.deepEqual(HiddenSections(REGISTRY, stock), []);
    const off = ApplySwitch(REGISTRY, stock, cases.hiddenFeature, false);
    assert.ok(HiddenSections(REGISTRY, off).includes(cases.hiddenSection));
    const back = ApplySwitch(REGISTRY, off, cases.hiddenFeature, true);
    assert.deepEqual(HiddenSections(REGISTRY, back), []);
});
