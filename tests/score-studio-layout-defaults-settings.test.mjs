// The two layout defaults in File > Advanced settings: each row shows the choice kept, and a
// change is kept for the next Game rules open and the next fresh layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.location ??= { hostname: 'localhost', search: '' };
globalThis.localStorage ??= MemoryStorage();
const { CreateAdvancedSettings } = await import('../tools/score-studio/advancedSettings.js');
const {
    GameRulesInInspector,
    SolutionExplorerCollapsed,
} = await import('../tools/score-studio/studio/workspace/settings/layoutDefaults.js');

const cases = JSON.parse(readFileSync(
    new URL('./fixtures/score-studio-layout-defaults.json', import.meta.url),
    'utf8',
));
const { rows, hostValues } = cases;

function openSettings(dom)
{
    const create = dom.document.createElement;
    dom.document.createElement = (tag) =>
    {
        const node = create(tag);
        if (tag === rows.dialogTag)
        {
            node.showModal = () => { node.open = true; };
        }
        return node;
    };
    CreateAdvancedSettings({
        adapter: null,
        toast() {},
    }).open();
    return dom.document.getElementById(rows.bodyId);
}

function change(dom, node)
{
    node.dispatchEvent(new dom.Event(rows.changeEvent, { bubbles: true }));
}

test('Advanced settings shows the Game rules home and the explorer fold as chosen', () =>
{
    globalThis.localStorage = MemoryStorage();
    withKitDom((dom) =>
    {
        const body = openSettings(dom);
        const host = body.querySelector(`#${rows.hostId}`);
        const chosen = host.children.find((option) => option.selected);
        assert.equal(chosen.value, hostValues.inspector);
        assert.equal(host.children.length, 2);
        assert.equal(body.querySelector(`#${rows.explorerId}`).checked, true);
    });
});

test('changing a row keeps the choice for the next open and the next fresh layout', () =>
{
    globalThis.localStorage = MemoryStorage();
    withKitDom((dom) =>
    {
        const body = openSettings(dom);
        const host = body.querySelector(`#${rows.hostId}`);
        host.value = hostValues.document;
        change(dom, host);
        const explorer = body.querySelector(`#${rows.explorerId}`);
        explorer.checked = false;
        change(dom, explorer);
        assert.equal(GameRulesInInspector(), false);
        assert.equal(SolutionExplorerCollapsed(), false);
    });
});
