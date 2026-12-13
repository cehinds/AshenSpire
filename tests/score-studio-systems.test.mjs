import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/studioLocationGlobal.mjs';
import './helpers/studioStorageGlobal.mjs';
import lab from './fixtures/score-studio-world-lab.json' with { type: 'json' };
import {
    Opponents,
    RecordRules,
    ReplayRules,
    RuleProviders,
} from '../tools/score-studio/studio/workspace/ruleSimulation.js';
import cases from './fixtures/score-studio-systems.json' with { type: 'json' };
import settings from '../tools/score-studio/studio/config/studioSettings.json'
    with { type: 'json' };
import scenes from '../tools/score-studio/studio/workspace/worldStyles.json' with { type: 'json' };
import { DraftDocument } from '../tools/score-studio/studio/workspace/systems/document.js';
import {
    InstallExtension,
    ProviderRegistry,
} from '../tools/score-studio/studio/workspace/systems/registry.js';
import {
    FieldOptions,
    InitialScene,
    ProfileIssues,
    ProfileOf,
    ReadProfile,
    SaveProfile,
    SceneChoices,
    SuggestProfile,
} from '../tools/score-studio/studio/workspace/systems/preferences.js';
import config from '../tools/score-studio/studio/workspace/systems/systems.json'
    with { type: 'json' };
import { TuneCard } from '../tools/score-studio/studio/workspace/systems/tuning.js';

const fixture = () => ({ count: cases.initial });
const increment = draft => ({ count: draft.count + cases.increment });

test(cases.atomic, () =>
{
    const doc = new DraftDocument(fixture());
    const revision = doc.revision;
    doc.execute([increment, increment], revision);
    const updated = doc.read();
    assert.equal(updated.count, cases.initial + cases.increment + cases.increment);
    assert.throws(() => doc.execute([increment], revision));
    assert.throws(() => doc.markSaved(revision));
    doc.undo();
    assert.deepEqual(doc.read(), fixture());
    assert.equal(doc.dirty, false);
    assert.equal(doc.canUndo, false);
    doc.redo();
    doc.markSaved(doc.revision);
    assert.deepEqual(doc.read(), updated);
    assert.equal(doc.dirty, false);
    doc.execute([increment]);
    doc.revert();
    assert.deepEqual(doc.read(), updated);
});

test(cases.copy, () =>
{
    const start = fixture();
    const doc = new DraftDocument(start, {
        validate: value => value.count < cases.initial ? [cases.bad] : [],
    });
    start.count++;
    const copy = doc.read();
    copy.count++;
    assert.equal(doc.replace(fixture()), false);
    assert.equal(doc.canUndo, false);
    doc.execute([increment]);
    doc.undo();
    assert.throws(() => doc.execute([increment, () => ({ count: cases.low })]));
    assert.deepEqual(doc.read(), fixture());
    assert.ok(doc.canRedo);
    doc.execute([increment]);
    assert.equal(doc.canRedo, false);
});

test(cases.limits, () =>
{
    const doc = new DraftDocument(fixture(), { limit: cases.limit });
    for (let index = 0; index <= cases.limit; index++)
    {
        doc.execute([increment]);
    }
    while (doc.canUndo)
    {
        doc.undo();
    }
    assert.equal(doc.read().count, cases.initial + cases.increment);
});

test(cases.provider, () =>
{
    const registry = new ProviderRegistry();
    const first = { id: cases.name, slot: cases.slot, version: cases.v1 };
    const second = { ...first, id: cases.sample };
    const a = { ...first, run: increment };
    const b = { ...second, run: increment, requires: [first] };
    assert.throws(() => registry.install([b]));
    assert.throws(() => registry.install([{ ...a, requires: [second] }, b]));
    assert.throws(() => registry.install([a, a]));
    assert.deepEqual(registry.versions(), []);
    const removeFirst = registry.install([a]);
    const removeSecond = registry.install([b]);
    assert.throws(removeFirst);
    assert.throws(() => registry.resolve(first.slot, first.id, cases.v2));
    assert.equal(registry.resolve(second.slot, second.id), increment);
    removeSecond();
    removeFirst();
    assert.deepEqual(registry.versions(), []);
});

function useSettings(t)
{
    const original = structuredClone(settings);
    t.after(() =>
    {
        delete settings.workbench;
        Object.assign(settings, original);
    });
    return JSON.stringify(original);
}

test(cases.store, async t =>
{
    const base = useSettings(t);
    const profile = ReadProfile(base);
    profile.combat = cases.seed;
    profile.assets = cases.sorted;
    profile.themes = cases.scene;
    const api = {
        async SaveFile(path, next, previous)
        {
            assert.equal(previous, base);
            this.next = next;
            return {};
        },
        async ReadFile() { return this.next; },
    };
    const result = await SaveProfile(api, base, profile);
    assert.deepEqual(ReadProfile(result.next), profile);
    assert.equal(settings.sandbox.seed, cases.seed);
    assert.deepEqual(JSON.parse(result.next).equipmentBudget, JSON.parse(base).equipmentBudget);
    assert.equal(InitialScene(scenes.previewScene), cases.scene);
    const original = structuredClone(scenes.choices);
    const sorted = SceneChoices(scenes.choices);
    assert.deepEqual(scenes.choices, original);
    assert.deepEqual(sorted, original.sort((a, b) => a.label.localeCompare(b.label)));
});

test(cases.stale, async t =>
{
    const base = useSettings(t);
    const profile = ReadProfile(base);
    assert.ok(ProfileIssues({ ...profile, unknown: true }).length);
    assert.ok(ProfileIssues({ ...profile, combat: -1 }).length);
    assert.ok(ProfileIssues({ ...profile, resources: cases.bad }).length);
    assert.ok(ProfileIssues({ ...profile, history: cases.scalar }).length);
    assert.throws(() => ReadProfile(JSON.stringify({ workbench: { version: cases.v2 } })));
    const changed = { ...profile, combat: cases.seed };
    await assert.rejects(SaveProfile({
        SaveFile() { throw new Error(cases.bad); },
    }, base, changed));
    await assert.rejects(SaveProfile({
        SaveFile() { return {}; },
        ReadFile() { return base; },
    }, base, changed));
    assert.deepEqual(ProfileOf(), profile);
});

const adapter = {
    costs: card => ({ stamina: card.count }),
    write: (card, key, value) => { card.count = value; },
    score: card => ({ cp: card.count * cases.weight, raw: card.count * cases.weight }),
};

function request()
{
    return {
        card: fixture(),
        operand: cases.scalar,
        key: cases.price,
        method: cases.multi,
        profile: { ...ProfileOf(), arithmetic: cases.ceil },
    };
}

test(cases.preview, () =>
{
    const input = request();
    const result = TuneCard(input, adapter);
    assert.equal(result.next, Math.ceil(cases.initial * cases.scalar));
    assert.equal(result.change, (result.next - cases.initial) * cases.weight);
    assert.deepEqual(input.card, fixture());
    input.operand = -cases.amount;
    input.method = cases.exact;
    input.profile.resources = cases.reject;
    assert.throws(() => TuneCard(input, adapter));
    input.profile.resources = cases.clamp;
    assert.equal(TuneCard(input, adapter).next, cases.low);
});

test(cases.safety, () =>
{
    const input = request();
    input.profile.validation = cases.block;
    assert.equal(TuneCard(input, adapter).allowed, false);
    assert.throws(() => TuneCard({ ...input, operand: NaN }, adapter));
    assert.throws(() => TuneCard({ ...input, method: cases.bad }, adapter));
});

test(cases.extension, () =>
{
    const field = config.groups.flatMap(group => group.fields).find(f => f.id === cases.formula);
    const entry = {
        slot: field.id,
        version: cases.v1,
        id: cases.name,
        label: cases.desc,
    };
    const manifest = { version: cases.v1, providers: [entry] };
    const handlers = { [entry.id]: (base, value) => base + value + value };
    const input = request();
    input.profile.expression = entry.id;
    input.method = entry.id;
    input.operand = cases.increment;
    const original = FieldOptions(field);
    assert.ok(ProfileIssues(input.profile).length);
    assert.throws(() => InstallExtension(manifest, {}));
    assert.throws(() => InstallExtension({ ...manifest, version: cases.v2 }, handlers));
    const remove = InstallExtension(manifest, handlers);
    try
    {
        assert.deepEqual(ProfileIssues(input.profile), []);
        assert.equal(FieldOptions(field).at(-1).label, cases.desc);
        assert.equal(TuneCard(input, adapter).next, cases.initial + cases.increment * cases.other);
        assert.throws(() => InstallExtension(manifest, handlers));
    }
    finally
    {
        remove();
    }
    assert.deepEqual(FieldOptions(field), original);
    const proposed = SuggestProfile(input.profile);
    assert.equal(proposed.expression, config.defaults.expression);
    assert.equal(input.profile.expression, entry.id);
    assert.equal(proposed.arithmetic, input.profile.arithmetic);
    assert.throws(() => SuggestProfile({ ...input.profile, unknown: true }));
    assert.throws(() => SuggestProfile({ ...input.profile, history: -1 }));
    assert.throws(() => TuneCard(input, adapter));
});

async function configure(base, values)
{
    const profile = { ...ReadProfile(base), ...values };
    const { next } = await SaveProfile({
        async SaveFile(path, text, previous)
        {
            assert.equal(path, config.path);
            assert.equal(previous, base);
            this.saved = text;
            return {};
        },
        async ReadFile()
        {
            return this.saved;
        },
    }, base, profile);
    assert.deepEqual(ReadProfile(next), profile);
    return next;
}

function provider(slot, id)
{
    return {
        slot,
        id,
        version: config.providerVersion,
        label: id,
    };
}

test(cases.registration, t =>
{
    const base = useSettings(t);
    const fields = config.groups.flatMap(group => group.fields).filter(field => field.slot);
    const slots = fields.map(field => field.slot).sort();
    assert.deepEqual(slots, Object.values(config.slots).sort());
    for (const field of fields)
    {
        assert.ok(FieldOptions(field).some(option => option.value === ReadProfile(base)[field.id]));
    }
    const input = JSON.parse(base);
    input.workbench = { version: config.version, providerVersion: cases.v2 };
    assert.throws(() => ReadProfile(JSON.stringify(input)));
    const entry = provider(config.slots.combat, cases.early);
    entry.version = cases.v2;
    assert.throws(() => InstallExtension({
        version: config.providerVersion,
        providers: [entry],
    }, { [entry.id]: increment }));
});

test(cases.historyChoice, async t =>
{
    const base = useSettings(t);
    const old = new DraftDocument(fixture());
    await configure(base, { undoPolicy: cases.checkpoint });
    const current = new DraftDocument(fixture());
    for (const doc of [old, current])
    {
        doc.execute([increment]);
        doc.execute([increment]);
        doc.undo();
        doc.markSaved(doc.revision);
    }
    assert.ok(old.canUndo && old.canRedo);
    assert.equal(current.canUndo, false);
    assert.equal(current.canRedo, false);
    assert.equal(current.dirty, false);
    current.execute([increment]);
    assert.ok(current.undo());
    assert.deepEqual(current.read(), increment(fixture()));
});

test(cases.combatChoice, async t =>
{
    const base = useSettings(t);
    const card = { ...lab.card, triggers: [lab.rule] };
    const options = {
        hp: cases.health,
        event: lab.rule.on,
        enemy: Opponents()[0].value,
        times: lab.times,
    };
    const original = RecordRules(card, options);
    assert.equal(original.result.steps.length, lab.times);
    const saved = await configure(base, { simulation: cases.stop });
    const stopped = RecordRules(card, options);
    assert.equal(stopped.result.steps.length, 1);
    assert.equal(stopped.result.settings.provider.id, cases.stop);
    assert.ok(ReplayRules(original).matches);
    await configure(saved, { simulation: ReadProfile(base).simulation });
    assert.ok(ReplayRules(stopped).matches);

    const { combat, history } = config.slots;
    const run = RuleProviders.resolve(combat, cases.stop);
    const remove = InstallExtension({
        version: config.providerVersion,
        providers: [
            provider(combat, cases.early),
            provider(history, cases.limited),
        ],
    }, {
        [cases.early]: run,
        [cases.limited]: () => ({ limit: 1, clearOnSave: false }),
    });
    t.after(remove);
    await configure(base, { simulation: cases.early, undoPolicy: cases.limited });
    const live = RecordRules(card, options);
    assert.equal(live.result.steps.length, 1);
    const doc = new DraftDocument(fixture());
    doc.execute([increment]);
    doc.execute([increment]);
    doc.undo();
    assert.equal(doc.canUndo, false);
    remove();
    assert.throws(() => ReplayRules(live));
    assert.deepEqual(RecordRules(card, options), original);
});

test(cases.artChoice, async t =>
{
    const base = useSettings(t);
    const { themes, assets } = config.slots;
    const remove = InstallExtension({
        version: config.providerVersion,
        providers: [
            provider(themes, cases.open),
            provider(assets, cases.reverse),
        ],
    }, {
        [cases.open]: () => cases.opening,
        [cases.reverse]: choices =>
        {
            choices[0].label = cases.bad;
            return choices.reverse();
        },
    });
    t.after(remove);
    const original = structuredClone(scenes.choices);
    await configure(base, { themes: cases.open, assets: cases.reverse });
    assert.equal(InitialScene(scenes.previewScene), cases.opening);
    assert.deepEqual(SceneChoices(scenes.choices), [...original].reverse());
    assert.deepEqual(scenes.choices, original);
    remove();
    assert.equal(InitialScene(scenes.previewScene), scenes.previewScene);
    assert.deepEqual(SceneChoices(scenes.choices), original);
    assert.deepEqual(SuggestProfile(ProfileOf()), ReadProfile(base));
});

test(cases.refuse, async t =>
{
    const base = useSettings(t);
    const { history, themes, assets } = config.slots;
    const remove = InstallExtension({
        version: config.providerVersion,
        providers: [
            provider(themes, cases.open),
            provider(history, cases.limited),
            provider(assets, cases.reverse),
        ],
    }, {
        [cases.open]: () => cases.bad,
        [cases.limited]: limit => ({ limit: limit + 1, clearOnSave: false }),
        [cases.reverse]: choices => choices.fill(choices[0]),
    });
    t.after(remove);
    let writes = 0;
    const api = { SaveFile() { writes++; } };
    const original = ReadProfile(base);
    const verify = async (changes, message) =>
    {
        const proposal = { ...original, ...changes };
        await assert.rejects(SaveProfile(api, base, proposal), { message });
    };
    await verify({ themes: cases.open }, config.words.invalidScene);
    await verify({ assets: cases.reverse }, config.words.invalidAssets);
    await verify({ undoPolicy: cases.limited }, config.words.invalidHistory);
    assert.equal(writes, 0);
    assert.deepEqual(ProfileOf(), original);
});

test(cases.badTuning, () =>
{
    const input = request();
    const { expression, resources, validation } = config.slots;
    const failures = [
        [expression, cases.bad],
        [resources, cases.scalar],
        [resources, -1],
        [resources, cases.amount],
        [validation, cases.bad],
    ];
    for (const [slot, invalid] of failures)
    {
        const provider = { slot, id: cases.name, version: cases.v1, label: cases.desc };
        const remove = InstallExtension(
            { version: cases.v1, providers: [provider] },
            { [provider.id]: () => invalid },
        );
        try
        {
            const method = slot === expression ? provider.id : input.method;
            const profile = { ...input.profile, [slot]: provider.id };
            assert.throws(() => TuneCard({ ...input, profile, method }, adapter));
            assert.deepEqual(input.card, fixture());
        }
        finally
        {
            remove();
        }
    }
});
