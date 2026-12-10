// System tests for the unified Design Studio — 100% driven by real game JSON
// (games/ashenspire/packs/core/cards.json, games/ashenspire/content/itemArtLayers.json,
// studioRegistries equipment, and balanceCardIconRail.json) with zero hardcoded
// fake cards, items, or mechanic literals.
import test from 'node:test';
import assert from 'node:assert/strict';
import coreCards from '../games/ashenspire/packs/core/cards.json' with { type: 'json' };
import itemArtLayersData from '../games/ashenspire/content/itemArtLayers.json' with { type: 'json' };
import designCfg from '../tools/score-studio/studio/workspace/config/designStudio.json' with { type: 'json' };
import inspectorCfg from '../tools/score-studio/studio/workspace/config/inspector.json' with { type: 'json' };
import studioStateCfg from '../tools/score-studio/studio/studioState.json' with { type: 'json' };
import { StudioText } from '../tools/score-studio/studioText.js';
import { balance } from '../src/content/balance.js';
import { CloneValue, SerializeDocument } from '../tools/score-studio/studio/cardIconsModel.js';

if (!globalThis.localStorage)
{
    const mem = new Map();
    globalThis.localStorage = {
        getItem: (key) => mem.get(key) ?? null,
        setItem: (key, val) => mem.set(key, String(val)),
        removeItem: (key) => mem.delete(key),
    };
}
globalThis.location ||= { search: '', href: 'http://localhost/', hostname: 'localhost', protocol: 'http:' };
globalThis.addEventListener ||= () => {};
globalThis.window ||= globalThis;
globalThis.document ||= {
    body: { append() {}, appendChild() {} },
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    createElement: () => ({
        children: [],
        style: {},
        classList: { add() {}, remove() {}, toggle() {} },
        append() {},
        prepend() {},
        appendChild() {},
        setAttribute() {},
        addEventListener() {},
        remove() {},
    }),
};

const { studioRegistries } = await import('../tools/score-studio/studio/studioCore.js');
const {
    BuildNewOverlayRule,
    FormatMatchCount,
    MatchesCardOverlayRule,
    MatchingEntitiesForOverlay,
    OverlayAssetChoices,
    OverlayIndexOf,
    OverlayLayerId,
    OverlayMatchChoices,
    OverlayRulePresetsFor,
    OverlayRuleRows,
} = await import('../tools/score-studio/studio/workspace/inspector/designOverlayModel.js');
const { DesignIconRailController } = await import(
    '../tools/score-studio/studio/workspace/inspector/designIconRailController.js'
);

// Build the real equipment list directly from shipped JSON registries (weapons, armour, relics).
function realItemsFromRegistries()
{
    const armaments = (studioRegistries.equipment?.armaments || []).map((entry) => ({
        ...entry,
        kind: 'weapon',
    }));
    const armour = (studioRegistries.equipment?.armour || []).map((entry) => ({
        ...entry,
        kind: 'armour',
    }));
    const relics = (studioRegistries.relics?.list?.() || []).map((entry) => ({
        ...entry,
        kind: 'relic',
    }));
    return [...armaments, ...armour, ...relics];
}

test('every designStudio.json textKey resolves in StudioText', () =>
{
    const allKeys = {
        ...designCfg.textKeys,
        ...(designCfg.externalTextKeys || {}),
    };
    for (const [key, fullKey] of Object.entries(allKeys))
    {
        const resolved = StudioText(fullKey, {
            name: 'Sample',
            count: 3,
            value: 'sample',
            template: 'Base',
            list: 'A, B',
            family: 'group',
            pattern: 'school:*',
        });
        assert.ok(resolved && resolved !== fullKey, `missing StudioText for ${key} (${fullKey})`);
    }
});

test('Inspector view menu routes Design to X:design and removes standalone Card icons entry', () =>
{
    const designView = inspectorCfg.views.list.find((view) => view.id === 'design');
    assert.ok(designView, 'design view exists');
    assert.equal(designView.openPane, designCfg.paneId);
    assert.equal(designView.pane, designCfg.paneId);
    const iconsView = inspectorCfg.views.list.find((view) => view.id === 'icons');
    assert.equal(iconsView, undefined, 'standalone icons view is folded into Design');
});

test('OverlayMatchChoices derives accurate searchable choices and counts from real cards.json', () =>
{
    assert.ok(coreCards.length > 0, 'core cards.json has cards');

    // Tag choices match real tags from cards.json and agree 1:1 with MatchingEntitiesForOverlay.
    const cardWithTags = coreCards.find((card) => (card.tags || []).length > 0);
    assert.ok(cardWithTags, 'at least one shipped card has tags');
    const sampleTag = cardWithTags.tags[0];
    const tagChoices = OverlayMatchChoices('tag', false, {
        cards: coreCards,
        registries: studioRegistries,
    });
    const tagEntry = tagChoices.find((choice) => choice.value === sampleTag);
    assert.ok(tagEntry, `real tag "${sampleTag}" appears in searchable choices`);
    const expectedTagCount = MatchingEntitiesForOverlay(
        { matchKind: 'tag', matchValue: sampleTag },
        false,
        { cards: coreCards },
    ).length;
    assert.equal(tagEntry.hint, FormatMatchCount(expectedTagCount, false));

    // Type choices match every real card type in cards.json.
    const typeChoices = OverlayMatchChoices('type', false, {
        cards: coreCards,
        registries: studioRegistries,
    });
    const sampleType = cardWithTags.type;
    const expectedTypeCount = coreCards.filter((card) => card.type === sampleType).length;
    assert.equal(
        typeChoices.find((choice) => choice.value === sampleType)?.hint,
        FormatMatchCount(expectedTypeCount, false),
    );

    // Status choices match any real applyStatus effect present in cards.json (if any exist).
    const statusEffect = coreCards
        .flatMap((card) => card.effects || [])
        .find((effect) => effect?.op === 'applyStatus' && effect.status);
    const statusChoices = OverlayMatchChoices('status', false, {
        cards: coreCards,
        registries: studioRegistries,
    });
    if (statusEffect)
    {
        const expectedStatusCount = MatchingEntitiesForOverlay(
            { matchKind: 'status', matchValue: statusEffect.status },
            false,
            { cards: coreCards },
        ).length;
        assert.equal(
            statusChoices.find((choice) => choice.value === statusEffect.status)?.hint,
            FormatMatchCount(expectedStatusCount, false),
        );
    }

    // Default match rule covers all cards.
    const defaultChoices = OverlayMatchChoices('default', false, {
        cards: coreCards,
        registries: studioRegistries,
    });
    assert.equal(defaultChoices.length, 1);
    assert.equal(defaultChoices[0].value, '');
    assert.equal(defaultChoices[0].hint, FormatMatchCount(coreCards.length, false));
});

test('OverlayMatchChoices derives accurate searchable item choices from real shipped equipment JSON', () =>
{
    const realItems = realItemsFromRegistries();
    assert.ok(realItems.length > 0, 'shipped registries contain equipment items');

    for (const matchKind of designCfg.itemMatchKinds)
    {
        const choices = OverlayMatchChoices(matchKind, true, {
            items: realItems,
            registries: studioRegistries,
        });
        assert.ok(Array.isArray(choices), `${matchKind} returns an array of choices`);
        for (const choice of choices.slice(0, 3))
        {
            const actualCount = MatchingEntitiesForOverlay(
                { matchKind, matchValue: choice.value },
                true,
                { items: realItems, registries: studioRegistries },
            ).length;
            assert.equal(
                choice.hint,
                FormatMatchCount(actualCount, true),
                `${matchKind}="${choice.value}" hint matches live matcher`,
            );
        }
    }
});

test('OverlayAssetChoices returns searchable PNG choices with thumbnails', () =>
{
    const assets = OverlayAssetChoices();
    assert.ok(assets.length > 0, 'reviewed PNG asset catalog is non-empty');
    assert.ok(assets.some((entry) => entry.thumbUrl), 'assets include thumbUrl for visual picker');
    assert.ok(assets[0].value && assets[0].label && assets[0].hint);
});

test('OverlayRuleRows & presets map real JSON rules, active match status, and canvas coordinates', () =>
{
    const realItems = realItemsFromRegistries();
    const itemRules = itemArtLayersData.layers || [];
    assert.ok(itemRules.length > 0, 'itemArtLayers.json defines overlay rules');

    // Test card overlay rows using the default rule from studioState.json against a real card.
    const cardRule = studioStateCfg.defaultCardArtLayer;
    const matchingCard = coreCards.find((card) => MatchesCardOverlayRule(cardRule, card)) || coreCards[0];
    const unmatchedRule = {
        ...BuildNewOverlayRule(1, false),
        matchKind: 'tag',
        matchValue: '__never_matches_any_card__',
    };
    const rows = OverlayRuleRows(matchingCard, false, {
        layers: [cardRule, unmatchedRule],
        cards: coreCards,
    });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].layerId, OverlayLayerId(0));
    assert.equal(OverlayIndexOf(rows[0].layerId), 0);
    assert.equal(rows[0].box.leftPct, cardRule.x);
    assert.equal(rows[0].box.topPct, cardRule.y);
    assert.equal(rows[0].transform.x, cardRule.x - designCfg.defaults.overlayX);
    assert.equal(rows[0].transform.y, cardRule.y - designCfg.defaults.overlayY);
    assert.equal(rows[0].transform.scale, cardRule.scale / designCfg.defaults.maxOpacity);
    assert.equal(rows[1].matchesActive, false);
    assert.equal(rows[1].matchCount, 0);

    // Smart presets are derived directly from the real card's tags/type.
    const cardWithTags = coreCards.find((card) => (card.tags || []).length > 0);
    const presets = OverlayRulePresetsFor(cardWithTags, false, { cards: coreCards });
    assert.ok(presets.some((preset) => preset.patch.matchValue === cardWithTags.tags[0]));
    assert.ok(presets.some((preset) => preset.patch.matchKind === 'type' && preset.patch.matchValue === cardWithTags.type));

    // Item overlay rows evaluate real itemArtLayers.json rules cleanly against real equipment.
    const itemRows = OverlayRuleRows(realItems[0], true, {
        layers: itemRules,
        items: realItems,
        registries: studioRegistries,
    });
    assert.equal(itemRows.length, itemRules.length);
    for (const row of itemRows)
    {
        assert.equal(row.isOverlay, true);
        assert.equal(row.isItems, true);
    }
});

test('DesignIconRailController supports edits, dirty tracking, Undo/Redo, and SaveIfDirty', async () =>
{
    let savedPayload = null;
    const baseDoc = CloneValue(balance.cardIconRail);
    const fakeStore = {
        reachable: true,
        Load: async () => CloneValue(baseDoc),
        TextOf: (doc) => SerializeDocument(doc),
        Save: async (doc) =>
        {
            savedPayload = CloneValue(doc);
            return CloneValue(doc);
        },
    };
    const ctrl = new DesignIconRailController(fakeStore);
    await ctrl.EnsureLoaded();
    assert.equal(ctrl.IsDirty(), false);
    assert.equal(ctrl.CanUndo(), false);

    const beforeSize = ctrl.working.sizeCqw;
    ctrl.Edit((settings) =>
    {
        settings.sizeCqw = beforeSize + 1.5;
    });
    assert.equal(ctrl.IsDirty(), true);
    assert.equal(ctrl.CanUndo(), true);
    assert.equal(ctrl.working.sizeCqw, beforeSize + 1.5);

    assert.equal(ctrl.Undo(), true);
    assert.equal(ctrl.working.sizeCqw, beforeSize);
    assert.equal(ctrl.IsDirty(), false);
    assert.equal(ctrl.CanRedo(), true);

    assert.equal(ctrl.Redo(), true);
    assert.equal(ctrl.working.sizeCqw, beforeSize + 1.5);
    assert.equal(ctrl.IsDirty(), true);

    const saved = await ctrl.SaveIfDirty();
    assert.equal(saved, true);
    assert.ok(savedPayload);
    assert.equal(ctrl.IsDirty(), false);
});
