// The gallery's three views: Cards, Boxes and List. Old display ids a stored choice may hold map
// to the new modes, a menu choice means the right mode, and Cards remembers its size.
import test from 'node:test';
import assert from 'node:assert/strict';
import galleryViews from '../tools/score-studio/studio/workspace/config/galleryViews.json' with { type: 'json' };
import rowB from '../tools/score-studio/studio/workspace/config/rowBConfig.js';
import {
    CardSizeOf,
    ModeClassOf,
    ModeForChoice,
    NormalizeDisplay,
    ViewOf,
} from '../tools/score-studio/studio/workspace/gallery/galleryViews.js';
import {
    ChooseDisplay,
    DisplayOf,
    ResetGalleryFilterState,
    SetDisplay,
    SetGrouped,
    ViewKey,
} from '../tools/score-studio/studio/workspace/gallery/galleryFilterState.js';

const NOTE_PREFIX = '$';
const OLD_IDS =['large', 'grid', 'small', 'table', 'list', 'compact'];
const EXPECTED_OLD_MODES = {
    large: 'cards:large',
    grid: 'cards:medium',
    small: 'cards:small',
    table: 'list',
    list: 'list',
    compact: 'list',
};
const SIZE_MODES = {
    large: 'cards:large',
    medium: 'cards:medium',
    small: 'cards:small',
};

function isNotNote(key)
{
    return !key.startsWith(NOTE_PREFIX);
}

test('each of the six old display ids maps to its new mode', () =>
{
    for (const oldId of OLD_IDS)
    {
        assert.equal(NormalizeDisplay(oldId), EXPECTED_OLD_MODES[oldId], oldId);
    }
});

test('a current mode id stays, and an unknown id falls back to the default mode', () =>
{
    for (const mode of Object.keys(galleryViews.modes).filter(isNotNote))
    {
        assert.equal(NormalizeDisplay(mode), mode);
    }
    assert.equal(NormalizeDisplay('nonsense'), NormalizeDisplay(rowB.views.defaultDisplay));
    assert.equal(NormalizeDisplay(undefined), 'cards:medium');
});

test('the default view is Cards at the medium size, drawn with the as-grid class', () =>
{
    const mode = NormalizeDisplay(rowB.views.defaultDisplay);
    assert.equal(ViewOf(mode), galleryViews.views.cards);
    assert.equal(CardSizeOf(mode), galleryViews.cardSizes.default);
    assert.equal(ModeClassOf(mode), 'grid');
});

test('every mode names a view and a class, and the menu lists the three views', () =>
{
    const viewIds = Object.keys(galleryViews.views).filter(isNotNote);
    for (const [mode, parts] of Object.entries(galleryViews.modes).filter(([id]) => isNotNote(id)))
    {
        assert.ok(viewIds.includes(parts.view), mode);
        assert.ok(parts.modeClass, mode);
    }
    assert.deepEqual(rowB.views.display.map(choice => choice.id), viewIds);
});

test('the size rows of the menu are Cards modes', () =>
{
    const sizeChoices = galleryViews.cardSizes.choices.map(choice => choice.id);
    assert.deepEqual(sizeChoices, Object.values(SIZE_MODES));
    for (const mode of sizeChoices)
    {
        assert.equal(ViewOf(mode), galleryViews.views.cards);
    }
});

test('Boxes and List have no card size', () =>
{
    assert.equal(CardSizeOf('boxes'), null);
    assert.equal(CardSizeOf('list'), null);
    assert.equal(CardSizeOf('compact'), null);
    assert.equal(CardSizeOf('large'), 'large');
});

test('a menu choice means a mode: Cards takes the size it had', () =>
{
    assert.equal(ModeForChoice('cards'), 'cards:medium');
    assert.equal(ModeForChoice('cards', 'small'), 'cards:small');
    assert.equal(ModeForChoice('boxes', 'small'), 'boxes');
    assert.equal(ModeForChoice('cards:large'), 'cards:large');
});

test('a stored old id reads back as its new mode, per view', () =>
{
    ResetGalleryFilterState();
    SetDisplay(ViewKey(), 'compact');
    assert.equal(DisplayOf(ViewKey()), 'list');
    SetDisplay(ViewKey(), 'large');
    assert.equal(DisplayOf(ViewKey()), 'cards:large');
    ResetGalleryFilterState();
});

test('switching to Boxes and back to Cards keeps the card size', () =>
{
    ResetGalleryFilterState();
    ChooseDisplay(ViewKey(), 'cards:small');
    ChooseDisplay(ViewKey(), 'boxes');
    assert.equal(DisplayOf(ViewKey()), 'boxes');
    ChooseDisplay(ViewKey(), 'list');
    ChooseDisplay(ViewKey(), 'cards');
    assert.equal(DisplayOf(ViewKey()), 'cards:small');
    ResetGalleryFilterState();
});

test('changing grouping keeps Boxes, List, and remembered card size intact', () =>
{
    ResetGalleryFilterState();
    ChooseDisplay(ViewKey(), 'cards:large');
    ChooseDisplay(ViewKey(), 'boxes');
    SetGrouped(false);
    assert.equal(DisplayOf(ViewKey()), 'boxes');
    ChooseDisplay(ViewKey(), 'cards');
    assert.equal(DisplayOf(ViewKey()), 'cards:large');
    ChooseDisplay(ViewKey(), 'list');
    SetGrouped(true);
    assert.equal(DisplayOf(ViewKey()), 'list');
    ChooseDisplay(ViewKey(), 'cards');
    assert.equal(DisplayOf(ViewKey()), 'cards:large');
    ResetGalleryFilterState();
});
