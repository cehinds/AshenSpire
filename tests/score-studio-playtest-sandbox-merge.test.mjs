// Tests for merging legacy Sandbox into Playtest (J): inline fightSetup builder, retired
// X:sandbox layout migration, and tab-button routing to Playtest.
import test from 'node:test';
import assert from 'node:assert/strict';

const STORE = new Map();
globalThis.localStorage ??= {
    getItem: (key) => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: (key) => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };

await import('../tools/score-studio/studio/cardEdit.js');
const { registries } = await import('../tools/score-studio/studio/studioCore.js');
const { ValidateFightSetup } = await import('../src/dev/fightSetup.js');
const {
    ActiveSandboxFightSetup,
    BuildPlaySandboxSetup,
    ResetSandboxScenarioCache,
    RollSandboxScenarioSpoils,
    UpdateSandboxScenario,
} = await import('../tools/score-studio/studio/playDebug/playSandboxScenarioModel.js');
const { MigrateRetiredPanes, NormalizeLayout } = await import(
    '../tools/score-studio/studio/workspace/panels/panelsNormalize.js'
);
const { LayoutConfig } = await import(
    '../tools/score-studio/studio/workspace/panels/panelsShared.js'
);
const { ToolPaneOfTabButton } = await import(
    '../tools/score-studio/studio/workspace/hosted/toolPanes.js'
);

test('BuildPlaySandboxSetup produces a valid fightSetup with class, enemy, deck, and edited card first', () =>
{
    const setup = BuildPlaySandboxSetup({
        classId: 'fixture.class',
        enemyId: 'fixture.enemy',
        includeEditedCard: true,
        editedCardId: 'fixture.edited',
        deckCardIds: [
            'fixture.one',
            'fixture.edited',
            'fixture.two',
            'fixture.three',
            'fixture.four',
            'fixture.five',
        ],
        handSize: 5,
    });
    assert.deepEqual(ValidateFightSetup(setup), []);
    assert.equal(setup.player.class, 'fixture.class');
    assert.deepEqual(setup.enemies, [{ enemy: 'fixture.enemy', count: 1 }]);
    assert.equal(setup.player.startingHand.length, 5);
    assert.equal(setup.player.startingHand[0], 'fixture.edited');
    assert.equal(
        setup.player.startingHand.filter((id) => id === 'fixture.edited').length,
        1,
        'edited card is moved to the front rather than duplicated',
    );
});

test('ActiveSandboxFightSetup stays null until customized, then returns a valid setup', () =>
{
    STORE.clear();
    ResetSandboxScenarioCache();
    assert.equal(ActiveSandboxFightSetup(), null);

    const sampleClass = registries.classes.ids()[1] || registries.classes.ids()[0];
    const sampleEnemy = registries.enemies.ids()[0];
    UpdateSandboxScenario({
        classId: sampleClass,
        enemyId: sampleEnemy,
        includeEditedCard: false,
        customActive: true,
    });
    const setup = ActiveSandboxFightSetup();
    assert.ok(setup);
    assert.deepEqual(ValidateFightSetup(setup), []);
    assert.equal(setup.player.class, sampleClass);
    assert.equal(setup.enemies[0].enemy, sampleEnemy);
});

test('MigrateRetiredPanes upgrades saved X:sandbox well tabs to J without duplicating J', () =>
{
    const panels = structuredClone(LayoutConfig.defaultPanels);
    panels.well.root = {
        type: 'group',
        id: 'g1',
        tabs: ['gallery', 'X:sandbox'],
        active: 'X:sandbox',
    };
    panels.well.closed = ['X:sandbox', 'K'];
    NormalizeLayout(panels);
    assert.deepEqual(panels.well.root.tabs, ['gallery', 'J']);
    assert.equal(panels.well.root.active, 'J');
    assert.deepEqual(panels.well.closed, ['K']);

    // When J is already open, legacy X:sandbox is detached rather than duplicated.
    const both = structuredClone(LayoutConfig.defaultPanels);
    both.well.root = {
        type: 'group',
        id: 'g1',
        tabs: ['gallery', 'J', 'X:sandbox'],
        active: 'J',
    };
    MigrateRetiredPanes(both);
    assert.deepEqual(both.well.root.tabs, ['gallery', 'J']);
});

test('ToolPaneOfTabButton routes hidden sandbox tab clicks to Playtest J', () =>
{
    assert.equal(ToolPaneOfTabButton({ dataset: { tab: 'sandbox' } }), 'J');
});

test(
    'Playtest Sandbox supports multi-enemy Encounter selection and RollSandboxScenarioSpoils',
    () =>
{
    STORE.clear();
    ResetSandboxScenarioCache();
    const multiEnc = registries.encounters.all().find(enc => (enc.enemies || []).length >= 2);
    assert.ok(multiEnc, 'Expected at least one multi-enemy encounter');
    UpdateSandboxScenario({
        classId: 'reaver',
        encounterId: multiEnc.id,
        act: 2,
        floor: 4,
        customActive: true,
    });
    const setup = ActiveSandboxFightSetup();
    assert.deepEqual(ValidateFightSetup(setup), []);
    assert.equal(setup.enemies.length, multiEnc.enemies.length);

    const rolled = RollSandboxScenarioSpoils(42);
    assert.equal(rolled.act, 2);
    assert.equal(rolled.floor, 4);
    assert.equal(rolled.enemyIds.length, multiEnc.enemies.length);
    assert.ok(rolled.spoils && Array.isArray(rolled.spoils.grants));
});
