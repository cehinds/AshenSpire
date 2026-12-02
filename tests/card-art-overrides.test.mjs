import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ReadResolvedContent } from '../tools/lib/content-templates.mjs';
import { simpleCardArt, proceduralDefinitionArt } from '../src/ui/cardArtComposition.js';
import {
  ApplyCompositionOverrides,
  CanHideCardArtLayer,
  LayerStackOrder,
} from '../src/ui/cardArtOverrides.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-art-overrides.json', import.meta.url), 'utf8'));

function registriesWith(tagArt)
{
  return { balance: { cardArt: { layers: fixture.layers, tagArt: { object: tagArt } } } };
}

const spriteOf = (art, id) => art.componentArt.sprites.find((sprite) => sprite.id === id);

test('the default art is the maneuver default', () =>
{
  const art = simpleCardArt(fixture.card);
  assert.equal(spriteOf(art, 'object').assetId, fixture.defaultObject);
});

test('tag art replaces the layer asset', () =>
{
  const art = simpleCardArt(fixture.card, { registries: registriesWith(fixture.tagArt) });
  assert.equal(spriteOf(art, 'object').assetId, fixture.tagObject);
});

test('the card override beats tag art', () =>
{
  const card = { ...fixture.card, art: { layers: { assets: { object: fixture.cardObject } } } };
  const art = simpleCardArt(card, { registries: registriesWith(fixture.tagArt) });
  assert.equal(spriteOf(art, 'object').assetId, fixture.cardObject);
});

test('hidden layers go and the background cannot be hidden', () =>
{
  const card = { ...fixture.card, art: { layers: { hidden: ['foreground', 'background'] } } };
  const art = simpleCardArt(card, { registries: registriesWith({}) });
  assert.equal(spriteOf(art, 'foreground'), undefined);
  assert.ok(spriteOf(art, 'background'));
});

test('an order restacks the layers over the same z-index slots', () =>
{
  const card = { ...fixture.card, art: { layers: { order: fixture.order } } };
  const art = simpleCardArt(card);
  const zIndex = (id) => Number(spriteOf(art, id).css.zIndex);
  assert.ok(zIndex('object') < zIndex('foreground'));
  assert.ok(zIndex('foreground') < zIndex('backEffect'));
});

test('no tag art and no card art leaves the default untouched', () =>
{
  const art = simpleCardArt(fixture.card);
  const defaults = simpleCardArt({ ...fixture.card, art: {} });
  assert.deepEqual(art.componentArt, defaults.componentArt);
});

test('the procedural face the game draws takes tag art and the card choice', () =>
{
  const registries = registriesWith(fixture.tagArt);
  const tagged = proceduralDefinitionArt(fixture.card, { registries });
  assert.equal(spriteOf(tagged, 'object').assetId, fixture.tagObject);
  const card = { ...fixture.card, art: { layers: { assets: { object: fixture.cardObject } } } };
  const own = proceduralDefinitionArt(card, { registries });
  assert.equal(spriteOf(own, 'object').assetId, fixture.cardObject);
  assert.equal(proceduralDefinitionArt(fixture.card).componentArt.sprites.length > 0, true);
});

test('ineffective tag, object, hide and order selections preserve the cached composition', () =>
{
    const art = proceduralDefinitionArt(fixture.card);
    const tag = fixture.card.cardTags.at(-1);
    const registries = registriesWith({ [tag]: fixture.defaultObject });
    const order = art.componentArt.sprites.map((sprite) => sprite.id);
    const layers = {
        assets: { object: fixture.defaultObject },
        hidden: ['background'],
        order,
    };
    const card = { ...fixture.card, art: { layers } };
    const result = ApplyCompositionOverrides(art, card, card.cardTags, registries);
    assert.strictEqual(result, art);
    assert.strictEqual(result.componentArt.sprites, art.componentArt.sprites);
});

test('tag art never changes the card text or its tags', () =>
{
  const registries = registriesWith(fixture.tagArt);
  const before = JSON.stringify(fixture.card);
  proceduralDefinitionArt(fixture.card, { registries });
  assert.equal(JSON.stringify(fixture.card), before);
});

test('a card art choice saves to the card file and the schema accepts it', async () =>
{
  const { PackCardDataProblem } = await import('../tools/score-studio-pack-cards.mjs');
  const [{ id: shippedId }] = ReadResolvedContent('games/ashenspire/packs/core/cards.json');
  const art = { layers: { assets: { object: fixture.cardObject }, hidden: ['foreground'], order: fixture.order } };
  const data = { cards: [{ id: shippedId, set: { art }, unset: [] }], removedCardIds: [] };
  assert.equal(PackCardDataProblem(data), null);
  const bad = { cards: [{ id: shippedId, set: { art: 'not an object' }, unset: [] }], removedCardIds: [] };
  assert.ok(PackCardDataProblem(bad));
});

test('tag art also matches a keyword or an applied status by its prefixed id', () =>
{
  const config = { layers: fixture.layers, matchPrefixes: fixture.prefixes, tagArt: { object: fixture.prefixedTagArt } };
  const card = { ...fixture.card, keywords: [fixture.keyword] };
  const art = simpleCardArt(card, { registries: { balance: { cardArt: config } } });
  assert.equal(spriteOf(art, 'object').assetId, fixture.prefixedAsset);
});

test('a repeated layer id in the order never leaves a layer without a z-index', () =>
{
  const card = { ...fixture.card, art: { layers: { order: [fixture.order[0], fixture.order[0], fixture.order[1]] } } };
  const art = simpleCardArt(card);
  for (const sprite of art.componentArt.sprites)
  {
    assert.ok(Number.isFinite(Number(sprite.css.zIndex)), sprite.id);
  }
  const zIndex = (id) => Number(spriteOf(art, id).css.zIndex);
  assert.ok(zIndex('object') < zIndex('foreground'));
});

const spritesOf = (card) => proceduralDefinitionArt(card).componentArt.sprites;

test('a modifier card lists its own sprites as stackable layers', () =>
{
  const ids = LayerStackOrder(spritesOf(fixture.modifierCard));
  assert.ok(ids.includes(fixture.modifierSprite));
  assert.ok(ids.includes('object'));
  assert.ok(!ids.includes('background'));
});

test('swapping and hiding a modifier sprite changes the rendered sprites', () =>
{
  const swapped = { ...fixture.modifierCard, art: { layers: { assets: { [fixture.modifierSprite]: fixture.modifierSwapAsset } } } };
  const swappedSprite = spritesOf(swapped).find((sprite) => sprite.id === fixture.modifierSprite);
  assert.equal(swappedSprite.assetId, fixture.modifierSwapAsset);
  const hidden = { ...fixture.modifierCard, art: { layers: { hidden: [fixture.modifierSprite] } } };
  assert.equal(spritesOf(hidden).some((sprite) => sprite.id === fixture.modifierSprite), false);
  assert.equal(spritesOf(fixture.modifierCard).some((sprite) => sprite.id === fixture.modifierSprite), true);
});

test('restacking moves a modifier sprite above the object', () =>
{
  const ids = LayerStackOrder(spritesOf(fixture.modifierCard));
  const order = [...ids.filter((id) => id !== fixture.modifierSprite), fixture.modifierSprite];
  const sprites = spritesOf({ ...fixture.modifierCard, art: { layers: { order } } });
  const z = (id) => Number(sprites.find((sprite) => sprite.id === id).css.zIndex);
  assert.ok(z(fixture.modifierSprite) > z('object'));
});

test('unknown layer ids are not hideable; configured procedural sprites are', () =>
{
  assert.equal(CanHideCardArtLayer('background'), false);
  assert.equal(CanHideCardArtLayer('object'), true);
  assert.equal(CanHideCardArtLayer(fixture.modifierSprite), true);
  assert.equal(CanHideCardArtLayer('element-cue'), true);
  assert.equal(CanHideCardArtLayer('unknown-layer'), false);
});


test('configured main-object priority is stable, ignores unknowns and preserves fallback order', () =>
{
    for (const row of fixture.priorityCases)
    {
        const registries = registriesWith(fixture.priorityArt);
        registries.balance.cardArt.tagArtPriority = { object: row.priority };
        const art = simpleCardArt(fixture.card, { registries });
        assert.equal(spriteOf(art, 'object').assetId, row.expected);
    }
});
