import assert from 'node:assert/strict';
import test from 'node:test';
import fixture from './fixtures/studio-card-art-library.json' with { type: 'json' };
import { balance } from '../src/content/balance.js';
import { layeredCardArtCatalog } from '../src/content/layeredCardArt.generated.js';
import { ApplyCardArtOverrides } from '../src/ui/cardArtOverrides.js';
import { CardArtComponentHtml } from '../src/ui/cardArtLayers.js';
import { ConfiguredStatusSymbol, CardArtPresetParts } from '../src/ui/cardStatusSymbols.js';
import { CardArtOptionGroups } from '../tools/score-studio/studio/cardArtLibraryOptions.js';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';

import {
    copyFile,
    mkdir,
    mkdtemp,
    readFile,
    rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ReadContentFile, SaveContentFile } from '../tools/content-editor-files.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';

const config = {
    ...balance.cardArt,
    artLibrary: { [fixture.preset]: fixture.recipe },
};
const registries = { balance: { cardArt: config } };
const source = Object.values(layeredCardArtCatalog.compositions)
    .find((art) => art.layers.some((sprite) => sprite.id === fixture.layer));
const art = { sprites: source.layers };

function apply(layers, base = art)
{
    return ApplyCardArtOverrides(base, { art: { layers } }, [], registries);
}

test('a library choice keeps the parent geometry and all cutouts share its visibility', () =>
{
    const assets = { [fixture.layer]: fixture.preset };
    const applied = apply({ assets });
    const selected = applied.sprites.find((layer) => layer.id === fixture.layer);
    const original = art.sprites.find((layer) => layer.id === fixture.layer);
    assert.deepEqual(selected.css, original.css);
    assert.deepEqual(selected.parts.map((layer) => layer.assetId), fixture.cutouts);
    const html = CardArtComponentHtml(selected);
    assert.ok(html.includes(`data-card-art-preset="${fixture.preset}"`));
    assert.equal((html.match(/data-card-art-component=/g) || []).length, fixture.cutouts.length);
    const hidden = apply({ assets, hidden: [fixture.layer] });
    assert.ok(hidden.sprites.every((layer) => layer.id !== fixture.layer));
    const restored = apply({ assets: { [fixture.layer]: fixture.cutouts[1] } }, applied);
    assert.ok(!restored.sprites.find((layer) => layer.id === fixture.layer).parts);
    assert.deepEqual(apply({ assets: { [fixture.layer]: 'absent' } }), art);
});

test('status selections and both Studio layer pickers use the same labeled library', () =>
{
    const tag = `status:${fixture.status}`;
    const symbol = ConfiguredStatusSymbol({
        ...config,
        statusTreatments: { [tag]: { presetId: fixture.preset } },
    }, fixture.status);
    assert.deepEqual(symbol.treatment, fixture.recipe);
    const groups = CardArtOptionGroups(config, {
        cutoutIds: [fixture.cutouts[0], fixture.preset],
        selected: fixture.preset,
    });
    const options = groups.flatMap((group) => group.options)
        .filter((choice) => choice.id === fixture.preset);
    assert.deepEqual(options, [{ id: fixture.preset, label: fixture.recipe.label }]);
    const background = CardArtOptionGroups(config, { cutoutIds: [], presets: false });
    assert.ok(!background.some((group) => group.options.length));
    const sections = ResolveSections(EDITOR_CONFIG);
    const library = sections.find((section) => section.id === 'cardArtLibrary');
    assert.equal(library.entries[1].fieldSet, 'libraryTreatment');
    const fields = EDITOR_CONFIG.fieldSets.libraryTreatment;
    assert.equal(fields.filter((field) => field.path.endsWith('.assetId')
        && field.type === 'select').length, fixture.cutouts.length);
});

test('every shipped library part resolves a real cutout in its declared order', () =>
{
    for (const [id, recipe] of Object.entries(balance.cardArt.artLibrary))
    {
        const parts = CardArtPresetParts(balance.cardArt, id);
        const roles = ['back', 'focal', 'front'];
        const expected = roles.flatMap((role) => recipe[role]?.assetId || []);
        assert.deepEqual(parts.map((part) => part.assetId), expected, id);
        assert.ok(parts.length > 0 && parts.every((part) => part.path), id);
    }
});

test('a catalog cutout dropdown saves one layer to a temporary game source', async (context) =>
{
    const section = ResolveSections(EDITOR_CONFIG).find((row) => row.id === 'cardArtLibrary');
    const root = await mkdtemp(join(tmpdir(), 'studio-card-art-library-'));
    context.after(() => rm(root, { recursive: true, force: true }));
    const target = join(root, section.file);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(new URL('../' + section.file, import.meta.url), target);
    const api = {
        ReadFile: (path) => ReadContentFile(root, path),
        SaveFile: (path, text, before) => SaveContentFile(root, path, text, TextHash(before)),
    };
    const store = new ContentStore(api, 2, () => {});
    await store.Load(section.file);
    const expected = JSON.parse(await readFile(target, 'utf8'));
    const entries = await LoadEntries(section, EDITOR_CONFIG.fieldSets, store);
    const selected = entries.find((entry) => expected.artLibrary[entry.key]);
    const field = selected.fields.find((row) => row.path === 'focal.assetId');
    ContentSection.prototype.ApplyField.call(
        { selected, store, AfterChange: () => {} },
        field,
        fixture.cutouts[1],
    );
    const saved = await store.SaveAll();
    assert.deepEqual(saved.saved, [section.file]);
    expected.artLibrary[selected.key].focal.assetId = fixture.cutouts[1];
    assert.equal(await readFile(target, 'utf8'), JSON.stringify(expected, null, 2) + '\n');
});
