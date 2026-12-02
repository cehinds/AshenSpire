import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL(
    '../tools/score-studio/studio/menus.js', import.meta.url,
), 'utf8');
const start = source.indexOf('export function WireStudioMenu(menu)');
const end = source.indexOf('\nfunction closeMenusOutside', start);
const wireSource = source.slice(start, end).replace('export ', '');

test('wiring a menu twice attaches one toggle listener', () =>
{
    const listeners = [];
    const button = { addEventListener: (event, callback) => listeners.push({ event, callback }) };
    const panel = { hidden: true, addEventListener() {}, querySelectorAll: () => [] };
    const context = {
        wiredMenus: new WeakSet(),
        menuParts: () => ({ button, panel }),
        DomEvent: { Click: 'click', KeyDown: 'keydown' },
        onPanelClick() {},
        CloseMenus() {},
        RefreshCommandStates() {},
        setMenuOpen: (parts, open) => { parts.panel.hidden = !open; },
        FOCUSABLE_SELECTOR: 'button',
    };
    runInNewContext(wireSource + '\nthis.wire = WireStudioMenu;', context);
    const menu = {};
    context.wire(menu);
    context.wire(menu);
    assert.equal(listeners.filter(row => row.event === 'click').length, 1);
    assert.equal(listeners.filter(row => row.event === 'keydown').length, 1);
    const click = () => listeners.filter(row => row.event === 'click')
        .forEach(row => row.callback());
    click();
    assert.equal(panel.hidden, false);
    click();
    assert.equal(panel.hidden, true);
});
