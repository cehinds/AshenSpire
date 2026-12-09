import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function readJson(relativePath)
{
    return JSON.parse(
        readFileSync(
            new URL(relativePath, import.meta.url),
            'utf8',
        ),
    );
}

const fixture = readJson('./fixtures/card-art-studio-actions.json');
const artStudio = readJson('../tools/score-studio/studio/workspace/config/artStudio.json');
const inspector = readJson('../tools/score-studio/studio/workspace/config/inspector.json');

function installDomStubs()
{
    const stubEl = (tag) => (
        {
            tagName: String(tag).toUpperCase(),
            children: [],
            style: { setProperty() {} },
            dataset: {},
            classList: {
                add() {},
                remove() {},
                toggle() { return false; },
            },
            setAttribute() {},
            getAttribute() { return null; },
            addEventListener() {},
            removeEventListener() {},
            querySelector() { return null; },
            querySelectorAll() { return []; },
            getBoundingClientRect()
            {
                return { left: 0, top: 0, width: 400, height: 600 };
            },
            append(...xs) { this.children.push(...xs); },
            replaceChildren(...xs) { this.children = xs; },
            after() {},
            remove() {},
            innerHTML: '',
            textContent: '',
        }
    );
    globalThis.localStorage ||= {
        getItem() { return null; },
        setItem() {},
        removeItem() {},
    };
    globalThis.location ||= { search: '', href: '' };
    globalThis.addEventListener ||= () => {};
    globalThis.removeEventListener ||= () => {};
    globalThis.window ||= globalThis;
    globalThis.requestAnimationFrame ||= () => 0;
    globalThis.cancelAnimationFrame ||= () => {};
    globalThis.document ||= {
        createElement: stubEl,
        getElementById: () => stubEl('div'),
        querySelector: () => stubEl('div'),
        querySelectorAll: () => [],
        addEventListener() {},
        removeEventListener() {},
        documentElement: stubEl('html'),
        body: stubEl('body'),
    };
}

test('every artStudio and inspector art text key, preset list, and category fallback SVG resolves', async () =>
{
    installDomStubs();
    const { StudioText } = await import('../tools/score-studio/studioText.js');
    for (const key of Object.values(artStudio.textKeys))
    {
        const resolved = StudioText(key);
        assert.ok(resolved && resolved !== key);
    }
    for (const mode of artStudio.blendModes)
    {
        const key = artStudio.blendTextPrefix + mode;
        const resolved = StudioText(key);
        assert.ok(resolved && resolved !== key);
    }
    for (const category of artStudio.assetCategories)
    {
        const key = artStudio.categoryTextPrefix + category;
        const resolved = StudioText(key);
        assert.ok(resolved && resolved !== key);
        const svg = artStudio.glyphs.categoryFallbackSvgs[category];
        assert.ok(svg && svg.startsWith(fixture.svgOpenTag));
    }
    for (const key of Object.values(inspector.studioSections.art.textKeys))
    {
        const resolved = StudioText(key);
        assert.ok(resolved && resolved !== key);
    }
    for (const limitKey of fixture.requiredLimitKeys)
    {
        const entry = artStudio.limits[limitKey];
        assert.ok(Array.isArray(entry.presets));
        assert.ok(entry.presets.length >= fixture.minPresetsPerLimit);
    }
});

test('custom art layers support add, rename, lock, copy/paste style, remove, and restore', async () =>
{
    installDomStubs();
    const { state } = await import('../tools/score-studio/studio/studioState.js');
    const rowsApi = await import('../tools/score-studio/studio/cardArtRows.js');

    const card = structuredClone(fixture.testCard);
    const target = structuredClone(fixture.targetCard);
    state.cards = [card, target];
    state.selectedCardId = card.id;

    const addedId = rowsApi.AddArtLayer(fixture.addedAssetId, fixture.addedTransform);
    assert.ok(addedId);
    assert.equal(card.art.layers.added.length, 1);
    assert.equal(card.art.layers.added[0].id, addedId);

    assert.equal(rowsApi.RenameArtLayer(addedId, fixture.emptyLabel), false);
    assert.equal(rowsApi.RenameArtLayer(addedId, fixture.renamedLabel), true);
    assert.equal(card.art.layers.added[0].label, fixture.renamedLabel);

    rowsApi.SetArtLayerLocked(addedId, true);
    assert.ok(card.art.layers.locked.includes(addedId));
    rowsApi.SetArtLayerLocked(addedId, false);
    assert.ok(!card.art.layers.locked);

    assert.equal(rowsApi.CopyArtStyle(card), true);
    assert.equal(rowsApi.HasCopiedArtStyle(), true);

    state.selectedCardId = target.id;
    assert.equal(rowsApi.PasteArtStyle(), true);
    assert.equal(target.art.layers.added[0].label, fixture.renamedLabel);

    state.selectedCardId = card.id;
    rowsApi.RemoveArtLayer(addedId);
    assert.equal(card.art, undefined);

    rowsApi.RestoreArtLayers(fixture.restoreSnapshot);
    assert.deepEqual(card.art, fixture.restoreSnapshot);

    rowsApi.RestoreArtLayers(undefined);
    assert.equal(card.art, undefined);
});

test('card frame components support transform, hide, lock, reset, and illustratedCard rendering', async () =>
{
    installDomStubs();
    const { state } = await import('../tools/score-studio/studio/studioState.js');
    const compApi = await import('../tools/score-studio/studio/cardComponentRows.js');
    const { illustratedCardHtml } = await import('../src/ui/components/illustratedCard.js');

    const card = structuredClone(fixture.testCard);
    state.cards = [card];
    state.selectedCardId = card.id;

    const compId = fixture.componentCase.id;
    const initialRows = compApi.CardComponentRows(card);
    assert.ok(initialRows.some((row) => row.componentId === compId && row.isComponent));

    compApi.SetCardComponentTransform(compId, fixture.componentCase.transform);
    assert.equal(card.art.components[compId].x, fixture.componentCase.transform.x);
    assert.equal(card.art.components[compId].y, fixture.componentCase.transform.y);
    assert.equal(card.art.components[compId].rotation, fixture.componentCase.transform.rotation);

    const html = illustratedCardHtml(fixture.componentCase.renderModel, {
        rules: fixture.componentCase.renderRules,
        glyph: '',
        componentOverrides: card.art.components,
    });
    assert.ok(html.includes(fixture.componentCase.expectedTransformSnippet));
    assert.ok(html.includes(fixture.componentCase.expectedOpacitySnippet));

    compApi.SetCardComponentShown(compId, false);
    const hiddenRow = compApi.CardComponentRows(card).find((row) => row.componentId === compId);
    assert.equal(hiddenRow.value, false);
    const hiddenHtml = illustratedCardHtml(fixture.componentCase.renderModel, {
        rules: fixture.componentCase.renderRules,
        glyph: '',
        componentOverrides: card.art.components,
    });
    assert.ok(!hiddenHtml.includes(`data-component="${compId}"`));

    compApi.SetCardComponentLocked(compId, true);
    assert.equal(card.art.components[compId].locked, true);

    compApi.ResetCardComponent(compId);
    assert.equal(card.art, undefined);
});

test('color picker helpers normalize hex, round-trip HSV, and art layer transforms store tintColor', async () =>
{
    installDomStubs();
    const {
        HexToHsv,
        HsvToHex,
        NormalizeHex,
    } = await import('../tools/score-studio/studio/workspace/inspector/artColorPicker.js');
    const { state } = await import('../tools/score-studio/studio/studioState.js');
    const rowsApi = await import('../tools/score-studio/studio/cardArtRows.js');

    const colorCase = fixture.colorPickerCase;
    assert.equal(NormalizeHex(colorCase.shortHexInput), colorCase.shortHexExpected);
    assert.equal(NormalizeHex(colorCase.bareHexInput), colorCase.bareHexExpected);
    assert.equal(NormalizeHex(colorCase.invalidHexInput), null);

    const sampleHex = colorCase.roundTripHex;
    const hsv = HexToHsv(sampleHex);
    assert.equal(HsvToHex(hsv.h, hsv.s, hsv.v), sampleHex);

    const presets = rowsApi.ArtLayerColorPresets();
    assert.ok(presets.length > 0);
    assert.ok(presets.every((entry) => Boolean(NormalizeHex(entry.color))));

    const coreCards = readJson(colorCase.coreCardsPath);
    const card = structuredClone(coreCards.find((entry) => rowsApi.ArtLayerList(entry).length > 1));
    assert.ok(card);
    state.cards = [card];
    state.selectedCardId = card.id;

    const layerId = rowsApi.ArtLayerList(card).find((entry) => !entry.isBackground)?.id;
    assert.ok(layerId);

    rowsApi.SetArtLayerTransform(layerId, { tintColor: sampleHex });
    assert.equal(card.art.layers.transforms[layerId].tintColor, sampleHex);
    const tintedRow = rowsApi.ArtLayerList(card).find((entry) => entry.id === layerId);
    assert.equal(tintedRow.transform.tintColor, sampleHex);

    rowsApi.SetArtLayerTransform(layerId, { tintColor: null });
    assert.equal(card.art?.layers?.transforms?.[layerId]?.tintColor, undefined);
});
