// The workspace kit: the mockup's menus, pickers, toasts, dialogs, reorder and components,
// ported to modules (docs/design/studio-mockup-port.md, task 1.2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installDom, rewardDom } from './helpers/dom.mjs';
import { ComponentsCss, ApplyLayers, ResolveComponent } from '../tools/score-studio/studio/workspace/kit/components.js';
import { BindFold, FoldMenuHeads } from '../tools/score-studio/studio/workspace/kit/fold.js';
import { FormModal, Modal } from '../tools/score-studio/studio/workspace/kit/modal.js';
import { ConfigureKit, FoldedKeys } from '../tools/score-studio/studio/workspace/kit/kitHost.js';
import { ClearToasts, Toast as StudioToast } from '../tools/score-studio/studio/toast.js';
import { WorkspaceToast } from '../tools/score-studio/studio/workspace/kit/toast.js';
import {
    AnchorMenu,
    CloseMenu,
    MarkFocusKey,
    MenuHost,
    ShowMenu,
} from '../tools/score-studio/studio/workspace/kit/menu.js';
import { MenuPosition } from '../tools/score-studio/studio/workspace/kit/menuPlace.js';
import {
    FilterChanges,
    FilterPopover,
} from '../tools/score-studio/studio/workspace/kit/filterPopover.js';
import { ValuePicker } from '../tools/score-studio/studio/workspace/kit/valuePicker.js';
import {
    DropLineBox,
    DropSlot,
    ReorderSubset,
} from '../tools/score-studio/studio/workspace/kit/reorder.js';
import { StudioText } from '../tools/score-studio/studioText.js';
import componentData from '../tools/score-studio/studio/workspace/config/components.json' with { type: 'json' };
import layerData from '../tools/score-studio/studio/workspace/config/layers.json' with { type: 'json' };

import pickerCreate from './fixtures/score-studio-value-picker-create.json' with { type: 'json' };
import pickerAction from './fixtures/score-studio-value-picker-action.json' with { type: 'json' };
import kitConfig from '../tools/score-studio/studio/workspace/config/kit.json' with { type: 'json' };

const FOLD_KEY = 'test:fold';

// The shared fake DOM, plus the few members the kit uses that it lacks.
function installKitDom()
{
    const dom = rewardDom();
    const proto = Object.getPrototypeOf(dom.document.createElement('div'));
    proto.prepend = function prepend(...nodes)
    {
        for (const node of nodes)
        {
            node.remove();
            node.parentNode = this;
            this.children.unshift(node);
        }
    };
    proto.focus = () => undefined;
    proto.contains = function contains(node)
    {
        return node === this || this.children.some(child => child.contains(node));
    };
    dom.document.getElementById = id => dom.document.body.querySelector(`#${id}`);
    const documentListeners = new Set();
    dom.document.addEventListener = (type, listener) => documentListeners.add({ type, listener });
    dom.document.removeEventListener = (type, listener) =>
    {
        for (const entry of documentListeners)
        {
            if (entry.type === type && entry.listener === listener)
            {
                documentListeners.delete(entry);
            }
        }
    };
    dom.pressKey = (key, extra = {}) =>
    {
        const event = {
            key,
            target: document.activeElement,
            defaultPrevented: false,
            preventDefault() { this.defaultPrevented = true; },
            stopPropagation() {},
            ...extra,
        };
        for (const entry of [...documentListeners].filter(({ type }) => type === 'keydown'))
        {
            entry.listener(event);
        }
        return event;
    };
    dom.document.head = dom.document.body;
    const restore = installDom(dom);
    return { dom, restore };
}

function click(node, dom)
{
    node.dispatchEvent(new dom.Event('click', { bubbles: true }));
}

const MOCKUP_FILE = fileURLToPath(
    new URL('../docs/design/mockup/studio-workspace-mockup.html', import.meta.url),
);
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

test('a fold label hides its targets on click and Enter, and a heading folds up to the divider', () =>
{
    const { dom, restore } = installKitDom();
    try
    {
        const label = document.createElement('div');
        const target = document.createElement('div');
        const fold = BindFold(label, [target], FOLD_KEY);
        assert.equal(target.hidden, false);
        click(label, dom);
        assert.equal(target.hidden, true);
        assert.equal(label.getAttribute('aria-expanded'), 'false');
        assert.ok(FoldedKeys().has(FOLD_KEY));
        label.dispatchEvent(new dom.Event('keydown', { key: 'Enter' }));
        assert.equal(target.hidden, false);
        assert.equal(fold.key, FOLD_KEY);

        const menu = document.createElement('div');
        const nodes = ['head', 'mi', 'mi', 'hr', 'head', 'mi'].map(name =>
        {
            const node = document.createElement(name === 'hr' ? 'hr' : 'div');
            node.className = name === 'hr' ? '' : name;
            menu.append(node);
            return node;
        });
        FoldMenuHeads(menu, 'scope');
        click(nodes[0], dom);
        assert.deepEqual(nodes.map(node => node.hidden), [false, true, true, false, false, false]);
    }
    finally
    {
        restore();
    }
});

test('a key pressed on a button inside a fold label does not fold it', () =>
{
    const { dom, restore } = installKitDom();
    try
    {
        const label = document.createElement('div');
        const button = document.createElement('button');
        label.append(button);
        const target = document.createElement('div');
        BindFold(label, [target], 'test:fold-button');
        ['Enter', ' '].forEach(key =>
        {
            button.dispatchEvent(new dom.Event('keydown', { key, bubbles: true }));
        });
        assert.equal(target.hidden, false);
        const handled = new dom.Event('keydown', { key: ' ', defaultPrevented: true });
        label.dispatchEvent(handled);
        assert.equal(target.hidden, false);
        label.dispatchEvent(new dom.Event('keydown', { key: ' ' }));
        assert.equal(target.hidden, true);
    }
    finally
    {
        restore();
    }
});

const HOST_BOX = {
    left: 0,
    top: 0,
    width: 800,
    height: 600,
};
const MENU_SIZE = {
    width: 100,
    height: 80,
};

const ANCHOR = {
    top: 100,
    bottom: 120,
    left: 50,
    right: 90,
};
const TALL_MENU = {
    width: 100,
    height: 700,
};
const PLACEMENT_CASES = [
    {
        name: 'under the anchor, left-aligned to it',
        input: {},
        expected: { top: 124, left: 50, maxHeight: 472 },
    },
    {
        name: 'right overflow slides left but stays under the anchor',
        input: { anchorBox: { ...ANCHOR, left: 790, right: 800 } },
        expected: { top: 124, left: 696, maxHeight: 472 },
    },
    {
        name: 'left overflow clamps to the edge',
        input: { anchorBox: { ...ANCHOR, left: -50, right: -10 } },
        expected: { top: 124, left: 4, maxHeight: 472 },
    },
    {
        name: 'too tall: stays under the anchor and scrolls inside the room left',
        input: { menuSize: TALL_MENU },
        expected: { top: 124, left: 50, maxHeight: 472 },
    },
    {
        name: 'too little room below: sits wholly above the anchor',
        input: { anchorBox: { ...ANCHOR, top: 560, bottom: 580 } },
        expected: { top: 476, left: 50, maxHeight: 80 },
    },
    {
        name: 'flipped and taller than the room above: scrolls from the top edge',
        input: { anchorBox: { ...ANCHOR, top: 560, bottom: 580 }, menuSize: TALL_MENU },
        expected: { top: 4, left: 50, maxHeight: 552 },
    },
    {
        name: 'little room either side: stays under the anchor and scrolls',
        input: {
            anchorBox: { ...ANCHOR, top: 10, bottom: 30 },
            hostBox: { ...HOST_BOX, height: 100 },
        },
        expected: { top: 34, left: 50, maxHeight: 62 },
    },
    {
        name: 'a menu that fits the little room below stays under the anchor',
        input: {
            anchorBox: { ...ANCHOR, top: 460, bottom: 480 },
            menuSize: { width: 100, height: 60 },
        },
        expected: { top: 484, left: 50, maxHeight: 112 },
    },
    {
        name: 'a menu that grows after it opens keeps the room under the anchor',
        input: { menuSize: { width: 100, height: 300 } },
        expected: { top: 124, left: 50, maxHeight: 472 },
    },
    {
        name: 'a zoomed frame measures in frame pixels',
        input: { anchorBox: { ...ANCHOR, top: 180, bottom: 200 }, zoom: 2 },
        expected: { top: 104, left: 25, maxHeight: 192 },
    },
];

function placement(extra)
{
    return MenuPosition({
        anchorBox: ANCHOR,
        hostBox: HOST_BOX,
        zoom: 1,
        menuSize: MENU_SIZE,
        ...extra,
    });
}

test('a menu opens under its anchor, left-aligned, and never covers it', () =>
{
    PLACEMENT_CASES.forEach(({ name, input, expected }) =>
    {
        const zoom = input.zoom ?? 1;
        const anchorBox = input.anchorBox ?? ANCHOR;
        const place = placement(input);
        assert.deepEqual(place, expected, name);
        const frameTop = anchorBox.top / zoom;
        const frameBottom = anchorBox.bottom / zoom;
        const underneath = place.top >= frameBottom;
        const above = place.top + place.maxHeight <= frameTop;
        assert.ok(underneath || above, `${name}: clear of the anchor`);
    });
});

test('a popover can set its own edge margin', () =>
{
    const place = placement({ edgePx: 8, anchorBox: { ...ANCHOR, left: -50, right: -10 } });
    assert.equal(place.left, 8);
});

test('a value picker marks the current value, filters as you type and offers a typed number', () =>
{
    const { dom, restore } = installKitDom();
    const proto = Object.getPrototypeOf(document.createElement('div'));
    proto.value = '';
    Object.defineProperty(proto, 'offsetWidth', { value: MENU_SIZE.width, configurable: true });
    Object.defineProperty(proto, 'offsetHeight', { value: MENU_SIZE.height, configurable: true });
    try
    {
        const frame = document.createElement('div');
        frame.id = 'frame';
        frame.box = HOST_BOX;
        document.body.append(frame);
        const anchor = document.createElement('button');
        anchor.box = { top: 100, bottom: 120, left: 50, right: 90 };
        frame.append(anchor);
        const picked = [];
        const choices = [
            { value: 1, label: 'One' },
            { value: 2, label: 'Two', hint: 'x' },
        ];
        ValuePicker(anchor, choices, 2, value => picked.push(value), { allowNumber: true });
        const rows = () => frame.querySelectorAll('.tag-list .mi');
        assert.deepEqual(rows().map(row => row.classList.contains('current')), [false, true]);
        assert.equal(rows()[1].querySelector('.hint').textContent, '✓');
        const search = frame.querySelector('input');
        search.value = '7';
        search.dispatchEvent(new dom.Event('input'));
        assert.equal(rows().length, 1);
        assert.equal(rows()[0].dataset.typed, '7');
        search.value = 'zzz';
        search.dispatchEvent(new dom.Event('input'));
        assert.equal(frame.querySelector('.empty').textContent, StudioText('workspaceKit.picker.empty'));
        search.value = 'one';
        search.dispatchEvent(new dom.Event('input'));
        click(rows()[0], dom);
        assert.deepEqual(picked, [1]);
        assert.equal(frame.querySelector('.value-picker'), null);
    }
    finally
    {
        delete proto.value;
        delete proto.offsetWidth;
        delete proto.offsetHeight;
        restore();
    }
});

test('a value picker makes a typed number active and refuses one out of range', () =>
{
    const { dom, restore } = installKitDom();
    const proto = Object.getPrototypeOf(document.createElement('div'));
    proto.value = '';
    Object.defineProperty(proto, 'offsetWidth', { value: MENU_SIZE.width, configurable: true });
    Object.defineProperty(proto, 'offsetHeight', { value: MENU_SIZE.height, configurable: true });
    try
    {
        const frame = document.createElement('div');
        frame.id = 'frame';
        frame.box = HOST_BOX;
        document.body.append(frame);
        const anchor = document.createElement('button');
        anchor.box = { top: 100, bottom: 120, left: 50, right: 90 };
        frame.append(anchor);
        const choices = [-2, 2, 12].map(value => ({ value, label: String(value) }));
        const range = { min: 0, max: 20, whole: true };
        ValuePicker(anchor, choices, null, () => undefined, { allowNumber: true, range });
        const search = frame.querySelector('input');
        const activeValue = () => frame.querySelector('.mi.active').querySelector('span').textContent;
        search.value = '2';
        search.dispatchEvent(new dom.Event('input'));
        assert.equal(activeValue(), '2');
        search.value = '7';
        search.dispatchEvent(new dom.Event('input'));
        assert.equal(frame.querySelector('.mi.active').dataset.typed, '7');
        for (const refused of ['-3', '2.5', '99'])
        {
            search.value = refused;
            search.dispatchEvent(new dom.Event('input'));
            assert.equal(frame.querySelectorAll('.tag-list .mi').filter(row => row.dataset.typed).length, 0);
            assert.equal(
                frame.querySelector('.empty').textContent,
                StudioText('workspaceKit.picker.range', range),
            );
        }
    }
    finally
    {
        delete proto.value;
        delete proto.offsetWidth;
        delete proto.offsetHeight;
        restore();
    }
});

test(pickerAction.name, () =>
{
    const { dom, restore } = installKitDom();
    const proto = Object.getPrototypeOf(document.createElement(pickerAction.tags.box));
    proto[pickerAction.props.value] = pickerAction.emptyValue;
    Object.defineProperty(proto, pickerAction.props.width, { value: MENU_SIZE.width, configurable: true });
    Object.defineProperty(proto, pickerAction.props.height, { value: MENU_SIZE.height, configurable: true });
    try
    {
        const frame = document.createElement(pickerAction.tags.box);
        frame.id = pickerAction.frameId;
        frame.box = HOST_BOX;
        document.body.append(frame);
        const anchor = document.createElement(pickerAction.tags.anchor);
        anchor.box = ANCHOR;
        frame.append(anchor);
        const ran = [];
        const action = { label: pickerAction.label, run: () => ran.push(pickerAction.ran) };
        ValuePicker(anchor, pickerAction.choices, 1, () => ran.push(pickerAction.picked), { action });
        const actionLabel = () => frame.querySelector(pickerAction.selectors.action)
            .querySelector(pickerAction.selectors.label).textContent;
        assert.equal(actionLabel(), pickerAction.label);
        const search = frame.querySelector(pickerAction.selectors.search);
        search.value = pickerAction.noMatchQuery;
        search.dispatchEvent(new dom.Event(pickerAction.inputEvent));
        assert.equal(frame.querySelectorAll(pickerAction.selectors.choices).length, 0);
        assert.equal(actionLabel(), pickerAction.label);
        click(frame.querySelector(pickerAction.selectors.action), dom);
        assert.deepEqual(ran, [pickerAction.ran]);
        assert.equal(frame.querySelector(pickerAction.selectors.menu), null);
    }
    finally
    {
        delete proto[pickerAction.props.value];
        delete proto[pickerAction.props.width];
        delete proto[pickerAction.props.height];
        restore();
    }
});

test(pickerCreate.name, () =>
{
    const { dom, restore } = installKitDom();
    const proto = Object.getPrototypeOf(document.createElement(pickerCreate.tags.box));
    proto[pickerCreate.props.value] = pickerCreate.emptyValue;
    Object.defineProperty(proto, pickerCreate.props.width, { value: MENU_SIZE.width, configurable: true });
    Object.defineProperty(proto, pickerCreate.props.height, { value: MENU_SIZE.height, configurable: true });
    try
    {
        const frame = document.createElement(pickerCreate.tags.box);
        frame.id = pickerCreate.frameId;
        frame.box = HOST_BOX;
        document.body.append(frame);
        const anchor = document.createElement(pickerCreate.tags.anchor);
        anchor.box = ANCHOR;
        frame.append(anchor);
        const ran = [];
        const create = {
            label: text => `${pickerCreate.labelWords}${text}`,
            run: text => ran.push([pickerCreate.ran, text]),
        };
        ValuePicker(anchor, pickerCreate.choices, null, () => undefined, { create });
        const search = frame.querySelector(pickerCreate.selectors.search);
        const type = text =>
        {
            search.value = text;
            search.dispatchEvent(new dom.Event(pickerCreate.inputEvent));
        };
        type(pickerCreate.known);
        assert.equal(frame.querySelector(pickerCreate.selectors.create), null);
        type(pickerCreate.typed);
        click(frame.querySelector(pickerCreate.selectors.create), dom);
        assert.deepEqual(ran, [[pickerCreate.ran, pickerCreate.typed]]);
        assert.equal(frame.querySelector(pickerCreate.selectors.menu), null);
    }
    finally
    {
        delete proto[pickerCreate.props.value];
        delete proto[pickerCreate.props.width];
        delete proto[pickerCreate.props.height];
        restore();
    }
});

const FILTER_VOCABULARY = {
    kindLabels: { deck: 'Decks', card: 'Cards' },
    kindTips: { deck: 'Deck tip.', card: 'Card tip.' },
    classes: ['Mage', 'Classless'],
    classTips: {},
    sorts: [['custom', 'Custom'], ['name', 'Name']],
    sortTips: { custom: 'Own order.', name: 'A to Z.' },
};

test('the filter popover narrows, counts its changes and clears back to the defaults', () =>
{
    const { dom, restore } = installKitDom();
    try
    {
        const filter = {
            shown: new Set(['deck', 'card']),
            defaultShown: ['deck', 'card'],
            order: ['deck', 'card'],
            classes: new Set(FILTER_VOCABULARY.classes),
            sort: 'custom',
            descending: false,
        };
        let refreshes = 0;
        const menu = FilterPopover(filter, { deck: 3, card: 5 }, () => { refreshes++; }, { vocabulary: FILTER_VOCABULARY });
        const kindRows = () => menu.querySelectorAll('.mi[data-key]');
        assert.equal(kindRows()[0].children[2].textContent, 'Decks  ·  3');
        const box = kindRows()[1].querySelector('input');
        box.checked = false;
        box.dispatchEvent(new dom.Event('change'));
        assert.deepEqual([...filter.shown], ['deck']);
        assert.equal(FilterChanges(filter, FILTER_VOCABULARY), 1);
        click(menu.querySelector('.ctl.icon'), dom);
        assert.equal(filter.descending, true);
        assert.equal(FilterChanges(filter, FILTER_VOCABULARY), 2);
        click(menu.querySelector('.link'), dom);
        assert.deepEqual([...filter.shown].sort(), ['card', 'deck']);
        assert.equal(filter.descending, false);
        assert.equal(FilterChanges(filter, FILTER_VOCABULARY), 0);
        assert.equal(refreshes, 3);
    }
    finally
    {
        restore();
    }
});

test('toasts stack newest first under the topbar, keep four, and hide on a timer', t =>
{
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { dom, restore } = installKitDom();
    try
    {
        const frame = document.createElement('div');
        frame.id = 'frame';
        const topbar = document.createElement('div');
        topbar.className = 'topbar';
        topbar.offsetHeight = 40;
        frame.append(topbar);
        document.body.append(frame);
        const ran = [];
        for (const name of ['one', 'two', 'three', 'four', 'five'])
        {
            WorkspaceToast(name);
        }
        const stack = frame.querySelector('.toast-stack');
        const texts = () => stack.children.map(item => item.children[0].textContent);
        assert.deepEqual(texts(), ['five', 'four', 'three', 'two']);
        assert.equal(stack.style.top, '48px');
        WorkspaceToast('undo me', { label: 'Undo', run: () => ran.push('undo') });
        assert.equal(texts()[0], 'undo me');
        assert.equal(stack.children.length, 4);
        click(stack.children[0].querySelector('.primary'), dom);
        assert.deepEqual(ran, ['undo']);
        assert.equal(texts()[0], 'five');
        t.mock.timers.tick(4200);
        assert.equal(stack.children.length, 0);
        ConfigureKit({ toastsEnabled: false });
        WorkspaceToast('muted');
        assert.equal(stack.children.length, 0);
    }
    finally
    {
        ConfigureKit({ toastsEnabled: true });
        restore();
    }
});

test('the Studio toast draws in the workspace stack while the workspace frame is on the page', t =>
{
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { dom, restore } = installKitDom();
    try
    {
        const frame = document.createElement('div');
        frame.id = 'frame';
        document.body.append(frame);
        const ran = [];
        StudioToast('saved', { actionLabel: 'Undo', onAction: () => ran.push('undo') });
        const item = frame.querySelector('.toast-stack').children[0];
        assert.equal(item.children[0].textContent, 'saved');
        assert.equal(document.getElementById('studio-toast'), null);
        click(item.querySelector('.primary'), dom);
        assert.deepEqual(ran, ['undo']);
        StudioToast('again');
        ClearToasts();
        assert.equal(frame.querySelector('.toast-stack').children.length, 0);

        StudioToast('something broke', { tone: 'error', durationMs: 0 });
        const errToast = frame.querySelector('.toast-stack').children[0];
        assert.equal(errToast.getAttribute('role'), 'alert');
        assert.ok(errToast.classList.contains('is-error'));
        assert.ok(errToast.querySelector('.toast-copy'), 'error toast includes a Copy button');
        ClearToasts();
    }
    finally
    {
        restore();
    }
});

function dialogFrame()
{
    const frame = document.createElement('div');
    frame.id = 'frame';
    document.body.append(frame);
    return frame;
}

test('Modal resolves the typed text, the checked choices, or the cancel value', async () =>
{
    const { dom, restore } = installKitDom();
    try
    {
        const frame = dialogFrame();
        const named = Modal({ title: 'Name', input: 'abc', confirm: 'Go' });
        const field = frame.querySelector('.modal input');
        assert.equal(frame.querySelector('.modal h3').textContent, 'Name');
        assert.equal(frame.querySelector('.primary').textContent, 'Go');
        field.value = '  xyz ';
        click(frame.querySelector('.primary'), dom);
        assert.equal(await named, 'xyz');
        assert.equal(frame.querySelector('.modal-backdrop'), null);

        const picked = Modal({ title: 'Pick', choices: ['a', 'b'] });
        frame.querySelectorAll('.modal .mi input')[1].checked = false;
        click(frame.querySelector('.primary'), dom);
        assert.deepEqual(await picked, ['a']);

        const cancelled = Modal({ title: 'Sure?', danger: true });
        assert.ok(frame.querySelector('.primary').classList.contains('danger'));
        click(frame.querySelector('.modal-buttons button'), dom);
        assert.equal(await cancelled, null);

        const escaped = Modal({ title: 'Esc', cancelValue: 'never' });
        dom.pressKey('Escape');
        assert.equal(await escaped, null);
        assert.equal(frame.querySelector('.modal-backdrop'), null);
    }
    finally
    {
        restore();
    }
});

test('FormModal resolves each row by its key and skips section heads', async () =>
{
    const { dom, restore } = installKitDom();
    try
    {
        const frame = dialogFrame();
        const form = FormModal({
            title: 'Form',
            rows: [
                { type: 'head', label: 'Section' },
                { key: 'name', label: 'Name', type: 'text', value: 'x' },
                { key: 'on', label: 'On', type: 'check', value: true },
            ],
        });
        assert.equal(frame.querySelector('.section-label').textContent, 'Section');
        assert.ok(frame.querySelector('.modal').classList.contains('form-modal'));
        click(frame.querySelector('.primary'), dom);
        assert.deepEqual(await form, { name: 'x', on: true });
    }
    finally
    {
        restore();
    }
});

test('closing a menu with the focus inside returns it to the control that opened it', () =>
{
    const { restore } = installKitDom();
    const proto = Object.getPrototypeOf(document.createElement('div'));
    proto.focus = function focus()
    {
        document.activeElement = this;
    };
    try
    {
        const frame = document.createElement('div');
        frame.id = 'frame';
        frame.box = HOST_BOX;
        document.body.append(frame);
        const anchor = MarkFocusKey(document.createElement('button'), 'key-1');
        Object.defineProperty(anchor, 'isConnected', { value: true });
        anchor.box = { top: 100, bottom: 120, left: 50, right: 90 };
        frame.append(anchor);
        ShowMenu(anchor, [{ label: 'One', run: () => undefined }]);
        AnchorMenu(anchor);
        const [entry] = frame.querySelectorAll('.menu .mi');
        entry.focus();
        CloseMenu();
        assert.equal(document.activeElement, anchor);
    }
    finally
    {
        delete proto.focus;
        restore();
    }
});

test('Tab stays inside a dialog, and Enter in a form text row confirms it', async () =>
{
    const { dom, restore } = installKitDom();
    const proto = Object.getPrototypeOf(document.createElement('div'));
    proto.focus = function focus()
    {
        document.activeElement = this;
    };
    try
    {
        const frame = dialogFrame();
        const form = FormModal({
            title: 'Form',
            rows: [{ key: 'name', label: 'Name', type: 'text', value: 'x' }],
        });
        const [field] = frame.querySelectorAll('.modal input');
        const [cancel, confirm] = frame.querySelectorAll('.modal-buttons button');
        confirm.focus();
        const forward = dom.pressKey('Tab');
        assert.equal(forward.defaultPrevented, true);
        assert.equal(document.activeElement, field);
        dom.pressKey('Tab', { shiftKey: true });
        assert.equal(document.activeElement, confirm);
        cancel.focus();
        dom.pressKey('Enter');
        assert.equal(frame.querySelector('.modal-backdrop') === null, false);
        field.focus();
        dom.pressKey('Enter');
        assert.deepEqual(await form, { name: 'x' });
    }
    finally
    {
        delete proto.focus;
        restore();
    }
});

const WORKSPACE_DIRECTORY = fileURLToPath(
    new URL('../tools/score-studio/studio/workspace', import.meta.url),
);
const KIT_TEXT_FILE = fileURLToPath(
    new URL('../tools/score-studio/studioText/workspaceKit.json', import.meta.url),
);

function filesUnder(directory)
{
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
    {
        const path = join(directory, entry.name);
        return entry.isDirectory()
            ? filesUnder(path)
            : [path];
    });
}

test('no workspace file carries the mockup "(mock)" fallback', () =>
{
    const files = [...filesUnder(WORKSPACE_DIRECTORY), KIT_TEXT_FILE];
    assert.ok(files.length > 10);
    const offenders = files.filter(file => readFileSync(file, 'utf8').includes('(mock)'));
    assert.deepEqual(offenders, []);
});

test('reorderSubset moves one key among the shown ones and leaves the hidden ones in place', () =>
{
    const rows = ['a', 'b', 'c', 'd', 'e'].map(name => ({ name }));
    const keyOf = row => row.name;
    ReorderSubset(rows, keyOf, ['a', 'c', 'e'], 0, 2);
    assert.deepEqual(rows.map(keyOf), ['c', 'b', 'e', 'd', 'a']);
    ReorderSubset(rows, keyOf, ['c', 'e', 'a'], 2, 0);
    assert.deepEqual(rows.map(keyOf), ['a', 'b', 'c', 'd', 'e']);
    ReorderSubset(rows, keyOf, ['b', 'd'], 1, 0);
    assert.deepEqual(rows.map(keyOf), ['a', 'd', 'c', 'b', 'e']);
});

function boxNode(box)
{
    return { getBoundingClientRect: () => box };
}

test('the drop slot and landing line follow a column and wrapped rows', () =>
{
    const column = [0, 40, 80].map(top => boxNode({ top, bottom: top + 30, height: 30, left: 10, right: 110, width: 100 }));
    assert.equal(DropSlot(column, 'y', 0, 10), 0);
    assert.equal(DropSlot(column, 'y', 0, 60), 2);
    assert.equal(DropSlot(column, 'y', 0, 500), 3);
    const boxes = column.map(node => node.getBoundingClientRect());
    assert.deepEqual(DropLineBox(boxes, 0, 'y'), { left: 10, width: 100, top: -3, height: 3 });
    assert.deepEqual(DropLineBox(boxes, 3, 'y'), { left: 10, width: 100, top: 111, height: 3 });
    const wrapped = [0, 60, 0, 60].map((left, index) => boxNode({
        top: index < 2 ? 0 : 50,
        bottom: index < 2 ? 40 : 90,
        height: 40,
        left,
        right: left + 50,
        width: 50,
    }));
    assert.equal(DropSlot(wrapped, 'x', 70, 20), 1);
    assert.equal(DropSlot(wrapped, 'x', 5, 70), 2);
    assert.equal(DropSlot(wrapped, 'x', 500, 20), 2);
    assert.equal(DropSlot(wrapped, 'x', 5, 300), 4);
    const wrappedBoxes = wrapped.map(node => node.getBoundingClientRect());
    assert.deepEqual(DropLineBox(wrappedBoxes, 4, 'x'), { left: 114, width: 3, top: 50, height: 40 });
});

test('a menu entry with no action is a disabled item with the not-wired tip', () =>
{
    const { dom, restore } = installKitDom();
    const proto = Object.getPrototypeOf(document.createElement('div'));
    Object.defineProperty(proto, 'offsetWidth', { value: MENU_SIZE.width, configurable: true });
    Object.defineProperty(proto, 'offsetHeight', { value: MENU_SIZE.height, configurable: true });
    try
    {
        const frame = document.createElement('div');
        frame.id = 'frame';
        frame.box = HOST_BOX;
        document.body.append(frame);
        const anchor = document.createElement('button');
        anchor.box = { top: 100, bottom: 120, left: 50, right: 90 };
        frame.append(anchor);
        const ran = [];
        ShowMenu(anchor, [
            { label: 'Open', run: () => ran.push('open') },
            { label: 'Later' },
            '-',
            { head: 'Group' },
        ]);
        const menuNode = frame.querySelector('.menu');
        const [open, later] = menuNode.querySelectorAll('.mi');
        assert.equal(menuNode.children.length, 4);
        assert.equal(later.getAttribute('aria-disabled'), 'true');
        assert.equal(later.title, StudioText('workspace.notWired'));
        assert.equal(open.hasAttribute('aria-disabled'), false);
        click(later, dom);
        assert.equal(frame.querySelector('.menu'), menuNode);
        click(open, dom);
        assert.deepEqual(ran, ['open']);
        assert.equal(frame.querySelector('.menu'), null);
    }
    finally
    {
        delete proto.offsetWidth;
        delete proto.offsetHeight;
        restore();
    }
});


test('a menu is hosted in the open dialog its anchor sits in, else in the frame', () =>
{
    const dialog = { id: 'dialog' };
    const frame = { id: 'frame' };
    ConfigureKit({ frame });
    const inDialog = {
        closest: selector => (selector === kitConfig.menu.dialogSelector ? dialog : null),
    };
    const outside = { closest: () => null };
    assert.equal(MenuHost(inDialog), dialog);
    assert.equal(MenuHost(outside), frame);
    assert.equal(MenuHost({}), frame, 'an anchor with no closest falls back to the frame');
});
