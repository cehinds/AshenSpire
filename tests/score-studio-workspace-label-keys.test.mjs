// A label's key (and so its code and saved parent) comes from the element's own words: a check
// glyph, a shortcut hint or text past the name cut-off do not change it. A small stand-in for
// the DOM is enough, since the readers touch only a few members.
import test from 'node:test';
import assert from 'node:assert/strict';
import rules from '../tools/score-studio/studio/workspace/config/labelRules.json' with { type: 'json' };
import { AssignCodes } from '../tools/score-studio/studio/workspace/debug/labels/labelCodes.js';
import {
    ReadKey,
    ReadName,
} from '../tools/score-studio/studio/workspace/debug/labels/labelResolvers.js';

const MENU_ROW_RULE = rules.sources.find((source) => source.id === 'menuRow');
const OWNER_KEY = 'openmenu/Debug';
const LABEL = 'Show labels';
const DECORATION_CLASSES = rules.scan.decorationSelector.split(',').map((text) => text.trim());

function fakeNode(className, text, children = [])
{
    const node = {
        className,
        own: text,
        children,
        parentElement: null,
        dataset: {},
        get textContent()
        {
            return node.own + node.children.map((child) => child.textContent).join('');
        },
        cloneNode: () => fakeNode(
            className,
            text,
            node.children.map((child) => child.cloneNode()),
        ),
        querySelectorAll: (selector) =>
        {
            const wanted = selector.split(',').map((part) => part.trim());
            return node.children
                .filter((child) => wanted.includes(`.${child.className}`))
                .map((child) => ({
                    remove: () =>
                    {
                        node.children = node.children.filter((other) => other !== child);
                    },
                }));
        },
    };
    children.forEach((child) =>
    {
        child.parentElement = node;
    });
    return node;
}

function menuRow({ glyph, label, hint })
{
    const parts = [
        fakeNode('ic', glyph),
        fakeNode('', label),
    ];
    if (hint)
    {
        parts.push(fakeNode('hint', hint));
    }
    const row = fakeNode('mi', '', parts);
    const owner = fakeNode('menu', '', [row]);
    return {
        row,
        owner,
    };
}

function keyOf({ row, owner })
{
    const context = { keyOf: new Map([[owner, OWNER_KEY]]) };
    return ReadKey(row, MENU_ROW_RULE.keyParts, context);
}

test('decoration classes come from config', () =>
{
    assert.ok(DECORATION_CLASSES.includes('.ic'));
    assert.ok(DECORATION_CLASSES.includes('.hint'));
});

test('toggling the check glyph and adding a shortcut hint keep the key and the code', () =>
{
    const unchecked = keyOf(menuRow({
        glyph: '☐',
        label: LABEL,
    }));
    const checked = keyOf(menuRow({
        glyph: '☑',
        label: LABEL,
    }));
    const hinted = keyOf(menuRow({
        glyph: '☑',
        label: LABEL,
        hint: 'Ctrl+L',
    }));
    assert.equal(unchecked, `${OWNER_KEY}/${LABEL}`);
    assert.equal(checked, unchecked);
    assert.equal(hinted, unchecked);
    const codeOf = (key) => AssignCodes([{
        key,
        parentKey: null,
    }]).get(key);
    assert.equal(codeOf(checked), codeOf(unchecked));
    assert.equal(codeOf(hinted), codeOf(unchecked));
});

test('a long label is cut in its name but never in its key', () =>
{
    const long = 'A row label that runs well past the forty character name limit';
    const made = menuRow({
        glyph: '☐',
        label: long,
    });
    const context = {
        keyOf: new Map([[made.owner, OWNER_KEY]]),
    };
    assert.ok(long.length > rules.scan.nameMaxChars);
    assert.equal(ReadKey(made.row, MENU_ROW_RULE.keyParts, context), `${OWNER_KEY}/${long}`);
    const name = ReadName(made.row, MENU_ROW_RULE.nameParts, context);
    assert.equal(name.length, rules.scan.nameMaxChars);
});

test('collision order is the same whatever the locale: plain code units', () =>
{
    const nodes = ['b', 'B', 'a', 'A', 'é', 'e'].map((key) => ({
        key,
        parentKey: null,
    }));
    const forward = Object.fromEntries(AssignCodes(nodes));
    const backward = Object.fromEntries(AssignCodes([...nodes].reverse()));
    assert.deepEqual(forward, backward);
});
