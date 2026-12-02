import test from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/content/balance.js';
import { CardArtSpriteInventory, proceduralDefinitionArt } from '../src/ui/cardArtComposition.js';
import { cardArtLayersHtml } from '../src/ui/cardArtLayers.js';
import { PinnedStack } from '../src/ui/cardDesignGeometry.js';

const preset = Object.keys(balance.cardArt.artLibrary)[0];
const cutout = balance.cardArt.artLibrary[preset].focal.assetId;
const definition = { type: 'attack', cardTags: ['camp:physical', 'maneuver:attack'], effects: [] };
const rules = { layers: [{ id: 'shared', name: 'Shared artwork', assetId: cutout, matchKind: 'default', zIndex: 1 }] };
const registries = { cardArtLayers: rules };

test('shared layers join the local stack and local edits do not change shared rules', () =>
{
    const beforeRules = structuredClone(rules);
    const base = proceduralDefinitionArt(definition, { registries });
    assert.equal(base.unifiedLayers, undefined);
    assert.match(cardArtLayersHtml(base), /data-global-card-art/);
    const ids = CardArtSpriteInventory(base.componentArt, base.globalLayers)
        .filter(sprite => sprite.id !== 'background').map(sprite => sprite.id);
    const component = ids.find(id => id !== 'global-shared');
    assert.ok(component);
    const card = { ...definition, art: { layers: {
        order: ['global-shared', ...ids.filter(id => id !== 'global-shared')],
        locked: { [component]: 0 },
        transforms: { 'global-shared': { x: 12, rotation: 37 } },
    } } };
    const art = proceduralDefinitionArt(card, { registries });
    const ordered = [...art.unifiedLayers].filter(sprite => sprite.id !== 'background')
        .sort((left, right) => Number(right.css.zIndex) - Number(left.css.zIndex));
    assert.equal(ordered[0].id, component);
    const shared = ordered.find(sprite => sprite.id === 'global-shared');
    assert.match(shared.css.left, /12%/);
    assert.match(shared.css.transform, /rotate\(37deg\)/);
    const html = cardArtLayersHtml(art);
    assert.match(html, /data-art-layer="global-shared"/);
    assert.ok(html.indexOf('data-art-layer="global-shared"')
        < html.indexOf(`data-art-layer="${component}"`), 'locked top layer paints last');
    const hidden = proceduralDefinitionArt({ ...card, art: { layers: { ...card.art.layers,
        hidden: ['global-shared'] } } }, { registries });
    assert.doesNotMatch(cardArtLayersHtml(hidden), /data-art-layer="global-shared"/);
    assert.deepEqual(rules, beforeRules);
    assert.equal(PinnedStack(['new', ...ordered.map(sprite => sprite.id)], card.art.layers.locked)[0], component);
});
import { resolveGameProfile } from '../src/model/gameProfile.js';
import { EditableCardSprites } from '../src/ui/cardArtOverrides.js';

test('the real Health preset survives the Arcane Ward projection and stack inventory', () =>
{
    const card = structuredClone(resolveGameProfile('core').content.cards.find(row => row.id === 'core.arcaneWard'));
    card.art = { layers: {
        added: { 'design-layer-1': 'icon.health' },
        order: ['status-ward-back-aura', 'object', 'status-ward-front', 'design-layer-1', 'element-cue'],
        locked: { 'element-cue': 0 },
    } };
    const registry = { balance, cardArtLayers: { layers: [] } };
    const art = proceduralDefinitionArt(card, { registries: registry });
    const layer = art.componentArt.sprites.find(sprite => sprite.id === 'design-layer-1');
    assert.equal(layer.assetId, 'icon.health');
    assert.equal(layer.parts.length, 3);
    assert.match(cardArtLayersHtml(art), /data-art-layer="design-layer-1"/);
    const base = proceduralDefinitionArt({ ...card, art: undefined }, { registries: registry });
    const inventory = EditableCardSprites(base.componentArt.sprites, card.art.layers.added, registry);
    assert.ok(inventory.some(sprite => sprite.id === 'design-layer-1'));
});
import { simpleCardArt } from '../src/ui/cardArtComposition.js';
import { CARD_ART_DECORATION_LAYER } from '../src/ui/cardArtStack.js';

test('simple card decorations keep their original place when a local transform is applied', () =>
{
    const card = { id: 'fixture', type: 'attack', cardTags: ['camp:spell', 'maneuver:attack', 'element:frost'], effects: [] };
    const baseline = simpleCardArt(card, { registries });
    const baselineHtml = cardArtLayersHtml(baseline);
    assert.ok(baselineHtml.indexOf('data-art-composition') < baselineHtml.indexOf('data-art-element'));
    assert.ok(baselineHtml.indexOf('data-art-element') < baselineHtml.indexOf('data-global-card-art'));
    const edited = simpleCardArt({ ...card, art: { layers: { transforms: { 'global-shared': { x: 5 } } } } }, { registries });
    const inventory = edited.unifiedLayers.map(sprite => sprite.id);
    assert.ok(inventory.includes(CARD_ART_DECORATION_LAYER));
    const html = cardArtLayersHtml(edited);
    assert.ok(html.indexOf('data-art-composition') < html.indexOf('data-art-element'));
    assert.ok(html.indexOf('data-art-element') < html.indexOf('data-art-layer="global-shared"'));
    assert.equal((html.match(/data-art-element/g) || []).length, 1);
});
import { DesignCardInventory } from '../tools/score-studio/studio/designCardInventory.js';

test('the card inventory reflects unsaved shared-rule additions and removals immediately', () =>
{
    const live = { layers: [] };
    const studio = { balance, get cardArtLayers() { return live; } };
    const card = structuredClone(resolveGameProfile('core').content.cards.find(row => row.id === 'core.arcaneWard'));
    const ids = () => DesignCardInventory(card, studio).map(sprite => sprite.id);
    assert.equal(ids().includes('global-live-ward'), false);
    live.layers.push({ id: 'live-ward', name: 'Ward ring', assetId: cutout,
        matchKind: 'status', matchValue: 'ward' });
    assert.equal(ids().includes('global-live-ward'), true);
    live.layers.length = 0;
    assert.equal(ids().includes('global-live-ward'), false);
});
