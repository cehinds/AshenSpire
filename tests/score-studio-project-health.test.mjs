import test from 'node:test';
import assert from 'node:assert/strict';
import { scoring } from '../src/content/generated/scoring.js';
import { withKitDom } from './helpers/dom.mjs';
import { DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';
import { CreateMemoryBackend, ProjectBackendKind } from '../tools/score-studio/projects/projectBackends.js';
import { ProjectStore } from '../tools/score-studio/projects/projectStore.js';
import { ParseProjectRecord } from '../tools/score-studio/projects/projectFormat.js';
import profile from '../tools/score-studio/studio/config/studioSettings.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/health/projectHealth.json' with { type: 'json' };
import { ShowHealth } from '../tools/score-studio/studio/workspace/health/healthView.js';
import {
    CheckProject,
    RecoveryRecord,
    RepairSnapshot,
} from '../tools/score-studio/studio/workspace/health/healthReport.js';
import fixture from './fixtures/score-studio-project-health.json' with { type: 'json' };

const { words } = config;
const { titles, failures, recovery, selectors } = fixture;

function source()
{
    const { project, snapshot, cards } = structuredClone(fixture);
    snapshot.scoring = structuredClone(scoring);
    return {
        ...project,
        cards,
        snapshot,
        autosave: true,
        store: {
            kind: ProjectBackendKind.Files,
            Read: async id => ({ ...project, id, snapshot }),
        },
        readDraft: () => null,
        readSystems: () => JSON.stringify(profile),
    };
}

test(titles.healthy, async () =>
{
    const input = source();
    input.readDraft = () => JSON.stringify(input.snapshot);
    const view = await CheckProject(input);
    assert.deepEqual(view.issues, []);
    assert.equal(view.systemsOk, true);
    assert.equal(view.entries, input.snapshot.customDecks[0].cardIds.length);
    assert.deepEqual(view.draft, view.snapshot);
    input.snapshot.customDecks.pop();
    assert.equal(view.snapshot.customDecks.length, 1);
});

test(titles.stale, async () =>
{
    const input = source();
    input.store.Read = async () => ({ savedAt: input.snapshot.savedAt });
    input.readDraft = () => failures.corruptDraft;
    input.failed = true;
    const report = await CheckProject(input);
    assert.deepEqual(new Set(report.issues), new Set([words.failed, words.badDraft, words.stale]));
    assert.equal(report.draftInvalid, true);
});

test(titles.unavailable, async () =>
{
    const input = source();
    input.readDraft = () =>
    {
        throw new Error(failures.blocked);
    };
    input.store.Read = input.readDraft;
    input.readSystems = input.readDraft;
    input.store.kind = ProjectBackendKind.Memory;
    const report = await CheckProject(input);
    assert.deepEqual(report.snapshot, input.snapshot);
    for (const issue of [words.draftUnavailable, words.unreadable, words.providerFailed, words.memory])
    {
        assert.ok(report.issues.some(line => line.startsWith(issue)));
    }
});

test(titles.invalid, async () =>
{
    const input = source();
    input.store.Read = async () => null;
    input.snapshot.scoring = null;
    input.readSystems = () => JSON.stringify({
        ...profile,
        workbench: failures.unsupported,
    });
    const report = await CheckProject(input);
    assert.ok(report.issues.includes(words.gone));
    assert.ok(report.issues.includes(words.scoring));
    assert.equal(report.profile.arithmetic, failures.unsupported.choices.arithmetic);
    assert.equal(report.systemsOk, false);
});

test(titles.repair, async () =>
{
    const input = source();
    input.snapshot.customDecks = structuredClone(fixture.broken);
    const report = await CheckProject(input);
    assert.equal(report.broken.length, fixture.broken.length);
    assert.throws(() => RepairSnapshot(report, recovery.missing), { message: words.incomplete });
    assert.throws(() => RepairSnapshot(report, recovery.unavailable), { message: words.incomplete });
    const copy = RepairSnapshot(report, recovery.replacements);
    assert.deepEqual(copy.customDecks.map(deck => deck.cardIds), recovery.expectedIds);
    assert.deepEqual(copy.customDecks.map(deck => deck.copies), recovery.expectedCopies);
    assert.deepEqual(input.snapshot.customDecks, fixture.broken);
    assert.deepEqual(report.snapshot.customDecks, fixture.broken);
    assert.deepEqual((await CheckProject({ ...input, snapshot: copy })).issues, []);
});

test(titles.isolation, async () =>
{
    const input = source();
    const backup = RecoveryRecord(input.name, input.snapshot, recovery.selection);
    const file = JSON.stringify(backup);
    assert.deepEqual(ParseProjectRecord(file).workingContext, recovery.selection);
    const store = new ProjectStore({ backend: CreateMemoryBackend() });
    const first = await store.Import(file);
    const second = await store.Import(file);
    assert.notEqual(first.id, input.id);
    assert.notEqual(first.id, second.id);
    assert.deepEqual((await store.Read(first.id)).snapshot, input.snapshot);
});

test(titles.controls, async () =>
{
    const input = source();
    input.snapshot.customDecks = [structuredClone(fixture.broken[0])];
    const target = { deckId: input.snapshot.customDecks[0].id };
    input.readProblems = () => [{ path: input.name, text: words.badDeck, target }];
    const report = await CheckProject(input);
    assert.deepEqual(report.problems, input.readProblems());
    withKitDom(({ document, Event }) =>
    {
        const host = document.createElement(DomTag.Div);
        const outputs = [];
        let opened;
        ShowHealth(host, report, input, {
            export: value => outputs.push(value),
            settings() {},
            open(item)
            {
                opened = item;
            },
        });
        const buttons = [...host.querySelectorAll(DomTag.Button)];
        const button = buttons.find(node => node.textContent === words.open);
        button.click();
        assert.deepEqual(opened, target);
        const inspect = host.querySelector(selectors.inspect);
        inspect.open = true;
        inspect.ontoggle();
        const json = host.querySelector(selectors.data);
        assert.equal(json.readOnly, true);
        assert.deepEqual(JSON.parse(json.value), input.snapshot);
        host.querySelector(selectors.export).click();
        assert.deepEqual(outputs[0], input.snapshot);
        assert.equal(host.querySelector(selectors.draft), null);
        const repair = host.querySelector(selectors.repair);
        assert.equal(repair.disabled, true);
        const picker = host.querySelector(DomTag.Select);
        picker.value = recovery.replacements[0];
        picker.dispatchEvent(new Event(DomEvent.Change));
        assert.equal(repair.disabled, false);
        repair.click();
        assert.deepEqual(outputs[1].customDecks[0].cardIds, recovery.expectedIds[0]);
        assert.deepEqual(outputs[1].customDecks[0].copies, recovery.expectedCopies[0]);
        assert.deepEqual(outputs[0], input.snapshot);
    });
});
