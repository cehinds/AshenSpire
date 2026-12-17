import assert from 'node:assert/strict';
import test from 'node:test';
import { cpSync, lstatSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import fixture from './fixtures/player-calibration-candidate-save.json' with { type: 'json' };
import section from
    '../tools/score-studio/contentEditor/sections/playerCalibrationFrames.json' with {
    type: 'json',
};
import config from
    '../tools/score-studio/contentEditor/playerCalibrationCandidateConfig.json' with {
    type: 'json',
};
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { RebuildAfterSave } from '../tools/content-editor-build.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { FakeResponse, StudioPut, StudioRead } from './helpers/content-editor-requests.mjs';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { SectionActionRows } from '../tools/score-studio/contentEditor/sectionActions.js';
import {
    PlayerCalibrationCandidateAction,
} from '../tools/score-studio/contentEditor/playerCalibrationCandidateAction.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';
import { rewardDom, installDom } from './helpers/dom.mjs';
import { FillTemplate } from '../src/model/textTemplate.js';
import { DomTag } from '../tools/score-studio/studio/kit/dom.js';
import { withNotes } from '../src/content/noteKeys.js';

const repository = fileURLToPath(new URL(fixture.repository, import.meta.url));

function hash(file)
{
    return TextHash(readFileSync(file));
}

function scratchCopy()
{
    const root = mkdtempSync(join(tmpdir(), fixture.temporaryPrefix));
    const filter = file =>
        !fixture.excludedNames.includes(basename(file)) && !lstatSync(file).isSymbolicLink();
    for (const folder of fixture.copyFolders)
    {
        cpSync(join(repository, folder), join(root, folder), {
            recursive: true,
            force: false,
            errorOnExist: true,
            filter,
        });
    }
    for (const file of fixture.copyFiles)
    {
        cpSync(join(repository, file), join(root, file), { force: false, errorOnExist: true });
    }
    return root;
}

async function request(root, value)
{
    const response = FakeResponse();
    await HandleContentRequest(value, response, { root, editorWrite: true });
    assert.equal(response.status, CONTENT_STATUS.ok, response.body?.error);
    return response.body;
}

function contentApi(root, receipts)
{
    return {
        ReadFile: async path => (await request(root, StudioRead(path))).text,
        async SaveFile(path, text, baseText, create)
        {
            const result = await request(
                root,
                StudioPut({
                    path,
                    text,
                    baseHash: TextHash(baseText),
                    create,
                }),
            );
            receipts.push(result);
            return result;
        },
    };
}

async function compiled(root, revision)
{
    const url = pathToFileURL(join(root, fixture.generated));
    url.searchParams.set(fixture.cacheKey, revision);
    return (await import(url.href))[fixture.exportName];
}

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
    dom.document.getElementById = id =>
        dom.document.querySelector(FillTemplate(fixture.idSelector, { id }));
    return dom;
}

function invoke(element, eventName)
{
    const event = new Event(eventName, { cancelable: true });
    event.target = element;
    return Promise.all((element.listeners.get(eventName) || []).map(listener => listener(event)));
}

function imports(record)
{
    return {
        annotation: {
            schemaVersion: fixture.version,
            candidatePath: fixture.candidate,
            reviewEvidence: record.evidence,
            calibration: record,
        },
        fullManifest: fixture.fullManifest,
        liteManifest: fixture.liteManifest,
    };
}

async function inspect(record)
{
    for (const [role, value] of Object.entries(imports(record)))
    {
        const text = JSON.stringify(value);
        const input = document.querySelector(FillTemplate(fixture.roleSelector, { role }));
        input.files = [{
            name: fixture.fileName,
            size: new TextEncoder().encode(text).byteLength,
            text: async () => text,
        }];
        await invoke(input, fixture.changeEvent);
    }
}

function hostRegistration()
{
    const file = fileURLToPath(new URL(fixture.hostPath, import.meta.url));
    const source = readFileSync(file, fixture.encoding);
    assert.ok(source.includes(fixture.hostImport));
    const start = source.indexOf(fixture.hostStart);
    const end = source.indexOf(fixture.hostEnd, start);
    assert.ok(start >= fixture.zero && end > start);
    const body = source.slice(start, end).replace(fixture.exportToken, fixture.empty);
    const order = [];
    runInNewContext(body + fixture.hostInvoke, {
        wireCustomTagsRefresh: () => order.push(fixture.wireStep),
        RegisterStudioRecordSources: () => order.push(fixture.sourcesStep),
        RegisterFightSetupActions: () => order.push(fixture.fightStep),
        RegisterHitReactionActions: () => order.push(fixture.hitReactionStep),
        PlayerCalibrationCandidateAction,
        KeepsEditsInProject: () => false,
        GameWriters: {},
        document,
        CONTENT_PANEL_ID: fixture.panelId,
        workspaceFiles: {},
        layout: {},
        OpenContentEditor: () => order.push(fixture.openStep),
    });
    assert.deepEqual(order, fixture.existingHostOrder);
}

function dialogContext(store, signal)
{
    return {
        section,
        store,
        signal,
        ui: UI_CONFIG,
        renderers: CreateFieldRenderers(UI_CONFIG),
        setStatus()
        {},
        showCreated()
        {},
    };
}

async function stage(store, record)
{
    const owner = new AbortController();
    const context = dialogContext(store, owner.signal);
    const rows = SectionActionRows(section.actions, context);
    assert.equal(rows.length, fixture.one);
    rows[fixture.zero].run();
    assert.ok(document.querySelector(DomTag.Dialog));
    await inspect(record);
    const button = document.querySelector(FillTemplate(fixture.buttonSelector, {
        command: config.ui.commands.add,
    }));
    assert.equal(button.disabled, false);
    await invoke(button, fixture.clickEvent);
    assert.equal(document.querySelector(DomTag.Dialog), null);
    owner.abort();
}

function assertOtherFrames(current, originals, values)
{
    for (const [key, value] of Object.entries(originals))
    {
        assert.equal(current[key], value);
        assert.deepEqual(current[key], values[key]);
    }
}

async function exerciseSave(root, original)
{
    const receipts = [];
    const store = new ContentStore(contentApi(root, receipts), fixture.indent, () =>
    {});
    await store.Load(fixture.source);
    await store.Load(fixture.otherFile);
    const other = store.Root(fixture.otherFile);
    other[fixture.unsavedKey] = fixture.unsavedValue;
    store.MarkChanged(fixture.otherFile);
    const frames = store.Root(fixture.source).frames;
    const objects = { ...frames };
    const values = structuredClone(frames);
    await stage(store, original.frames[fixture.candidate]);
    assertOtherFrames(frames, objects, values);
    assert.deepEqual(store.Root(fixture.source), original);
    assert.notEqual(frames[fixture.candidate], original.frames[fixture.candidate]);
    assert.equal(receipts.length, fixture.zero);
    const saved = await store.File(fixture.source).Save();
    assert.equal(saved.saved, true);
    assert.equal(saved.rebuildError, null);
    assert.equal(receipts.length, fixture.one);
    assert.deepEqual(receipts[fixture.zero].rebuilt, [fixture.generated]);
    assert.deepEqual(store.DirtyPaths(), [fixture.otherFile]);
    assert.equal(store.Root(fixture.otherFile), other);
    assert.equal(other[fixture.unsavedKey], fixture.unsavedValue);
    assertOtherFrames(frames, objects, values);
    assert.deepEqual(JSON.parse(readFileSync(join(root, fixture.source))), original);
    assert.deepEqual(await compiled(root, fixture.cacheValue), withNotes(original));
    const reloaded = new ContentStore(contentApi(root, []), fixture.indent, () =>
    {});
    await reloaded.Load(fixture.source);
    assert.deepEqual(reloaded.Root(fixture.source), original);
    return receipts;
}

test(fixture.wiringTitle, () =>
{
    const restore = installDom(nativeDom());
    try
    {
        assert.equal(section.actions[fixture.zero].handler, config.ui.handler);
        assert.equal(section.fixedEntries, true);
        hostRegistration();
    }
    finally
    {
        restore();
    }
});

test(fixture.title, async context =>
{
    const originals = Object.fromEntries([fixture.source, fixture.generated, fixture.compiler]
        .map(file => [file, hash(join(repository, file))]));
    const root = scratchCopy();
    context.diagnostic(JSON.stringify({ preservedScratchRoot: root, originals }));
    const original = JSON.parse(readFileSync(join(root, fixture.source)));
    const reduced = structuredClone(original);
    delete reduced.frames[fixture.candidate];
    assert.equal(
        Object.keys(reduced.frames).length,
        Object.keys(original.frames).length - fixture.one,
    );
    writeFileSync(join(root, fixture.source), JSON.stringify(reduced, null, fixture.indent));
    const initial = RebuildAfterSave(root, fixture.source);
    assert.equal(initial.error, null);
    assert.deepEqual(await compiled(root, fixture.reducedCacheValue), withNotes(reduced));
    const restore = installDom(nativeDom());
    try
    {
        hostRegistration();
        const receipts = await exerciseSave(root, original);
        context.diagnostic(JSON.stringify({ receipts }));
    }
    finally
    {
        restore();
        for (const [file, expected] of Object.entries(originals))
        {
            assert.equal(hash(join(repository, file)), expected);
        }
    }
});
