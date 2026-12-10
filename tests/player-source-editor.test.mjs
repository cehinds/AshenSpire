import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/player-source-selection.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { FakeResponse, StudioPut } from './helpers/content-editor-requests.mjs';
import {
    PlayerCalibrationProblems,
    CheckPlayerCalibrationTable,
} from '../tools/lib/player-calibration-validation.mjs';
import validation from '../tools/lib/player-calibration-validation.json' with { type: 'json' };
import {
    WithPlayerSourceAvailability,
} from '../tools/lib/player-source-availability.mjs';
import availabilityConfig from '../tools/lib/player-source-availability.json' with { type: 'json' };
import { PlayerSourceRulesProblems } from '../src/model/PlayerSourceSelection.js';
import { NeedsRebuild, RebuildAfterSave } from '../tools/content-editor-build.mjs';
import { FieldShown } from '../tools/score-studio/contentEditor/fieldPaths.js';

function tempCopy(file)
{
    const root = mkdtempSync(join(tmpdir(), fixture.editor.tempPrefix));
    const target = join(root, file);
    mkdirSync(dirname(target), { recursive: true });
    const repository = fileURLToPath(new URL(fixture.editor.rootRelative, import.meta.url));
    copyFileSync(join(repository, file), target);
    return { root, target };
}

async function saveResponse(root, path, text, baseText)
{
    const response = FakeResponse();
    await HandleContentRequest(
        StudioPut({ path, text, baseHash: TextHash(baseText) }),
        response,
        { root, editorWrite: true },
    );
    return response;
}

function tempApi(root, target)
{
    return {
        ReadFile: async () => readFileSync(target, fixture.editor.encoding),
        SaveFile: async (path, text, baseText) =>
        {
            const response = await saveResponse(root, path, text, baseText);
            assert.equal(response.status, CONTENT_STATUS.ok, response.body?.error);
            return response.body;
        },
    };
}

async function openSection(file, sectionId)
{
    const { root, target } = tempCopy(file);
    const original = readFileSync(target, fixture.editor.encoding);
    const store = new ContentStore(tempApi(root, target), UI_CONFIG.sizes.jsonIndent, () => {});
    const section = ResolveSections(EDITOR_CONFIG).find(entry =>
        entry.id === sectionId);
    const entries = await LoadEntries(section, EDITOR_CONFIG.fieldSets, store);
    return { store, section, entries, original, target };
}

function applyField(editor, selected, path, value)
{
    const field = editor.section.fields.find(entry => entry.path === path);
    ContentSection.prototype.ApplyField.call({
        selected,
        store: editor.store,
        AfterChange: () => {},
    }, field, value);
}

test(fixture.titles.editor, async () =>
{
    const editor = await openSection(fixture.editor.file, fixture.editor.sectionId);
    const { store, entries, original, target } = editor;
    const field = editor.section.fields.find(entry => entry.path === fixture.editor.field);
    const sourceList = editor.section.fields.find(entry =>
        entry.path === fixture.editor.sourceListField);
    const heldMap = editor.section.fields.find(entry => entry.path === fixture.editor.heldMapField);
    assert.equal(sourceList.type, fixture.editor.sourceListType);
    assert.equal(heldMap.type, fixture.editor.heldMapType);
    assert.equal(field.default, fixture.editor.value);
    const [selected] = entries;
    applyField(editor, selected, fixture.editor.field, fixture.editor.value);
    await store.SaveAll();
    const expected = JSON.parse(original);
    expected.sourceSelections = { ...expected.sourceSelections, enabled: fixture.editor.value };
    assert.deepEqual(JSON.parse(readFileSync(target, fixture.editor.encoding)), expected);
});

test(fixture.titles.invalidCalibration, async () =>
{
    const spec = fixture.calibrationEditor;
    const { root, target } = tempCopy(spec.file);
    const original = readFileSync(target, fixture.editor.encoding);
    const trials = [
        ...spec.invalidScales.map(scale => ({ scale })),
        { scale: Number.POSITIVE_INFINITY },
        ...spec.invalidRoots.map(root => ({ root })),
        { root: [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] },
    ];
    for (const trial of trials)
    {
        const value = JSON.parse(original);
        Object.assign(value.frames[spec.framePath], trial);
        assert.ok(PlayerCalibrationProblems(value).length);
        assert.throws(() => CheckPlayerCalibrationTable(validation.tableName, value));
        const response = await saveResponse(root, spec.file, JSON.stringify(value), original);
        assert.equal(response.status, CONTENT_STATUS.badRequest);
        assert.equal(readFileSync(target, fixture.editor.encoding), original);
    }
    const allowed = JSON.parse(original);
    allowed.frames[spec.framePath].root = spec.outsideRoot;
    assert.deepEqual(PlayerCalibrationProblems(allowed), []);
    assert.doesNotThrow(() => CheckPlayerCalibrationTable(validation.tableName, allowed));
});

test(fixture.titles.inheritance, async () =>
{
    const spec = fixture.calibrationEditor;
    const editor = await openSection(spec.file, spec.frameSection);
    const entry = editor.entries.find(candidate => candidate.key === spec.framePath);
    const field = editor.section.fields.find(candidate => candidate.path === spec.scaleField);
    const rootField = editor.section.fields.find(candidate => candidate.path === spec.rootField);
    assert.ok(field.omitEmpty);
    assert.ok(rootField.readOnly);
    applyField(editor, entry, spec.scaleField, spec.frameTrial);
    await editor.store.SaveAll();
    const saved = JSON.parse(readFileSync(editor.target));
    assert.equal(saved.frames[spec.framePath].scale, spec.frameTrial);
    applyField(editor, entry, spec.scaleField, undefined);
    await editor.store.SaveAll();
    const restored = JSON.parse(readFileSync(editor.target));
    assert.deepEqual(restored, JSON.parse(editor.original));
    assert.equal(restored.frames[spec.framePath].scale, undefined);
    assert.equal(
        restored.frames[spec.framePath].scale ?? restored.families[spec.familyId].scale,
        JSON.parse(editor.original).families[spec.familyId].scale,
    );
});

test(fixture.titles.family, async () =>
{
    const spec = fixture.calibrationEditor;
    const editor = await openSection(spec.file, spec.familySection);
    const entry = editor.entries.find(candidate => candidate.key === spec.familyId);
    applyField(editor, entry, spec.scaleField, spec.familyTrial);
    await editor.store.SaveAll();
    const expected = JSON.parse(editor.original);
    expected.families[spec.familyId].scale = spec.familyTrial;
    assert.deepEqual(JSON.parse(readFileSync(editor.target)), expected);
});

test(fixture.titles.pathAliases, async () =>
{
    const spec = fixture.calibrationEditor;
    const { root, target } = tempCopy(spec.file);
    const original = readFileSync(target, fixture.editor.encoding);
    const value = JSON.parse(original);
    const [invalidScale] = spec.invalidScales.filter(Number.isFinite);
    value.frames[spec.framePath].scale = invalidScale;
    const aliases = [...fixture.editor.calibrationAliases];
    if (process.platform === fixture.editor.caseInsensitivePlatform)
    {
        aliases.push(fixture.editor.caseAlias);
    }
    for (const path of aliases)
    {
        const response = await saveResponse(root, path, JSON.stringify(value), original);
        assert.equal(response.status, CONTENT_STATUS.badRequest, path);
        assert.equal(readFileSync(target, fixture.editor.encoding), original);
    }
    const allowed = JSON.parse(original);
    allowed.frames[spec.framePath].scale = spec.frameTrial;
    const response = await saveResponse(root, aliases.at(-1), JSON.stringify(allowed), original);
    assert.equal(response.status, CONTENT_STATUS.ok);
    assert.equal(response.body.path, spec.file);
    assert.deepEqual(JSON.parse(readFileSync(target)), allowed);
});

test(fixture.titles.invalidRules, async () =>
{
    const { root, target } = tempCopy(fixture.editor.file);
    const original = readFileSync(target, fixture.editor.encoding);
    for (const sourceSets of fixture.invalidSourceSets)
    {
        const value = { ...JSON.parse(original), sourceSets };
        const [problem] = PlayerSourceRulesProblems(value);
        assert.ok(problem);
        assert.throws(() => WithPlayerSourceAvailability(
            root,
            availabilityConfig.rulesTable,
            value,
            new Map(),
        ), error => error.message === problem);
        const response = await saveResponse(
            root,
            fixture.editor.file,
            JSON.stringify(value),
            original,
        );
        assert.equal(response.status, CONTENT_STATUS.badRequest);
        assert.equal(readFileSync(target, fixture.editor.encoding), original);
    }
});

test(fixture.titles.rebuild, () =>
{
    const { root } = tempCopy(fixture.editor.file);
    for (const path of [fixture.editor.file, fixture.calibrationEditor.file])
    {
        assert.ok(NeedsRebuild(path));
        const called = [];
        const result = RebuildAfterSave(root, path, steps =>
        {
            called.push(steps.map(step => step.label));
            return { ok: true };
        });
        assert.equal(result.error, null);
        assert.deepEqual(called, [[fixture.editor.rebuildLabel]]);
    }
    assert.equal(NeedsRebuild(fixture.editor.unrelatedFile), false);
});

test(fixture.titles.headControl, async () =>
{
    const spec = fixture.calibrationEditor;
    const head = fixture.headEditor;
    const editor = await openSection(spec.file, spec.frameSection);
    const entry = editor.entries.find(candidate => candidate.key === head.framePath);
    for (const edit of head.edits)
    {
        const field = editor.section.fields.find(candidate => candidate.path === edit.path);
        assert.ok(FieldShown(field, entry.Read()));
        assert.equal(FieldShown(field, {}), false);
        applyField(editor, entry, edit.path, edit.value);
    }
    const reference = editor.section.fields.find(field => field.path === head.referenceField);
    assert.ok(reference.readOnly);
    assert.equal(FieldShown(reference, {}), false);
    assert.ok(Array.isArray(entry.Read().head.point));
    await editor.store.SaveAll();
    const expected = JSON.parse(editor.original);
    expected.frames[head.framePath].head.point = head.expectedPoint;
    expected.frames[head.framePath].headYLogical = head.expectedLogicalY;
    assert.deepEqual(JSON.parse(readFileSync(editor.target)), expected);
});

test(fixture.titles.invalidHead, async () =>
{
    const spec = fixture.calibrationEditor;
    const head = fixture.headEditor;
    const { root, target } = tempCopy(spec.file);
    const original = readFileSync(target, fixture.editor.encoding);
    const trials = [
        ...spec.invalidRoots.map(point => ({ head: { point } })),
        ...head.invalidNativeSizes.map(nativeSize => ({ head: { nativeSize } })),
        ...head.invalidLogicalY.map(headYLogical => ({ headYLogical })),
        { headYLogical: Number.POSITIVE_INFINITY },
        { headYLogical: Number.NaN },
    ];
    for (const trial of trials)
    {
        const value = JSON.parse(original);
        Object.assign(value.frames[head.framePath], trial);
        assert.ok(PlayerCalibrationProblems(value).length);
        assert.throws(() => CheckPlayerCalibrationTable(validation.tableName, value));
        const response = await saveResponse(root, spec.file, JSON.stringify(value), original);
        assert.equal(response.status, CONTENT_STATUS.badRequest);
        assert.equal(readFileSync(target, fixture.editor.encoding), original);
    }
    const outside = JSON.parse(original);
    outside.frames[head.framePath].head.point = spec.outsideRoot;
    outside.frames[head.framePath].headYLogical = head.outsideLogicalY;
    assert.deepEqual(PlayerCalibrationProblems(outside), []);
});
