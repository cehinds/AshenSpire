// Adaptive "..." overflow dropdown for horizontal tab strips (Code tabs and center Well tabs):
// when the center pane narrows, excess non-active tabs fold into "..." instead of clipping.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FitTabStrip } from '../tools/score-studio/studio/workspace/panels/tabStripOverflow.js';

function fakeTab(label, width, active = false)
{
    const classes = new Set(active ? ['code-tab', 'active'] : ['code-tab']);
    return {
        hidden: false,
        title: label,
        width,
        classList: { contains: (cls) => classes.has(cls) },
        querySelector: () => ({ textContent: label }),
    };
}

function fakeStrip(clientWidth, tabs, trailingWidth = 40, overflowWidth = 28)
{
    const overflowButton = { hidden: true, title: '' };
    const classes = new Set();
    const strip = {
        clientWidth,
        classList: {
            add: (cls) => classes.add(cls),
            remove: (cls) => classes.delete(cls),
            contains: (cls) => classes.has(cls),
        },
        querySelectorAll: () => tabs,
        get scrollWidth()
        {
            const tabsWidth = tabs.reduce((sum, tab) => sum + (tab.hidden ? 0 : tab.width), 0);
            const moreWidth = overflowButton.hidden ? 0 : overflowWidth;
            return tabsWidth + moreWidth + trailingWidth;
        },
    };
    return { strip, overflowButton };
}

test('FitTabStrip keeps every tab visible and hides "..." when all tabs fit', () =>
{
    const tabs = [
        fakeTab('one.json', 80),
        fakeTab('two.json', 80, true),
        fakeTab('three.json', 80),
    ];
    const { strip, overflowButton } = fakeStrip(400, tabs);
    const hidden = FitTabStrip(strip, { tabSelector: '.code-tab', overflowButton });
    assert.deepEqual(hidden, []);
    assert.equal(overflowButton.hidden, true);
    assert.deepEqual(tabs.map((tab) => tab.hidden), [false, false, false]);
});

test('FitTabStrip folds non-active tabs into "..." and always keeps the active tab and trailing controls visible', () =>
{
    const tabs = [
        fakeTab('one.json', 100),
        fakeTab('two.json', 100),
        fakeTab('active.json', 120, true),
        fakeTab('four.json', 100),
    ];
    // Room: 260px; trailing (Diff) = 40px; "..." = 28px; active = 120px -> 188px fits, adding 100px = 288px overflows.
    const { strip, overflowButton } = fakeStrip(260, tabs);
    const hidden = FitTabStrip(strip, { tabSelector: '.code-tab', overflowButton });
    assert.equal(overflowButton.hidden, false);
    assert.equal(tabs[2].hidden, false, 'active tab is never hidden');
    assert.deepEqual(hidden.map((tab) => tab.title), ['one.json', 'two.json', 'four.json']);
    assert.ok(strip.scrollWidth <= strip.clientWidth, 'fitted strip does not overflow');
    assert.match(overflowButton.title, /3/);
});

test('FitTabStrip expands tabs back out when the center pane widens again', () =>
{
    const tabs = [
        fakeTab('one.json', 100),
        fakeTab('active.json', 120, true),
        fakeTab('three.json', 100),
    ];
    const { strip, overflowButton } = fakeStrip(260, tabs);
    FitTabStrip(strip, { tabSelector: '.code-tab', overflowButton });
    assert.equal(overflowButton.hidden, false);
    assert.equal(tabs[2].hidden, true);

    strip.clientWidth = 420;
    const hidden = FitTabStrip(strip, { tabSelector: '.code-tab', overflowButton });
    assert.deepEqual(hidden, []);
    assert.equal(overflowButton.hidden, true);
    assert.deepEqual(tabs.map((tab) => tab.hidden), [false, false, false]);
    assert.equal(strip.classList.contains('is-tab-strip-tight'), false);
});

test('FitTabStrip only enables tight active-tab truncation after all non-active tabs have folded', () =>
{
    const tabs = [
        fakeTab('one.json', 100),
        fakeTab('very_long_active_filename.json', 220, true),
    ];
    const { strip, overflowButton } = fakeStrip(300, tabs);
    FitTabStrip(strip, { tabSelector: '.code-tab', overflowButton });
    assert.equal(tabs[0].hidden, true);
    assert.equal(tabs[1].hidden, false);
    assert.equal(strip.classList.contains('is-tab-strip-tight'), false, 'fits once non-active tab folds');

    strip.clientWidth = 200;
    FitTabStrip(strip, { tabSelector: '.code-tab', overflowButton });
    assert.equal(tabs[0].hidden, true);
    assert.equal(tabs[1].hidden, false);
    assert.equal(strip.classList.contains('is-tab-strip-tight'), true, 'allows active tab ellipsis when even solo active overflows');
});
