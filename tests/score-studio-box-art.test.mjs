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
    ArtAspect,
    BoxArtWithSize,
    FitPlacement,
    ImagePlacement,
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
    assert.deepEqual(ClampFocus({ x: -3, y: 7 }), { x: 0, y: 1 });
    assert.deepEqual(ClampFocus({ x: 0.2, y: 0.9 }), { x: 0.2, y: 0.9 });
    assert.deepEqual(ClampFocus(undefined), { x: 0.5, y: 0.5 });
});

test('a view change keeps the focus within 0 and 1', () =>
{
    const art = BoxArtFromCard(cases.cards[0].id);
    const zoomed = WithView(art, { zoom: 2, focus: { x: 0.9, y: 0.1 } });
    assert.deepEqual(zoomed.focus, { x: 0.9, y: 0.1 });
    const plain = WithView(zoomed, { zoom: 1 });
    assert.deepEqual(plain.focus, { x: 0.9, y: 0.1 });
});

test('the fitted art overflows the box on the axis it is longer than', () =>
{
    const { boxAspect } = cases.fit;
    for (const row of cases.fit.cases)
    {
        const fit = FitPlacement(row.imageAspect, boxAspect, row.zoom);
        for (const [name, expected] of Object.entries(row.expect))
        {
            assertClose(fit[name], expected, `${row.name} ${name}`);
        }
    }
});

test('an image art is sized by its fit and positioned by its focus', () =>
{
    const wide = BoxArtFromImage(cases.imageAsset, { width: 200, height: 100 });
    const placed = ImagePlacement(WithView(wide, { focus: { x: 0.25, y: 0.5 } }), 1);
    assert.deepEqual(placed, { sizeX: 200, sizeY: 100, positionX: 25, positionY: 50 });
    const zoomed = ImagePlacement(WithView(wide, { zoom: 2 }), 1);
    assert.deepEqual(zoomed, { sizeX: 400, sizeY: 200, positionX: 50, positionY: 50 });
});

test('an image keeps its natural size and an unknown size falls back', () =>
{
    const sized = BoxArtFromImage(cases.imageAsset, { width: 640, height: 320 });
    assert.equal(ArtAspect(sized), 2);
    const unsized = BoxArtFromImage(cases.imageAsset);
    assert.equal('width' in unsized, false);
    assert.equal(ArtAspect(unsized), null);
    assert.equal(ArtAspect(BoxArtFromCard(cases.cards[0].id), 1.5), 1.5);
    assert.equal('width' in BoxArtFromImage(cases.imageAsset, { width: -1, height: 5 }), false);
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
        const placed = FacePlacement(crop, aspect, BoxArtFromCard(cases.cards[0].id));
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

test('dragging pans an image across the overflow of a wide image at zoom 1', () =>
{
    const size = { width: 100, height: 100 };
    const wide = BoxArtFromImage(cases.imageAsset, { width: 200, height: 100 });
    const left = MoveFocus(wide, { x: -50, y: 30 }, size);
    assert.deepEqual(left.focus, { x: 1, y: 0.5 });
    const right = MoveFocus(wide, { x: 25, y: 0 }, size);
    assert.deepEqual(right.focus, { x: 0.25, y: 0.5 });
    const far = MoveFocus(wide, { x: 9999, y: -9999 }, size);
    assert.deepEqual(far.focus, { x: 0, y: 0.5 });
});

test('dragging pans a tall image up and down and a square image only when zoomed', () =>
{
    const size = { width: 100, height: 100 };
    const tall = BoxArtFromImage(cases.imageAsset, { width: 100, height: 200 });
    assert.deepEqual(MoveFocus(tall, { x: 40, y: 50 }, size).focus, { x: 0.5, y: 0 });
    const square = BoxArtFromImage(cases.imageAsset, { width: 100, height: 100 });
    assert.deepEqual(MoveFocus(square, { x: 40, y: 40 }, size).focus, { x: 0.5, y: 0.5 });
    const zoomed = WithView(square, { zoom: 2 });
    assert.deepEqual(MoveFocus(zoomed, { x: -50, y: 0 }, size).focus, { x: 1, y: 0.5 });
});

test('a box with no size cannot be dragged', () =>
{
    const wide = BoxArtFromImage(cases.imageAsset, { width: 200, height: 100 });
    const stuck = MoveFocus(wide, { x: 5, y: 5 }, { width: 0, height: 0 });
    assert.deepEqual(stuck.focus, wide.focus);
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

test('an image with no stored size has no placement, so it draws cover-fitted', () =>
{
    const unsized = BoxArtFromImage(cases.imageAsset);
    assert.equal(ImagePlacement(unsized, 0.875), null);
    const sized = BoxArtWithSize(unsized, { naturalWidth: 1600, naturalHeight: 900 });
    assert.equal(sized.width, 1600);
    assert.notEqual(ImagePlacement(sized, 0.875), null);
    assert.equal(BoxArtWithSize(unsized, { naturalWidth: 0, naturalHeight: 0 }).width, undefined);
});

test('a stored size and the aspect and percent drawn from it are capped', () =>
{
    const { maxNaturalSidePx, maxAspect, maxSizePercent } = LIMIT.image;
    const absurd = BoxArtFromImage(cases.imageAsset, { width: 1e9, height: 1 });
    assert.equal(absurd.width, maxNaturalSidePx);
    assert.equal(ArtAspect(absurd), maxAspect);
    const tall = BoxArtFromImage(cases.imageAsset, { width: 1, height: 1e9 });
    assert.equal(ArtAspect(tall), 1 / maxAspect);
    const placed = ImagePlacement(WithView(absurd, { zoom: 4 }), 0.875);
    assert.ok(placed.sizeX <= maxSizePercent);
    assert.ok(placed.sizeY <= maxSizePercent);
});

test('the size caps shrink both sides together, so the aspect holds', () =>
{
    const { maxNaturalSidePx, maxAspect, maxSizePercent } = LIMIT.image;
    const huge = BoxArtFromImage(cases.imageAsset, {
        width: maxNaturalSidePx * 3,
        height: maxNaturalSidePx * 2,
    });
    assert.equal(huge.width, maxNaturalSidePx);
    assert.equal(huge.width / huge.height, ArtAspect(huge));
    assert.ok(Math.abs(ArtAspect(huge) - 3 / 2) < 1e-3);
    const wide = BoxArtFromImage(cases.imageAsset, { width: maxAspect, height: 1 });
    const cardsAspect = LIMIT.aspects.cards;
    const placed = ImagePlacement(WithView(wide, { zoom: LIMIT.zoom.max }), cardsAspect);
    const uncapped = FitPlacement(maxAspect, cardsAspect, LIMIT.zoom.max);
    assert.equal(Math.max(placed.sizeX, placed.sizeY), maxSizePercent);
    const drawnAspect = placed.sizeX / (placed.sizeY * cardsAspect);
    assert.ok(Math.abs(drawnAspect - uncapped.width / uncapped.height) < 1e-9);
});
