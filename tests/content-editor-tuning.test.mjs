// Run real Studio store, codec and save checks on temporary copies of game files.
import assert from 'node:assert/strict';
import {
    copyFileSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { EffectiveGame } from '../engine/core/features/featureGraph.js';
import { NormalizeRegistry } from '../engine/core/features/featureState.js';
import { resolveGameAuthor } from '../engine/kernel/gameConfig.js';
import { gameFeatures } from '../src/content/generated/gameFeatures.js';
import { ProjectFeatureParts } from '../src/model/features/featureCatalog.js';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';
import { loadGameProfileCatalog } from '../tools/game-config.mjs';
import coverage from '../docs/score-studio/coverage.json' with { type: 'json' };
import { ReadContentFile, SaveContentFile } from '../tools/content-editor-files.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import {
    ParseKeyedPath,
    SchemaFileFor,
    SETTINGS_MAP_PATH,
} from '../tools/lib/gameSettings.mjs';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { GetFieldValue, SetFieldValue } from '../tools/score-studio/contentEditor/fieldPaths.js';
import cases from './fixtures/content-editor-tuning.json' with { type: 'json' };
import {
    EDITOR_CONFIG,
    ExpandedSections,
    UI_CONFIG,
} from './helpers/content-editor-config.mjs';

const sections = (await ExpandedSections()).filter((row) => row.id.startsWith(cases.prefix));

function openStore(root, writes)
{
    const api = {
        ReadFile: (file) => ReadContentFile(root, file),
        SaveFile: (file, text, base) =>
        {
            writes.push(file);
            return SaveContentFile(
                root,
                file,
                text,
                TextHash(base),
            );
        },
    };
    return new ContentStore(api, UI_CONFIG.sizes.jsonIndent, () =>
    {});
}

test(cases.load, async () =>
{
    const store = openStore(REPO_ROOT, []);
    assert.ok(sections.length);
    for (const section of sections)
    {
        const entries = await LoadEntries(section, EDITOR_CONFIG.fieldSets, store);
        assert.ok(entries.length, section.id);
        assert.equal(new Set(entries.map((row) => row.key)).size, entries.length, section.id);
        assert.ok(section.fixedEntries, section.id);
        for (const field of section.fields)
        {
            const present = entries.some((row) => GetFieldValue(row.Read(), field.path) !== undefined);
            assert.ok(present, [section.id, field.path].join(cases.separator));
        }
    }
    assert.deepEqual(store.LoadedFiles().filter((file) => file.dirty), []);
});

test(cases.coverage, () =>
{
    const sources = new Map(coverage.rows.map((row) => [row.source, row]));
    assert.equal(sources.size, coverage.rows.length);
    for (const section of sections)
    {
        const source = sources.get(ParseKeyedPath(section.file).file);
        assert.ok(source?.sections?.includes(section.label), section.id);
    }
});

function copy(root, path)
{
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(REPO_ROOT, path), target);
}

// Resolve the temporary bundle through the same feature graph and profile as a new run.
function checkBundle(saved, sample, file)
{
    const catalog = loadGameProfileCatalog();
    const game = JSON.parse(readFileSync(join(REPO_ROOT, cases.gameFile), cases.encoding));
    const author = EffectiveGame(NormalizeRegistry(gameFeatures), game);
    const shared = catalog.modules[sample.module].defaults;
    const baseline = structuredClone(shared);
    const features = LoadFeatureCatalog(join(REPO_ROOT, cases.content));
    catalog.bundles[author.core].manifest = ProjectFeatureParts(
        saved,
        features.catalog,
        file,
    );
    const result = resolveGameAuthor(author, catalog);
    assert.equal(result.modules[sample.module][sample.path], sample.value);
    author.modules[sample.module] = { [sample.path]: sample.override };
    const overridden = resolveGameAuthor(author, catalog);
    assert.equal(overridden.modules[sample.module][sample.path], sample.override);
    assert.deepEqual(shared, baseline);
}

async function checkEdit(root, sample)
{
    const section = sections.find((row) => row.id === sample.section);
    const field = section.fields.find((row) => row.path === sample.path);
    const { file, key } = ParseKeyedPath(section.file);
    copy(root, file);
    copy(root, SETTINGS_MAP_PATH);
    if (key)
    {
        copy(root, SchemaFileFor(file));
    }
    const writes = [];
    const store = openStore(root, writes);
    const entries = await LoadEntries(section, EDITOR_CONFIG.fieldSets, store);
    const entry = entries[0];
    const expected = JSON.parse(readFileSync(join(root, file), cases.encoding));
    const original = GetFieldValue(expected, sample.target);
    const next = sample.value ?? original + 1;
    const edited = structuredClone(entry.Read());
    const path = field.path || sample.target;
    assert.equal(GetFieldValue(edited, path), original);
    SetFieldValue(edited, path, next);
    entry.Write(edited);
    const result = await store.SaveAll();
    assert.deepEqual(writes, [section.file]);
    assert.deepEqual(result.saved, writes);
    SetFieldValue(expected, sample.target, next);
    const saved = JSON.parse(readFileSync(join(root, file), cases.encoding));
    assert.deepEqual(saved, expected);
    if (sample.module)
    {
        checkBundle(saved, sample, file);
    }
}

for (const sample of cases.edits)
{
    test(sample.title, async (context) =>
    {
        const root = mkdtempSync(join(tmpdir(), cases.tempPrefix));
        context.after(() => rmSync(root, { recursive: true, force: true }));
        await checkEdit(root, sample);
    });
}
