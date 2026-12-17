// The shared dock-panel header fit: whole parts hide from the end of a priority list, actions
// move to the menu, data parts go to the tooltip, and nothing is ever squashed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import cases from './fixtures/panel-header-collapse.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/config/headerCollapse.json' with { type: 'json' };
import {
    FitHeader,
    HiddenActionRows,
    HiddenDataTexts,
} from '../tools/score-studio/studio/workspace/kit/headerCollapse.js';

const { titles, widths, kinds, room, expectShown, headerId, keys, hidden } = cases;
const PART_KEY = keys.part;
const KIND_KEY = keys.kind;

function fakePart(id)
{
    const hidden = new Set();
    return {
        dataset: {
            [PART_KEY]: id,
            [KIND_KEY]: kinds[id],
        },
        hidden: false,
        title: id,
        textContent: id,
        scrollWidth: widths[id],
        clientWidth: widths[id],
        classList: {
            add: (name) => hidden.add(name),
            remove: (name) => hidden.delete(name),
            contains: (name) => hidden.has(name),
        },
        isShown: () => !hidden.has(config.collapsedClass),
        getClientRects: () => [{}],
        getBoundingClientRect: () => ({ right: 0 }),
        click: () => {},
    };
}

function fakeHead(available)
{
    const parts = Object.keys(widths).map(fakePart);
    const head = {
        parts,
        querySelectorAll: () => parts,
        getBoundingClientRect: () => ({ right: 0 }),
    };
    const used = () => parts
        .filter((part) => part.isShown())
        .reduce((total, part) => total + widths[part.dataset[PART_KEY]], 0);
    Object.defineProperty(head, keys.scrollWidth, { get: used });
    Object.defineProperty(head, keys.clientWidth, { get: () => available });
    return head;
}

function shown(head)
{
    return head.parts.filter((part) => part.isShown()).map((part) => part.dataset[PART_KEY]);
}

test(titles.hidesFromTheEnd, () =>
{
    Object.entries(room).forEach(([name, available]) =>
    {
        const head = fakeHead(available);
        FitHeader(head, headerId);
        assert.deepEqual(
            shown(head).sort(),
            [...expectShown[name]].sort(),
            name,
        );
    });
});

test(titles.actionsToMenu, () =>
{
    const head = fakeHead(room.tight);
    FitHeader(head, headerId);
    const rows = HiddenActionRows(head).map((row) => row.label);
    hidden.actions.forEach((label) => assert.ok(rows.includes(label), label));
    assert.deepEqual(HiddenDataTexts(head), hidden.data);
});

test(titles.neverHidden, () =>
{
    const head = fakeHead(0);
    FitHeader(head, headerId);
    config.headers[headerId].neverHide.forEach((id) =>
    {
        assert.ok(shown(head).includes(id), id);
    });
});

test(titles.configs, () =>
{
    Object.values(config.headers).forEach((header) =>
    {
        assert.equal(new Set(header.priority).size, header.priority.length);
        assert.equal(header.priority[0], config.menu.id);
        header.neverHide.forEach((id) => assert.ok(header.priority.includes(id), id));
    });
});
