import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    BoxArtFromCard,
    BoxArtFromImage,
    BoxArtOf,
    ClampFocus,
    ClampZoom,
    CropPlacement,
    FacePlacement,
    HoldsBoxArt,
    NormalizeBoxArt,
    ResolveBoxArt,
    WithBoxArt,
    WithView,
} from '../tools/score-studio/studio/boxArt/boxArtModel.js';

const cases = JSON.parse(readFileSync(
    new URL('./fixtures/score-studio-box-art.json', import.meta.url),
    'utf8',
));
const LIMIT = JSON.parse(readFileSync(
    new URL('../tools/score-studio/studio/boxArt/boxArt.json', import.meta.url),
    'utf8',
));
const CLOSE = 1e-9;

function assertClose(actual, expected, label)
{
    assert.ok(Math.abs(actual - expected) < CLOSE, `${label}: ${actual} vs ${expected}`);
}

test('a record holds box art cleaned to its model', () =>
{
    for (const row of cases.normalize)
    {
        assert.deepEqual(NormalizeBoxArt(row.raw), row.expect, row.name);
    }
});

test('art that cannot work is no art', () =>
{
    for (const row of cases.refused)
    {
        assert.equal(NormalizeBoxArt(row.raw), null, row.name);
    }
});

test('an image art keeps its stored image and refuses one over the stored limit', () =>
{
    const art = BoxArtFromImage(cases.imageAsset);
    assert.equal(art.source, LIMIT.sources.image);
    assert.equal(art.asset, cases.imageAsset);
    const tooLong = `${LIMIT.image.dataUrlPrefix}${'x'.repeat(LIMIT.image.maxStoredChars)}`;
    assert.equal(BoxArtFromImage(tooLong), null);
});

test('focus and zoom are held to their limits', () =>
{
    assert.equal(ClampZoom(LIMIT.zoom.max + 1), LIMIT.zoom.max);
    assert.equal(ClampZoom(LIMIT.zoom.min - 1), LIMIT.zoom.min);
    assert.equal(ClampZoom(undefined), LIMIT.zoom.default);
    assert.deepEqual(ClampFocus({ x: -3, y: 7 }, 2), { x: 0.25, y: 0.75 });
    assert.deepEqual(ClampFocus({ x: 0, y: 1 }, 1), { x: 0.5, y: 0.5 });
});

test('a view change re-clamps the focus to the new zoom', () =>
{
    const art = BoxArtFromCard(cases.cards[0].id);
    const zoomed = WithView(art, { zoom: 2, focus: { x: 0.9, y: 0.1 } });
    assert.deepEqual(zoomed.focus, { x: 0.75, y: 0.25 });
    const plain = WithView(zoomed, { zoom: 1 });
    assert.deepEqual(plain.focus, { x: 0.5, y: 0.5 });
});

test('the placement puts the focus in the middle of the box', () =>
{
    for (const row of cases.placement)
    {
        const placed = CropPlacement(row.boxArt);
        assert.deepEqual(placed, row.expect, row.name);
    }
});

test('a card art falls back to nothing when its card is gone', () =>
{
    const raw = BoxArtFromCard(cases.cards[0].id);
    const found = ResolveBoxArt(raw, cases.cards);
    assert.equal(found.card.id, cases.cards[0].id);
    assert.equal(ResolveBoxArt(raw, [cases.cards[1]]), null);
    assert.equal(ResolveBoxArt(raw, undefined), null);
    assert.equal(ResolveBoxArt(null, cases.cards), null);
});

test('an image art resolves without any card', () =>
{
    const raw = BoxArtFromImage(cases.imageAsset);
    assert.equal(ResolveBoxArt(raw, []).asset, cases.imageAsset);
});

test('a face placement covers the box and centres the crop', () =>
{
    const { crop, tallBoxAspect, wideBoxAspect } = cases.facePlacement;
    for (const aspect of [tallBoxAspect, wideBoxAspect])
    {
        const placed = FacePlacement(crop, aspect);
        const widthInBoxes = placed.width / 100;
        assert.ok(widthInBoxes * crop.w >= 1 - CLOSE, `covers across at ${aspect}`);
        const cropHeightInBoxHeights = widthInBoxes * crop.h * 1.5 / aspect;
        assert.ok(cropHeightInBoxHeights >= 1 - CLOSE, `covers down at ${aspect}`);
        const middleX = placed.left + (crop.x + crop.w / 2) * placed.width;
        assertClose(middleX, 50, `centred across at ${aspect}`);
        const faceHeight = widthInBoxes * 1.5 / aspect * 100;
        const middleY = placed.top + (crop.y + crop.h / 2) * faceHeight;
        assertClose(middleY, 50, `centred down at ${aspect}`);
    }
});

test('setting and clearing art on a record leaves the rest of it alone', () =>
{
    const deck = {
        id: 'fixture.deck',
        name: 'Deck',
        cardIds: [cases.cards[0].id],
    };
    const art = BoxArtFromCard(cases.cards[1].id);
    const withArt = WithBoxArt(deck, art);
    assert.deepEqual(BoxArtOf(withArt), art);
    assert.deepEqual(withArt.cardIds, deck.cardIds);
    const cleared = WithBoxArt(withArt, null);
    assert.deepEqual(cleared, deck);
    assert.equal('boxArt' in cleared, false);
    assert.equal('boxArt' in WithBoxArt(deck, { source: 'card' }), false);
});

test('only decks and loadouts hold box art', () =>
{
    assert.equal(HoldsBoxArt('deck'), true);
    assert.equal(HoldsBoxArt('loadout'), true);
    assert.equal(HoldsBoxArt('card'), false);
    assert.equal(HoldsBoxArt('item'), false);
});
