import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/studioLocationGlobal.mjs';
import './helpers/studioStorageGlobal.mjs';
import '../tools/score-studio/studio/cardEdit.js';
import dialogConfig from '../tools/score-studio/studio/cardJsonDialog.json' with { type: 'json' };
import { scoring } from '../src/content/generated/scoring.js';
import { withKitDom } from './helpers/dom.mjs';
import { DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';
import { CommitDecks } from '../tools/score-studio/studio/workspace/health/healthChanges.js';
import { SnapshotState } from '../tools/score-studio/studio/history.js';
import { JumpStacks } from '../tools/score-studio/studio/history/historyStacks.js';
import { state, StudioUi } from '../tools/score-studio/studio/studioState.js';
import { CheckProject } from '../tools/score-studio/studio/workspace/health/healthReport.js';
import { ShowHealth } from '../tools/score-studio/studio/workspace/health/healthView.js';
import { Findings } from '../tools/score-studio/studio/workspace/health/findings.js';
import {
    GuardedChange,
    RepairPlan,
} from '../tools/score-studio/studio/workspace/health/repairPlan.js';
import { ProblemItems } from '../tools/score-studio/studio/workspace/hosted/problemItems.js';
import { OpenProblem } from '../tools/score-studio/studio/workspace/hosted/problemOpen.js';
import { ProjectBackendKind } from '../tools/score-studio/projects/projectBackends.js';
import profile from '../tools/score-studio/studio/config/studioSettings.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/health/diagnostics.json' with {
    type: 'json',
};
import baseline from './fixtures/score-studio-project-health.json' with { type: 'json' };
import fixture from './fixtures/score-studio-health-diagnostics.json' with { type: 'json' };

function context()
{
    const {
        snapshot,
        project,
        cards,
        broken,
    } = structuredClone(baseline);
    snapshot.scoring = structuredClone(scoring);
    snapshot.customDecks = broken;
    const saved = { ...project, snapshot: structuredClone(snapshot) };
    const version = {
        session: {},
        revision: 0,
        content: JSON.stringify(snapshot),
        ...project,
    };
    const source = {
        ...project,
        cards,
        snapshot,
        dirty: true,
        autosave: false,
        version,
        store: {
            kind: ProjectBackendKind.Files,
            Read: async () => saved,
        },
        readDraft: () => null,
        readSystems: () => JSON.stringify(profile),
    };
    return { source, version: () => ({ ...version }) };
}

function checkSource(dom)
{
    const { document } = dom;
    const input = document.createElement(DomTag.TextArea);
    const dialog = document.createElement(DomTag.Dialog);
    const field = document.createElement(DomTag.Div);
    const selectors = config.cardFields;
    let selected;
    input.setSelectionRange = (start, end) =>
    {
        selected = input.value.slice(start, end);
    };
    dialog.querySelector = selector =>
        selector === dialogConfig.dialog.selectors.text
            ? input
            : field;
    dialog.showModal = () =>
    {};
    StudioUi.cardJsonDialog = dialog;
    state.cards = [fixture.card];
    state.customDecks = [];
    const [problem] = ProblemItems();
    assert.ok(selectors.includes(problem.target.fieldId));
    assert.equal(OpenProblem(problem.target), true);
    assert.equal(selected, fixture.selected);
    assert.equal(document.activeElement, input);
    state.cards = [];
    assert.equal(OpenProblem(problem.target), false);
}

function controls({ document, Event }, { view, source })
{
    const host = document.body;
    let reviewed;
    ShowHealth(
        host,
        view,
        source,
        {
            settings()
            {},
            apply(plan)
            {
                reviewed = plan;
            },
        },
    );
    const apply = host.querySelector(fixture.selector.apply);
    const preview = host.querySelector(fixture.selector.preview);
    const select = host.querySelectorAll(DomTag.Select);
    assert.ok(preview.disabled && apply.disabled);
    fixture.replacements.forEach((value, index) =>
    {
        select[index].value = value;
        select[index].dispatchEvent(new Event(DomEvent.Change));
    });
    assert.ok(!preview.disabled && apply.disabled);
    preview.click();
    assert.ok(!apply.disabled);
    apply.click();
    assert.deepEqual(reviewed.choices, fixture.replacements);
    select[0].dispatchEvent(new Event(DomEvent.Change));
    assert.ok(apply.disabled);
    const warnings = host.querySelectorAll(DomTag.Button)
        .find(button => button.textContent === fixture.selector.firstWarning);
    warnings.click();
    assert.equal(host.querySelector(fixture.selector.list).children.length, 1);
}

function undoable(
    dom,
    view,
    plan,
)
{
    dom.document.getElementById = () => dom.document.createElement(DomTag.Button);
    state.undoStack = [];
    state.redoStack = [];
    state.customDecks = structuredClone(view.snapshot.customDecks);
    CommitDecks(view, plan);
    assert.equal(state.undoStack.length, 1);
    assert.deepEqual(state.customDecks.map(deck => deck.copies), baseline.recovery.expectedCopies);
    const previous = JumpStacks({
        source: state.undoStack,
        destination: state.redoStack,
        count: 1,
        current: SnapshotState(),
    });
    assert.deepEqual(JSON.parse(previous).customDecks, baseline.broken);
    assert.equal(state.redoStack.length, 1);
}

async function refusals(bound)
{
    const { source, version } = bound;
    const altered = [
        {
            revision: fixture.otherRevision,
        },
        {
            session: {},
        },
        {
            content: fixture.changed,
        },
        {
            savedAt: fixture.changed,
        },
    ];
    const expected = { message: config.words.stale };
    for (const change of altered)
    {
        const current = () => ({ ...version(), ...change });
        await assert.rejects(GuardedChange({ ...bound, version: current }, assert.fail), expected);
    }
    source.readDraft = () => fixture.wrongDraft;
    await assert.rejects(GuardedChange(bound, assert.fail), expected);
    source.readDraft = () => null;
    const saved = await source.store.Read();
    saved.snapshot.customDecks[0].cardIds.push(fixture.wrongLink);
    await assert.rejects(GuardedChange(bound, assert.fail), expected);
}

test(fixture.name, async () =>
{
    const bound = context();
    const { source } = bound;
    const view = await CheckProject(source);
    bound.view = view;
    const rows = Findings(view, source);
    assert.deepEqual(new Set(rows.map(row => row.level)), new Set(Object.keys(config.levels)));
    assert.ok(rows.every(row => row.cause && row.remedy && row.affected));
    assert.equal(rows.filter(row => row.automatic).length, view.broken.length);
    const plan = RepairPlan(view, fixture.replacements);
    assert.equal(plan.changes.at(-1).count, fixture.copyCount);
    await GuardedChange(bound, () => withKitDom(dom =>
    {
        checkSource(dom);
        controls(dom, bound);
        undoable(
            dom,
            view,
            plan,
        );
    }));
    assert.deepEqual(source.snapshot.customDecks, baseline.broken);
    await refusals(bound);
});
