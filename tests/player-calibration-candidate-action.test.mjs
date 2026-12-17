import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getEventListeners } from 'node:events';
import fixture from './fixtures/player-calibration-candidate-action.json' with { type: 'json' };
import table from '../games/ashenspire/content/playerFrameCalibration.json' with { type: 'json' };
import config from
    '../tools/score-studio/contentEditor/playerCalibrationCandidateConfig.json' with {
    type: 'json',
};
import {
    PlayerCalibrationCandidateAction,
} from '../tools/score-studio/contentEditor/playerCalibrationCandidateAction.js';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { El } from '../tools/score-studio/contentEditor/dom.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';
import { rewardDom, installDom } from './helpers/dom.mjs';
import { FillTemplate } from '../src/model/textTemplate.js';
import { DomTag } from '../tools/score-studio/studio/kit/dom.js';

function nativeDom()
{
    const dom = rewardDom();
    const prototype = Object.getPrototypeOf(dom.document.body);
    prototype.focus = function()
    {
        dom.document.activeElement = this;
    };
    prototype.showModal = function()
    {
        this.open = true;
        this.focus();
    };
    prototype.close = function()
    {
        this.open = false;
        this.dispatchEvent(new dom.Event(fixture.closeEvent));
    };
    dom.document.activeElement = dom.document.body;
    return dom;
}

function fullEntry(calibration)
{
    return {
        runtimeId: fixture.candidate,
        sha256: calibration.exportSha256,
        nativeSize: calibration.nativeReferenceSize,
        logicalSize: calibration.authoredFrame.size,
        source: calibration.sourcePath.split(fixture.slash).at(fixture.lastIndex),
        sourceSha256: calibration.sourceSha256,
        sourceNativeSize: calibration.sourceNativeSize,
    };
}

function liteEntry(calibration)
{
    const lite = calibration.rasterVariants.lite;
    return {
        runtimeId: fixture.candidate,
        fullSha256: calibration.exportSha256,
        liteRuntimeId: lite.path,
        liteSha256: lite.sha256,
        fullNativeSize: calibration.nativeReferenceSize,
        liteNativeSize: lite.nativeSize,
        logicalSize: lite.logicalSize,
    };
}

function documents()
{
    const calibration = structuredClone(table.frames[fixture.candidate]);
    return {
        annotation: {
            schemaVersion: fixture.version,
            candidatePath: fixture.candidate,
            reviewEvidence: fixture.reviewEvidence,
            calibration,
        },
        fullManifest: {
            entries: [fullEntry(calibration)],
        },
        liteManifest: {
            entries: [liteEntry(calibration)],
        },
    };
}

function deferred()
{
    let resolve;
    const promise = new Promise(done =>
    {
        resolve = done;
    });
    return { promise, resolve };
}

function importFile(value)
{
    const source = JSON.stringify(value);
    return {
        name: fixture.fileName,
        size: new TextEncoder().encode(source).byteLength,
        text: async () => source,
    };
}

function invoke(element, type, extra = {})
{
    const event = new Event(type, { cancelable: true, ...extra });
    event.target = element;
    return Promise.all((element.listeners.get(type) || []).map(listener => listener(event)));
}

function inputOf(role)
{
    return document.querySelector(FillTemplate(fixture.fileSelector, { role }));
}

function buttonOf(command)
{
    return document.querySelector(FillTemplate(fixture.buttonSelector, { command }));
}

function load(role, file)
{
    const element = inputOf(role);
    element.files = [file];
    return invoke(element, fixture.changeEvent);
}

async function loadAll(imports = documents())
{
    for (const role of fixture.roles)
    {
        await load(role, importFile(imports[role]));
    }
}

function sectionOf(store, onShown)
{
    const section = Object.create(ContentSection.prototype);
    Object.assign(section, {
        config: { file: config.ui.file },
        store,
        ui: UI_CONFIG,
        classes: UI_CONFIG.classes,
        renderers: CreateFieldRenderers(UI_CONFIG),
        formOwner: new AbortController(),
        formScope: {
            ResetFields()
            {},
            ResetInput()
            {},
        },
        setStatus()
        {},
        ShowCreated: onShown,
    });
    return section;
}

function createStore(sources, changes, notify)
{
    const store = new ContentStore(
        {
            ReadFile: async path => JSON.stringify(sources[path]),
            SaveFile: () => assert.fail(),
        },
        fixture.indent,
        () =>
        {
            changes.push(store.DirtyPaths());
            notify();
        },
    );
    return store;
}

async function setup(options = {})
{
    const dom = nativeDom();
    const restore = installDom(dom);
    const calibration = structuredClone(table);
    delete calibration.frames[fixture.candidate];
    const sources = {
        [config.ui.file]: calibration,
        [fixture.otherFile]: fixture.otherSaved,
    };
    const changes = [];
    const shown = [];
    let section;
    const store = createStore(sources, changes, () =>
    {
        if (section && options.leaveOnChange)
        {
            section.Leave();
        }
    });
    await store.Load(config.ui.file);
    await store.Load(fixture.otherFile);
    store.Root(fixture.otherFile).note = fixture.unsavedNote;
    store.MarkChanged(fixture.otherFile);
    changes.length = fixture.zero;
    section = sectionOf(store, key => shown.push(key));
    const context = section.ActionContext({});
    const lifetime = PlayerCalibrationCandidateAction.Open(context);
    return { dom, restore, store, section, context, lifetime, changes, shown };
}

async function withSetup(run, options)
{
    const state = await setup(options);
    try
    {
        await run(state);
    }
    finally
    {
        state.lifetime?.Close();
        state.restore();
    }
}

test(fixture.titles.stage, async () => withSetup(async state =>
{
    const frames = state.store.Root(config.ui.file).frames;
    const oldEntries = Object.entries(frames);
    const before = structuredClone(frames);
    assert.equal(buttonOf(config.ui.commands.add).disabled, true);
    await loadAll();
    assert.equal(buttonOf(config.ui.commands.add).disabled, false);
    assert.equal(state.changes.length, fixture.zero);
    assert.deepEqual(frames, before);
    const readonly = state.lifetime.inspection.querySelectorAll(fixture.allControls);
    assert.ok(readonly.length);
    assert.ok(readonly.every(control => control.disabled));
    await invoke(buttonOf(config.ui.commands.add), fixture.clickEvent);
    assert.deepEqual(frames[fixture.candidate], table.frames[fixture.candidate]);
    assert.equal(state.changes.length, fixture.unit);
    assert.deepEqual(state.shown, [fixture.candidate]);
    assert.deepEqual(state.store.DirtyPaths().sort(), [config.ui.file, fixture.otherFile].sort());
    for (const [key, value] of oldEntries)
    {
        assert.equal(frames[key], value);
    }
    assert.equal(state.store.Root(fixture.otherFile).note, fixture.unsavedNote);
}));

for (const mode of fixture.modes)
{
    test(fixture.titles.cancel + mode, async () => withSetup(async state =>
    {
        await loadAll();
        const input = inputOf(fixture.annotationRole);
        if (mode === fixture.modes[fixture.zero])
        {
            await invoke(buttonOf(config.ui.commands.cancel), fixture.clickEvent);
        }
        else
        {
            await invoke(
                state.lifetime.dialog,
                mode === fixture.modes[fixture.unit]
                    ? fixture.cancelEvent
                    : fixture.closeEvent,
            );
        }
        assert.equal(state.changes.length, fixture.zero);
        assert.equal(
            Object.hasOwn(state.store.Root(config.ui.file).frames, fixture.candidate),
            false,
        );
        assert.equal(input.listeners.get(fixture.changeEvent).length, fixture.zero);
        assert.equal(state.lifetime.dialog.isConnected, false);
        assert.equal(
            getEventListeners(state.context.signal, config.ui.abortEvent).length,
            fixture.zero,
        );
        assert.equal(state.lifetime.cleanups.length, fixture.zero);
    }));
}

test(fixture.titles.abort, async () => withSetup(async state =>
{
    const pending = deferred();
    const element = inputOf(fixture.annotationRole);
    const task = load(fixture.annotationRole, {
        name: fixture.fileName,
        size: fixture.unit,
        text: () => pending.promise,
    });
    state.section.Leave();
    pending.resolve(JSON.stringify(documents().annotation));
    await task;
    assert.equal(state.context.signal.aborted, true);
    assert.equal(state.changes.length, fixture.zero);
    assert.equal(element.listeners.get(fixture.changeEvent).length, fixture.zero);
    assert.equal(state.lifetime.dialog.isConnected, false);
}));

test(fixture.titles.versions, async () => withSetup(async state =>
{
    const pending = deferred();
    const older = load(fixture.annotationRole, {
        name: fixture.fileName,
        size: fixture.unit,
        text: () => pending.promise,
    });
    await loadAll();
    const hash = state.lifetime.documentHashes.annotation;
    pending.resolve(fixture.malformed);
    await older;
    assert.equal(state.lifetime.documentHashes.annotation, hash);
    assert.equal(buttonOf(config.ui.commands.add).disabled, false);
    assert.equal(state.changes.length, fixture.zero);
}));

test(fixture.titles.pendingCancel, async () => withSetup(async state =>
{
    const pending = deferred();
    const task = load(fixture.annotationRole, {
        name: fixture.fileName,
        size: fixture.unit,
        text: () => pending.promise,
    });
    await invoke(buttonOf(config.ui.commands.cancel), fixture.clickEvent);
    pending.resolve(JSON.stringify(documents().annotation));
    await task;
    assert.equal(state.context.signal.aborted, false);
    assert.deepEqual(state.lifetime.documentHashes, {});
    assert.equal(state.changes.length, fixture.zero);
    assert.equal(state.lifetime.dialog.isConnected, false);
}));

test(fixture.titles.hashClose, async () => withSetup(async state =>
{
    const task = load(fixture.annotationRole, importFile(documents().annotation));
    await Promise.resolve();
    state.lifetime.Close();
    await task;
    assert.deepEqual(state.lifetime.documentHashes, {});
    assert.equal(state.changes.length, fixture.zero);
    assert.equal(state.lifetime.dialog.isConnected, false);
}));

test(fixture.titles.bounds, async () => withSetup(async state =>
{
    let reads = fixture.zero;
    await load(fixture.annotationRole, {
        name: fixture.fileName,
        size: config.ui.maxInputBytes + fixture.unit,
        text: async () =>
        {
            reads += fixture.unit;
            return fixture.malformed;
        },
    });
    assert.equal(reads, fixture.zero);
    await load(fixture.annotationRole, {
        name: fixture.fileName,
        size: fixture.unit,
        text: async () => fixture.malformed,
    });
    assert.equal(buttonOf(config.ui.commands.add).disabled, true);
    assert.equal(state.changes.length, fixture.zero);
}));

test(fixture.titles.race, async () => withSetup(async state =>
{
    await loadAll();
    const frames = state.store.Root(config.ui.file).frames;
    const concurrent = structuredClone(table.frames[fixture.candidate]);
    frames[fixture.candidate] = concurrent;
    state.store.MarkChanged(config.ui.file);
    const count = state.changes.length;
    await invoke(buttonOf(config.ui.commands.add), fixture.clickEvent);
    assert.equal(frames[fixture.candidate], concurrent);
    assert.equal(state.changes.length, count);
    assert.equal(state.shown.length, fixture.zero);
    assert.equal(buttonOf(config.ui.commands.add).disabled, true);
}));

test(fixture.titles.latest, async () => withSetup(async state =>
{
    await loadAll();
    const oldRoot = state.store.Root(config.ui.file);
    const replacement = structuredClone(oldRoot);
    state.store.SetRoot(config.ui.file, replacement);
    const count = state.changes.length;
    await invoke(buttonOf(config.ui.commands.add), fixture.clickEvent);
    assert.equal(Object.hasOwn(oldRoot.frames, fixture.candidate), false);
    assert.deepEqual(replacement.frames[fixture.candidate], table.frames[fixture.candidate]);
    assert.equal(state.changes.length, count + fixture.unit);
}));

test(fixture.titles.rootAbort, async () => withSetup(async state =>
{
    await loadAll();
    const actualRoot = state.store.Root.bind(state.store);
    state.store.Root = file =>
    {
        const value = actualRoot(file);
        state.section.Leave();
        return value;
    };
    const button = buttonOf(config.ui.commands.add);
    await invoke(button, fixture.clickEvent);
    assert.equal(state.changes.length, fixture.zero);
    assert.equal(Object.hasOwn(actualRoot(config.ui.file).frames, fixture.candidate), false);
    assert.equal(state.shown.length, fixture.zero);
    assert.equal(state.lifetime.dialog.isConnected, false);
}));

test(fixture.titles.reentry, async () =>
    withSetup(async state =>
    {
        await loadAll();
        const button = buttonOf(config.ui.commands.add);
        const listener = button.listeners.get(fixture.clickEvent)[fixture.zero];
        await invoke(button, fixture.clickEvent);
        await listener();
        assert.equal(state.changes.length, fixture.unit);
        assert.equal(state.shown.length, fixture.zero);
        assert.equal(state.context.signal.aborted, true);
        assert.equal(button.listeners.get(fixture.clickEvent).length, fixture.zero);
        assert.deepEqual(
            state.store.Root(config.ui.file).frames[fixture.candidate],
            table.frames[fixture.candidate],
        );
    }, { leaveOnChange: true }));

test(fixture.titles.statusLeave, async () => withSetup(async state =>
{
    await loadAll();
    state.section.setStatus = () => state.section.Leave();
    await invoke(buttonOf(config.ui.commands.add), fixture.clickEvent);
    assert.equal(state.changes.length, fixture.unit);
    assert.equal(state.shown.length, fixture.zero);
    assert.equal(state.lifetime.dialog.isConnected, false);
}));

test(fixture.titles.stale, async () => withSetup(async state =>
{
    state.section.Leave();
    assert.equal(PlayerCalibrationCandidateAction.Open(state.context), null);
    assert.equal(state.changes.length, fixture.zero);
}));

function renderSection(state, formHead)
{
    const section = state.section;
    Object.assign(section, {
        selected: {},
        panes: {
            whereUsed: {
                Show()
                {},
            },
            scroller: { scrollTop: fixture.zero },
            form: El(DomTag.Div),
            formRow: El(DomTag.Div),
        },
        list: {
            AttachForm()
            {},
        },
        kit: UI_CONFIG.formKit,
        ScopeOf: () => ({
            ResetFields()
            {},
            ResetInput()
            {},
        }),
        FormFields: () => [],
        FormHead: formHead,
        AfterChange()
        {},
    });
    return section;
}

test(fixture.titles.seam, async () => withSetup(async state =>
{
    const old = state.context.signal;
    let fresh;
    const section = renderSection(state, () =>
    {
        fresh = section.ActionContext({});
        assert.equal(fresh.signal.aborted, false);
        return El(DomTag.Div);
    });
    section.RenderForm();
    assert.equal(old.aborted, true);
    assert.equal(fresh.ui, section.ui);
    assert.equal(fresh.renderers, section.renderers);
    await state.context.showCreated(fixture.candidate);
    assert.equal(state.shown.length, fixture.zero);
    await fresh.showCreated(fixture.candidate);
    assert.deepEqual(state.shown, [fixture.candidate]);
    section.Leave();
    assert.equal(fresh.signal.aborted, true);
}));

test(fixture.titles.failedSeam, async () => withSetup(async state =>
{
    const section = renderSection(state, () => El(DomTag.Div));
    section.panes.whereUsed.Show = () =>
    {
        throw new Error(fixture.scope);
    };
    assert.throws(() => section.RenderForm());
    assert.equal(state.context.signal.aborted, true);
    assert.equal(state.lifetime.dialog.isConnected, false);
}));
