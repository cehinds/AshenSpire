// Covers the extended Stance rules editor: Stance <-> Tag conversion, ID rename,
// saveable custom presets, dynamic outcome pair suggestions, schema validation, and
// stance effects & triggers firing in live combat.
import assert from 'node:assert/strict';
import {
    copyFileSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { mergeGameSettings, validateGameSchema } from '../engine/kernel/gameConfig.js';
import { contentBundle } from '../src/content/index.js';
import { createRng } from '../src/engine/rng.js';
import { fireOwnerHooks, hasEventTriggers } from '../src/engine/triggers.js';
import {
    DynamicEntryTriggers,
    EnqueueDynamicEntryEffects,
    RegisterDynamicEntrySource,
} from '../src/engine/dynamicEntryHooks.js';
import { setProfileStance } from '../src/engine/gameProfileCombat.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRegistries } from '../src/model/registries.js';
import {
    ActiveStanceEntriesFor,
    RenameStanceId,
    StanceEntryEffects,
    StanceListEngineKeys,
    SwitchStanceKind,
} from '../src/model/stanceList.js';
import { createRunState } from '../src/model/state.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { StanceRulesModel } from '../tools/score-studio/contentEditor/stanceRulesModel.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { createRunCombat } from './withoutWeaknesses.mjs';

const HERE = import.meta.url;
const readJson = path => JSON.parse(readFileSync(fileURLToPath(new URL(path, HERE)), 'utf8'));
const fixture = readJson('./fixtures/stance-rules-editor-cases.json');
const schema = readJson(`../${fixture.schemaFile}`);
const defaults = readJson(`../${fixture.defaultsFile}`);
const rulesConfig = readJson(`../${fixture.rulesConfigFile}`);
const scratch = mkdtempSync(join(tmpdir(), 'stance-rules-editor-'));

after(() =>
{
    rmSync(scratch, { recursive: true, force: true });
});

function scratchStore()
{
    const copyPath = join(scratch, fixture.bundleSource);
    mkdirSync(dirname(copyPath), { recursive: true });
    copyFileSync(join(REPO_ROOT, fixture.bundleSource), copyPath);
    const pathOf = (path) => path === fixture.bundleSource
        ? copyPath
        : join(REPO_ROOT, path);
    const api = {
        ReadFile: async (path) => readFileSync(pathOf(path), 'utf8'),
        SaveFile: async (path, text) =>
        {
            writeFileSync(pathOf(path), text);
            return { ok: true };
        },
    };
    return {
        copyPath,
        store: new ContentStore(api, 2, () => {}),
    };
}

test('SwitchStanceKind converts stance to tag and tag to stance cleanly', () =>
{
    const asTag = SwitchStanceKind(fixture.list, 'smash', 'tag');
    const smash = asTag.find(entry => entry.id === 'smash');
    const attack = asTag.find(entry => entry.id === 'attack');
    assert.equal(smash.kind, 'tag');
    assert.equal(smash.maneuver, 'smash');
    assert.equal(smash.beats, undefined);
    assert.deepEqual(attack.beats, []);
    const derivedAfterTag = StanceListEngineKeys(asTag);
    assert.ok(!derivedAfterTag.include.includes('smash'));
    assert.equal(derivedAfterTag.tags.smash, 'smash');

    const asStance = SwitchStanceKind(fixture.list, 'counter', 'stance');
    const counter = asStance.find(entry => entry.id === 'counter');
    assert.equal(counter.kind, 'stance');
    assert.equal(counter.maneuver, undefined);
    assert.deepEqual(counter.beats, []);
    const derivedAfterStance = StanceListEngineKeys(asStance);
    assert.ok(derivedAfterStance.include.includes('counter'));
    assert.equal(derivedAfterStance.tags.counter, undefined);
});

test('RenameStanceId updates stances, beats, outcomes, reads, predictions, and derived keys', () =>
{
    const { oldId, newId, triangle } = fixture.rename;
    const renamed = RenameStanceId({
        ...triangle,
        stances: structuredClone(fixture.list),
    }, oldId, newId);
    assert.ok(renamed.include.includes(newId));
    assert.ok(!renamed.include.includes(oldId));
    assert.deepEqual(renamed.beats.attack, [newId]);
    assert.deepEqual(renamed.beats[newId], ['guardStance']);
    assert.equal(renamed.map.smash, newId);
    assert.equal(renamed.overrides['core.heavy'], newId);
    assert.equal(renamed.noManeuver, newId);
    assert.equal(renamed.byEffect.fallback, newId);
    assert.equal(renamed.byEffect.rules[0].stance, newId);
    assert.deepEqual(renamed.defensiveFamily.members, ['guardStance', newId]);
    assert.equal(renamed.reads.attacking, newId);
    assert.equal(renamed.predictionStances.Smash.stance, newId);
    assert.equal(renamed.outcomes.bonusType[`${newId}>guardStance`], 'flat');
    assert.equal(renamed.outcomes.bonusAmount[`attack>${newId}`], 1.5);
});

test('StanceRulesModel saves, applies, and deletes named presets and validates against schema', async () =>
{
    const { copyPath, store } = scratchStore();
    const model = new StanceRulesModel(store, rulesConfig, fixture.bundleSource);
    await model.Load();

    model.AddEntry(fixture.preset.newEntry);
    const presetId = model.SavePreset(fixture.preset.name);
    assert.ok(presetId);
    assert.equal(model.ActivePresetId(), presetId);
    assert.equal(model.Presets()[presetId].name, fixture.preset.name);

    const savedResult = await store.SaveAll();
    assert.deepEqual(savedResult.saved, [fixture.bundleSource]);
    const written = JSON.parse(readFileSync(copyPath, 'utf8'));
    const merged = mergeGameSettings(defaults, written.modules.stances.settings);
    assert.doesNotThrow(() => validateGameSchema(merged, schema));

    model.ApplyBuiltIn('triangle');
    assert.equal(model.ActivePresetId(), '');
    assert.ok(!model.List().some(entry => entry.id === fixture.preset.newEntry.id));

    assert.equal(model.ApplyPreset(presetId), true);
    assert.equal(model.ActivePresetId(), presetId);
    assert.ok(model.List().some(entry => entry.id === fixture.preset.newEntry.id));

    model.DeletePreset(presetId);
    assert.equal(model.Presets()[presetId], undefined);
    assert.equal(model.ActivePresetId(), '');
});

test('pairs option source derives all winner>loser pairs from dynamic stances', () =>
{
    const options = SourceOptions(
        {
            pairs: {
                from: { entry: 'triangle.include' },
                separator: '>',
            },
        },
        {
            sections: [],
            store: null,
            entryValue: {
                triangle: {
                    include: fixture.pairsCase.stances,
                },
            },
        },
    );
    assert.deepEqual(options, fixture.pairsCase.expected);
});

test('stance entry effects and triggers run in live combat when the stance is held', () =>
{
    const customEntry = fixture.preset.newEntry;
    const customStances = [
        ...structuredClone(defaults.triangle.stances),
        structuredClone(customEntry),
    ];
    const derived = StanceListEngineKeys(customStances);
    const profile = resolveGameProfile({
        formatVersion: 1,
        core: 'ashen.core@2.0.0',
        modules: {
            stances: {
                ruleset: 'triangle',
                triangle: {
                    ...structuredClone(defaults.triangle),
                    stances: customStances,
                    ...derived,
                },
            },
        },
    });
    const reg = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, profile)),
        profile,
    );
    const run = createRunState({
        registries: reg,
        classId: 'reaver',
        seed: 77,
    });
    const combat = createRunCombat({
        registries: reg,
        run,
        rng: createRng(77),
        enemyIds: ['wanderingSoldier'],
    });
    const queued = [];
    const origEnqueue = combat.enqueue;
    combat.enqueue = (action) =>
    {
        queued.push(action);
        return origEnqueue.call(combat, action);
    };

    setProfileStance(combat, combat.player, {
        combatProfile: {
            camp: 'physical',
            maneuver: customEntry.id,
            range: 'melee',
        },
    });
    assert.equal(combat.player.combatStance.maneuver, customEntry.id);
    assert.equal(ActiveStanceEntriesFor(profile.modules.stances.triangle, combat.player.combatStance).length, 1);
    assert.equal(StanceEntryEffects(customEntry).length, 1);
    assert.ok(queued.some(action => action.effect?.op === 'block' && action.effect?.amount === 2));

    assert.equal(hasEventTriggers(combat, 'ownerTurnEnd'), true);
    queued.length = 0;
    fireOwnerHooks(combat, combat.player, 'ownerTurnEnd');
    assert.ok(queued.some(action => action.effect?.op === 'block' && action.effect?.amount === 3));
});

test('dynamicEntryHooks supports registering arbitrary future dynamic effect and trigger sources', () =>
{
    const customEntry = {
        id: 'stormAura',
        effects: [{ op: 'block', target: 'self', amount: 4 }],
        triggers: [{ on: 'ownerTurnEnd', do: [{ op: 'draw', target: 'self', amount: 1 }] }],
    };
    const unregister = RegisterDynamicEntrySource('aura', () => [customEntry]);
    try
    {
        const owner = { id: 'player', kind: 'player', alive: true };
        const triggers = DynamicEntryTriggers({}, owner, 'player', 'ownerTurnEnd');
        const auraTrigger = triggers.find(row => row.origin.id === 'stormAura');
        assert.ok(auraTrigger);
        assert.equal(auraTrigger.key, 'dynamicRule:player:stormAura:0:ownerTurnEnd');
        assert.equal(auraTrigger.origin.kind, 'dynamic');

        const queued = [];
        EnqueueDynamicEntryEffects({ enqueue: action => queued.push(action) }, owner, [customEntry], 'aura');
        assert.equal(queued.length, 1);
        assert.equal(queued[0].target, owner);
        assert.equal(queued[0].meta.dynamicEntry, true);
        assert.equal(queued[0].meta.triggeredBy.id, 'stormAura');
    }
    finally
    {
        unregister();
    }
});
