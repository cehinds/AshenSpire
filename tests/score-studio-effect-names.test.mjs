import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import cases from './fixtures/score-studio-effect-components.json' with { type: 'json' };
import { AllCardArtAssets } from '../src/content/cardArtAssets.js';
import { ReadStudioSave, SaveStudioSave } from '../tools/score-studio-save.mjs';
import { StudioSaveDocument, StudioSaveFileNames } from '../tools/score-studio/studioSaveFiles.js';
import {
    EffectAssetMatches,
    EffectAssetTags,
    EffectNameTaken,
    GenerateEffectName,
} from '../tools/score-studio/studio/workspace/inspector/effectAssetNames.js';

const catalog = AllCardArtAssets().map((asset) => ({ ...asset, baseName: asset.name }));
const asset = catalog.find((entry) => entry.id === cases.projectileId);

test(cases.nameTest, () =>
{
    const names = { [asset.id]: cases.customName };
    assert.ok(EffectAssetMatches(asset, cases.searchId, names));
    assert.ok(EffectAssetMatches(asset, cases.searchOriginal, names));
    assert.ok(EffectAssetMatches(asset, cases.customName.toLowerCase(), names));
    assert.ok(EffectAssetTags(asset).includes(cases.projectileTag));
    assert.ok(EffectAssetMatches(asset, cases.projectileTag, names));
    const other = catalog.find((entry) => entry.kind === asset.kind && entry.id !== asset.id);
    names[other.id] = asset.name;
    assert.ok(EffectNameTaken(asset.name.toUpperCase(), asset.id, catalog, names));
    assert.equal(GenerateEffectName(asset, catalog, names), asset.name + cases.duplicateSuffix);
    assert.equal(EffectNameTaken(cases.customName, asset.id, catalog, names), false);
});

test(cases.saveNamesTest, () =>
{
    const root = mkdtempSync(join(tmpdir(), cases.tempSave));
    const name = StudioSaveFileNames.ArtLayers;
    const layers = { version: 1, layers: [], assetNames: cases.savedNames };
    const document = StudioSaveDocument(name, {
        cardArtLayers: layers,
        itemArtLayers: { version: 1, layers: [] },
    });
    SaveStudioSave(root, {
        revision: ReadStudioSave(root).revision,
        files: { [name]: document },
    });
    const loaded = ReadStudioSave(root).files[name];
    assert.deepEqual(loaded.cardArtLayers.assetNames, cases.savedNames);
});
