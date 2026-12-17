import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/studioLocationGlobal.mjs';
import './helpers/studioStorageGlobal.mjs';
import { withKitDom } from './helpers/kit-dom.mjs';
import { DomTag } from '../tools/score-studio/studio/kit/dom.js';
import { Compare, TestSettings } from '../tools/score-studio/studio/workspace/systems/review.js';
import cases from './fixtures/score-studio-provider-preview.json' with { type: 'json' };
import settings from '../tools/score-studio/studio/config/studioSettings.json'
    with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/systems/systems.json'
    with { type: 'json' };
import {
    ProfileIssues,
    ProfileOf,
    ReadProfile,
    SaveProfile,
    TestProfile,
} from '../tools/score-studio/studio/workspace/systems/preferences.js';
import {
    InstallExtension,
    ProviderDetails,
} from '../tools/score-studio/studio/workspace/systems/registry.js';
import {
    SampleTuning,
    TuneCard,
} from '../tools/score-studio/studio/workspace/systems/tuning.js';

const sample = () => ({ ...ProfileOf(), ...cases.policy });
const version = config.providerVersion;

test(cases.migration, async t =>
{
    const original = structuredClone(settings);
    t.after(() =>
    {
        delete settings.workbench;
        Object.assign(settings, original);
    });
    const base = JSON.stringify({ ...settings, workbench: cases.legacy });
    const profile = ReadProfile(base);
    assert.equal(profile.expression, cases.legacy.choices.expression);
    assert.equal(profile.resource, config.defaults.resource);
    assert.equal(profile.foreign, undefined);
    assert.deepEqual(settings, original);
    const { next } = await SaveProfile({
        SaveFile(path, text, previous)
        {
            assert.equal(previous, base);
            this.next = text;
            return {};
        },
        ReadFile() { return this.next; },
    }, base, profile);
    const { workbench } = JSON.parse(next);
    assert.equal(workbench.version, config.version);
    assert.equal(workbench.providerVersion, version);
    assert.deepEqual(workbench.vendorData, cases.legacy.vendorData);
    assert.deepEqual(workbench.choices.foreign, cases.legacy.choices.foreign);
    assert.deepEqual(ReadProfile(next), profile);
});

test(cases.invalid, () =>
{
    for (const workbench of cases.invalidProfiles)
    {
        assert.throws(() => ReadProfile(JSON.stringify({ ...settings, workbench })));
    }
    assert.ok(ProfileIssues({ ...sample(), adjustment: cases.unrounded }).length);
    assert.ok(ProfileIssues({ ...sample(), allowance: -1 }).length);
    assert.deepEqual(ProfileIssues({ ...sample(), adjustment: config.operand.step }), []);
});

test(cases.example, () =>
{
    const profile = sample();
    const key = profile.resource;
    const card = { [key]: config.sample.cost };
    const input = { profile, card, key, method: profile.expression, operand: profile.adjustment };
    const adapter = {
        costs: row => ({ ...row }),
        write: (row, field, next) => { row[field] = next; },
        score: row => ({ raw: row[key], cp: row[key] * config.sample.change }),
    };
    assert.equal(TestProfile(profile).review, config.words.allowed);
    assert.equal(SampleTuning(profile).next, cases.target);
    assert.equal(TuneCard(input, adapter).card[key], cases.target);
    assert.equal(TuneCard(input, adapter).allowed, true);
    profile.allowance--;
    assert.equal(TestProfile(profile).review, config.words.denied);
    assert.equal(TuneCard(input, adapter).allowed, false);
    assert.equal(card[key], config.sample.cost);
});

test(cases.limits, () =>
{
    const profile = { ...sample(), adjustment: cases.rejected, expression: cases.set };
    assert.equal(SampleTuning(profile).next, config.words.denied);
    assert.equal(SampleTuning({ ...profile, resources: cases.clamp }).next, 0);
});

const formula = {
    slot: config.slots.expression,
    id: cases.extension,
    version,
    label: cases.extension,
};

test(cases.ownership, t =>
{
    const validator = {
        slot: config.slots.validation,
        id: cases.dependent,
        version,
        label: cases.dependent,
        requires: [formula],
    };
    const providers = [formula, validator];
    const remove = InstallExtension({ version, providers, supplier: cases.supplier }, {
        [formula.id]: amount => amount,
        [validator.id]: () => true,
    });
    t.after(remove);
    const details = ProviderDetails(formula.slot, formula.id);
    assert.equal(details.supplier, cases.supplier);
    assert.equal(details.dependents[0].id, validator.id);
    assert.equal(ProviderDetails(validator.slot, validator.id).requires[0].id, formula.id);
    remove();
    assert.throws(() => ProviderDetails(formula.slot, formula.id));
});

test(cases.binding, async t =>
{
    t.after(InstallExtension({ version, providers: [formula] }, {
        [formula.id]: () => NaN,
    }));
    const profile = { ...sample(), expression: formula.id };
    assert.throws(() => TestProfile(profile), { message: config.words.precision });
    let writes = 0;
    const api = { SaveFile() { writes++; } };
    await assert.rejects(SaveProfile(api, JSON.stringify(settings), profile));
    assert.equal(writes, 0);
});

test(cases.review, () => withKitDom(() =>
{
    const draft = sample();
    const view = {
        initial: ProfileOf(),
        baseline: ProfileOf(),
        doc: { read: () => structuredClone(draft) },
        summary: document.createElement(DomTag.Div),
        status: document.createElement(DomTag.Div),
        test: document.createElement(DomTag.Button),
        save: document.createElement(DomTag.Button),
        restoreField(field) { draft[field.id] = this.baseline[field.id]; },
    };
    TestSettings(view);
    assert.equal(view.status.textContent, config.words.testOk);
    assert.equal(document.activeElement, view.test);
    const changes = view.summary.querySelectorAll(DomTag.Button);
    changes[0].click();
    assert.equal(draft.expression, view.initial.expression);
    assert.equal(draft.adjustment, cases.policy.adjustment);
    view.pending = true;
    Compare(view, draft);
    assert.ok(view.summary.querySelectorAll(DomTag.Button).every(button => button.disabled));
}));
