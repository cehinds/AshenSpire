import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import components from '../src/content/cardEffectComponents.json' with { type: 'json' };
import { cardEffectComponents as generated } from '../src/content/cardEffectComponents.generated.js';
import cases from './fixtures/score-studio-effect-components.json' with { type: 'json' };
import { AllCardArtAssets, CardArtAssetsOfKind } from '../src/content/cardArtAssets.js';
import { StudioCardChange } from '../tools/score-studio/packCardChanges.js';
import { MergedPackCardsText } from '../tools/score-studio-pack-cards.mjs';
import { ReadStudioSave, SaveStudioSave } from '../tools/score-studio-save.mjs';
import { cardCutoutAssets, withCardCutouts } from '../tools/card-cutout-assets.mjs';
import { artPath, SANDBOX_ENV } from '../tools/art-source.mjs';
import {
    StudioPackCardsPath,
    StudioSaveDocument,
    StudioSaveFileNames,
} from '../tools/score-studio/studioSaveFiles.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), cases.parent);
const makeId = (index) => cases.customPrefix + (index + 1);
const selected = components.presets[0];
const [catalogTest, mergeTest, saveTest, packTest] = cases.testNames;

function sampleArt()
{
    const added = selected.layers.map((layer, index) => ({
        id: makeId(index),
        assetId: layer.assetId,
        label: components.assets[layer.assetId].name,
    }));
    return {
        layers: {
            added,
            transforms: { [makeId(0)]: { x: cases.position, scale: cases.scale } },
        },
    };
}

test(catalogTest, () =>
{
    assert.deepEqual(generated, components);
    const assets = Object.values(components.assets);
    assert.equal(assets.length, cases.assetCount);
    assert.equal(components.presets.length, cases.categoryCount);
    const catalog = new Map(AllCardArtAssets().map((entry) => [entry.id, entry]));
    const effects = new Set(CardArtAssetsOfKind(selected.layers[0].assetId
        && components.assets[selected.layers[0].assetId].kind));
    for (const preset of components.presets)
    {
        assert.equal(assets.filter((entry) => entry.category === preset.id).length, cases.perCategory);
        assert.equal(preset.layers.length, cases.presetSize);
        for (const layer of preset.layers)
        {
            assert.equal(components.assets[layer.assetId]?.category, preset.id);
        }
    }
    for (const asset of assets)
    {
        const bytes = readFileSync(artPath(asset.path, { root }));
        assert.equal(bytes.subarray(cases.pngStart, cases.pngEnd).toString(), cases.pngName);
        assert.equal(createHash(cases.digest).update(bytes).digest(cases.digestEncoding), asset.sha256);
        assert.equal(bytes.length, asset.bytes);
        assert.equal(catalog.get(asset.id)?.name, asset.name);
        assert.ok(effects.has(asset.id));
    }
});

test(mergeTest, () =>
{
    const baseline = { id: cases.baselineId, name: cases.testName };
    const art = sampleArt();
    const change = StudioCardChange({ ...baseline, art, _edited: true }, baseline);
    const saved = MergedPackCardsText(JSON.stringify([baseline]), {
        cards: [change],
        removedCardIds: [],
    });
    assert.deepEqual(JSON.parse(saved)[0].art, art);
});

test(saveTest, () =>
{
    const tempRoot = mkdtempSync(join(tmpdir(), cases.tempSave));
    const cardPath = join(tempRoot, ...StudioPackCardsPath.split(cases.separator));
    mkdirSync(dirname(cardPath), { recursive: true });
    writeFileSync(cardPath, readFileSync(join(root, StudioPackCardsPath)));
    const art = sampleArt();
    const changes = {
        cards: [{ id: cases.cardId, set: { name: cases.cardName, type: cases.cardType, art }, unset: [] }],
        removedCardIds: [],
    };
    const name = StudioSaveFileNames.Cards;
    const saved = SaveStudioSave(tempRoot, {
        revision: ReadStudioSave(tempRoot).revision,
        files: { [name]: StudioSaveDocument(name, changes) },
    }, { runBuildStep: () => undefined });
    const reloaded = JSON.parse(readFileSync(cardPath, cases.encoding))
        .find((card) => card.id === cases.cardId);
    assert.deepEqual(reloaded.art, art);
    assert.equal(ReadStudioSave(tempRoot).revision, saved.revision);
});

test(packTest, () =>
{
    const tempRoot = mkdtempSync(join(tmpdir(), cases.tempPack));
    const asset = Object.values(components.assets)[0];
    const configPath = join(tempRoot, cases.componentsPath);
    const catalogPath = join(tempRoot, cases.catalogPath);
    const assetPath = join(tempRoot, ...asset.path.split(cases.separator));
    for (const path of [configPath, catalogPath, assetPath])
    {
        mkdirSync(dirname(path), { recursive: true });
    }
    writeFileSync(catalogPath, JSON.stringify({ assets: {} }));
    writeFileSync(configPath, JSON.stringify({ assets: { [asset.id]: asset } }));
    copyFileSync(artPath(asset.path, { root }), assetPath);
    const entries = cardCutoutAssets(tempRoot, { env: SANDBOX_ENV });
    assert.equal(entries.length, 1);
    assert.equal(entries[0].id, asset.path);
    const manifest = withCardCutouts({ assets: {} }, tempRoot, { env: SANDBOX_ENV });
    assert.equal(manifest.assets[asset.path].common.sha256, asset.sha256);
});
