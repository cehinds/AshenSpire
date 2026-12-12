// While held, galleries stay on Loading. Ids and words are in the fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/score-studio-loading-hold.json' with { type: 'json' };

const { testNames } = cases;
const panel = {
    hidden: true,
    setAttribute() {},
    classList: { toggle() {} },
};
const grid = { hidden: false };
globalThis.location ??= cases.location;
globalThis.document ??= {
    getElementById: id => ({
        [cases.panelId]: panel,
        [cases.gridId]: grid,
    })[id] ?? null,
};
const {
    HoldGalleryLoading,
    ReleaseGalleryLoading,
    SetCardsLoading,
} = await import('../tools/score-studio/studio/loadingUi.js');

test(testNames.held, () =>
{
    HoldGalleryLoading();
    SetCardsLoading(true);
    SetCardsLoading(false);
    assert.equal(panel.hidden, false);
    assert.equal(grid.hidden, true);
});

test(testNames.errorShows, () =>
{
    SetCardsLoading(
        true,
        undefined,
        undefined,
        { error: true },
    );
    assert.equal(panel.hidden, false);
});

test(testNames.released, () =>
{
    ReleaseGalleryLoading();
    assert.equal(panel.hidden, true);
    assert.equal(grid.hidden, false);
});
