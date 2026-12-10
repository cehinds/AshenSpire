// A pane redrawn in place keeps its scroll and focus. Elements here are plain stand-ins.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/score-studio-redraw-keep.json' with { type: 'json' };
import {
    CaptureRedrawState,
    RestoreRedrawState,
} from '../tools/score-studio/studio/workspace/panels/panelsRedrawKeep.js';

const { testNames } = cases;

function element(children = [])
{
    const node = {
        children,
        parentElement: null,
        scrollTop: 0,
        scrollLeft: 0,
        focused: false,
        selection: null,
        selectionStart: cases.selectionStart,
        selectionEnd: cases.selectionEnd,
        focus()
        {
            node.focused = true;
        },
        setSelectionRange(start, end)
        {
            node.selection = [start, end];
        },
    };
    children.forEach((child) =>
    {
        child.parentElement = node;
    });
    return node;
}

function pane()
{
    const button = element();
    const body = element([button]);
    const root = element([element(), body]);
    return {
        root,
        body,
        button,
    };
}

test(testNames.scroll, () =>
{
    const old = pane();
    old.body.scrollTop = cases.scrollTop;
    old.body.scrollLeft = cases.scrollLeft;
    const kept = CaptureRedrawState(old.root, null);
    const fresh = pane();
    RestoreRedrawState(fresh.root, kept);
    assert.equal(fresh.body.scrollTop, cases.scrollTop);
    assert.equal(fresh.body.scrollLeft, cases.scrollLeft);
});

test(testNames.focus, () =>
{
    const old = pane();
    const kept = CaptureRedrawState(old.root, old.button);
    const fresh = pane();
    RestoreRedrawState(fresh.root, kept);
    assert.equal(fresh.button.focused, true);
    assert.deepEqual(fresh.button.selection, [cases.selectionStart, cases.selectionEnd]);
});

test(testNames.unscrolled, () =>
{
    const old = pane();
    const kept = CaptureRedrawState(old.root, null);
    assert.deepEqual(kept.scrolls, []);
    assert.equal(kept.focus, null);
});

test(testNames.missing, () =>
{
    const old = pane();
    old.body.scrollTop = cases.scrollTop;
    const kept = CaptureRedrawState(old.root, old.button);
    const fresh = element();
    RestoreRedrawState(fresh, kept);
    assert.equal(fresh.scrollTop, 0);
});
