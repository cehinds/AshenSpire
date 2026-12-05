import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    FileRefusal,
    FitSize,
    EncodeAttempts,
    FitsStore,
    RefuseDrop,
    RefuseFile,
} from '../tools/score-studio/studio/boxArt/boxArtImage.js';
import {
    DropZoneAt,
    FractionDown,
    IsArtDrop,
    ViewSplitsZones,
    ZonesShown,
} from '../tools/score-studio/studio/boxArt/boxArtDropZones.js';
import {
    BoxArtFromCard,
    BoxArtFromImage,
    BoxArtOf,
    ClampFocus,
    ClampZoom,
    CropPlacement,
    FacePlacement,
    HoldsBoxArt,
    IsAllowedDataUrl,
    MoveFocus,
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
const CARDS = 'cards';
const BOXES = 'boxes';
const LIST = 'list';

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
    const tooLong = `data:image/webp;base64,${'x'.repeat(LIMIT.image.maxStoredChars)}`;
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

test('the drop zone of a deck tile is the art on top and the add part below', () =>
{
    const share = LIMIT.drop.artShare;
    assert.equal(DropZoneAt('card', 'deck', 0, CARDS), 'art');
    assert.equal(DropZoneAt('card', 'deck', share - 0.01, CARDS), 'art');
    assert.equal(DropZoneAt('card', 'deck', share, CARDS), 'add');
    assert.equal(DropZoneAt('card', 'deck', 1, CARDS), 'add');
});

test('a loadout tile is the art zone everywhere and other drags have no zone', () =>
{
    assert.equal(DropZoneAt('card', 'loadout', 0, CARDS), 'art');
    assert.equal(DropZoneAt('card', 'loadout', 0.99, CARDS), 'art');
    assert.equal(DropZoneAt('item', 'loadout', 0, CARDS), null);
    assert.equal(DropZoneAt('deck', 'deck', 0, CARDS), null);
    assert.equal(DropZoneAt('card', 'card', 0, CARDS), null);
});

test('a drag shows the zones its target has', () =>
{
    assert.deepEqual(ZonesShown('card', 'deck', CARDS), ['art', 'add']);
    assert.deepEqual(ZonesShown('card', 'loadout', CARDS), ['art']);
    assert.deepEqual(ZonesShown('item', 'loadout', CARDS), []);
    assert.equal(IsArtDrop('card', 'deck'), true);
    assert.equal(IsArtDrop('deck', 'deck'), false);
});

test('the pointer height in a tile is a fraction held between 0 and 1', () =>
{
    const box = { top: 100, height: 200 };
    assert.equal(FractionDown(100, box), 0);
    assert.equal(FractionDown(150, box), 0.25);
    assert.equal(FractionDown(300, box), 1);
    assert.equal(FractionDown(50, box), 0);
    assert.equal(FractionDown(900, box), 1);
    assert.equal(FractionDown(150, { top: 100, height: 0 }), 0);
});

test('only an image within the size limit is taken as box art', () =>
{
    const small = { type: 'image/png', size: 1000 };
    const huge = { type: 'image/png', size: LIMIT.image.maxFileBytes + 1 };
    const text = { type: 'text/plain', size: 10 };
    assert.equal(RefuseFile(small), null);
    assert.equal(RefuseFile(huge), FileRefusal.tooBig);
    assert.equal(RefuseFile(text), FileRefusal.notImage);
    assert.equal(RefuseFile({ size: 10 }), FileRefusal.notImage);
});

test('a drop must hold exactly one usable file', () =>
{
    const image = { type: 'image/webp', size: 5 };
    assert.equal(RefuseDrop([]), FileRefusal.notImage);
    assert.equal(RefuseDrop([image, image]), FileRefusal.onlyOne);
    assert.equal(RefuseDrop([image]), null);
});

test('an image is shrunk to the longest side limit and never enlarged', () =>
{
    const edge = LIMIT.image.encodeEdgesPx[0];
    assert.deepEqual(FitSize(edge * 2, edge), { width: edge, height: edge / 2 });
    assert.deepEqual(FitSize(edge, edge * 4), { width: edge / 4, height: edge });
    assert.deepEqual(FitSize(10, 20), { width: 10, height: 20 });
    assert.deepEqual(FitSize(edge * 1000, 1), { width: edge, height: 1 });
});

test('a stored image must be a data url within the stored limit', () =>
{
    assert.equal(FitsStore(cases.imageAsset), true);
    assert.equal(FitsStore('https://example.invalid/a.png'), false);
    const oversized = `data:image/png;base64,${'A'.repeat(LIMIT.image.maxStoredChars)}`;
    assert.equal(FitsStore(oversized), false);
    assert.equal(FitsStore(null), false);
});

test('dragging the art moves the focus the other way and stays covered', () =>
{
    const size = { width: 200, height: 100 };
    const start = WithView(BoxArtFromCard(cases.cards[0].id), { zoom: 2 });
    const moved = MoveFocus(start, { x: 50, y: -25 }, size);
    assert.equal(moved.zoom, 2);
    assert.equal(moved.focus.x, 0.5 - 50 / (200 * 2));
    assert.equal(moved.focus.y, 0.5 + 25 / (100 * 2));
    const far = MoveFocus(start, { x: 9999, y: -9999 }, size);
    assert.deepEqual(far.focus, { x: 0.25, y: 0.75 });
    const plain = MoveFocus(BoxArtFromCard(cases.cards[0].id), { x: 40, y: 40 }, size);
    assert.deepEqual(plain.focus, { x: 0.5, y: 0.5 });
    assert.deepEqual(MoveFocus(start, { x: 5, y: 5 }, { width: 0, height: 0 }).focus, start.focus);
});

test('only the Cards and Boxes views split a tile into zones', () =>
{
    assert.equal(ViewSplitsZones(CARDS), true);
    assert.equal(ViewSplitsZones(BOXES), true);
    assert.equal(ViewSplitsZones(LIST), false);
    assert.equal(DropZoneAt('card', 'deck', 0, BOXES), 'art');
    assert.equal(DropZoneAt('card', 'deck', 0, LIST), null);
    assert.equal(DropZoneAt('card', 'loadout', 0, LIST), null);
    assert.deepEqual(ZonesShown('card', 'deck', LIST), []);
});

test('only webp, png and jpeg data urls are kept, never svg', () =>
{
    assert.equal(IsAllowedDataUrl('data:image/webp;base64,AAAA'), true);
    assert.equal(IsAllowedDataUrl('data:image/png;base64,AAAA'), true);
    assert.equal(IsAllowedDataUrl('data:image/jpeg;base64,AAAA'), true);
    assert.equal(IsAllowedDataUrl('data:image/svg+xml;base64,AAAA'), false);
    assert.equal(IsAllowedDataUrl('data:image/webpx;base64,AAAA'), false);
    assert.equal(BoxArtFromImage('data:image/svg+xml;base64,AAAA'), null);
    assert.equal(NormalizeBoxArt({ source: 'image', asset: 'data:image/svg+xml,<svg/>' }), null);
});

test('encoding tries smaller and blurrier attempts in order', () =>
{
    const attempts = EncodeAttempts();
    const { encodeEdgesPx, encodeQualities } = LIMIT.image;
    assert.equal(attempts.length, encodeEdgesPx.length * encodeQualities.length);
    assert.deepEqual(
        attempts[0],
        {
            edge: encodeEdgesPx[0],
            quality: encodeQualities[0],
        },
    );
    const last = attempts.at(-1);
    assert.equal(last.edge, Math.min(...LIMIT.image.encodeEdgesPx));
    assert.equal(last.quality, Math.min(...LIMIT.image.encodeQualities));
    assert.ok(LIMIT.image.maxStoredChars <= 65536);
});
