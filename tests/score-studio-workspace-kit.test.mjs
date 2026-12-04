// The workspace kit: the mockup's menus, pickers, toasts, dialogs, reorder and components,
// ported to modules (docs/design/studio-mockup-port.md, task 1.2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ComponentsCss, ApplyLayers, ResolveComponent } from '../tools/score-studio/studio/workspace/kit/components.js';
import componentData from '../tools/score-studio/studio/workspace/config/components.json' with { type: 'json' };
import layerData from '../tools/score-studio/studio/workspace/config/layers.json' with { type: 'json' };

const MOCKUP_FILE = new URL('../docs/design/mockup/studio-workspace-mockup.html', import.meta.url);
const NEWLINE = '\n';
const COMPONENTS_FIRST_LINE = 'const PIN_ICON';
const COMPONENTS_LAST_LINE = '  function makeComponent';
const FOLD_TIP_KEY = 'workspaceKit.fold.tip';

// Runs the mockup's own components source (ICONS to applyComponents) and records its output.
function runMockupComponents()
{
    const lines = readFileSync(MOCKUP_FILE, 'utf8').split(NEWLINE);
    const first = lines.findIndex(line => line.includes(COMPONENTS_FIRST_LINE));
    const last = lines.findIndex(line => line.startsWith(COMPONENTS_LAST_LINE));
    const written = {};
    const layerVariables = {};
    const fakeDocument = {
        getElementById: () => null,
        createElement: () => written,
        head: { append() {} },
    };
    const fakeFrame = { style: { setProperty: (name, value) => { layerVariables[name] = value; } } };
    const source = `${lines.slice(first, last).join(NEWLINE)}\napplyComponents();\n`
        + 'return { COMPONENTS, LAYERS };';
    const { COMPONENTS, LAYERS } = new Function('frame', 'document', source)(fakeFrame, fakeDocument);
    return { COMPONENTS, LAYERS, css: written.textContent, layerVariables };
}

const mockup = runMockupComponents();

test('the components CSS generator writes what the mockup applyComponents writes', () =>
{
    assert.ok(mockup.css.length > 0);
    assert.equal(ComponentsCss(), mockup.css);
});

test('components.json holds the mockup COMPONENTS, with the fold tip moved to text', () =>
{
    const expected = structuredClone(mockup.COMPONENTS);
    delete expected.collapsible.behaviour.tip;
    expected.collapsible.behaviour.tipKey = FOLD_TIP_KEY;
    assert.deepEqual(componentData.components, expected);
});

test('layers.json and ApplyLayers match the mockup LAYERS', () =>
{
    const variables = {};
    ApplyLayers({ style: { setProperty: (name, value) => { variables[name] = value; } } });
    assert.deepEqual(variables, mockup.layerVariables);
    const { $note, ...mockupLayers } = mockup.LAYERS;
    assert.deepEqual(layerData.layers, mockupLayers);
});

test('a child component merges its parent and joins the html classes once', () =>
{
    const filter = ResolveComponent('filter');
    assert.deepEqual(filter.html.classes, ['ctl', 'val', 'filter-button']);
    assert.equal(filter.html.tag, 'button');
    assert.equal(filter.behaviour.searchable, true);
    assert.equal(filter.behaviour.countBadge, true);
    assert.equal(ResolveComponent('noSuchComponent'), null);
});
