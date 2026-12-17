// A press that starts on a pane head's control never folds the pane. Values are in the fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/score-studio-head-fold.json' with { type: 'json' };
import { BindHeadFold } from '../tools/score-studio/studio/workspace/panels/panelsHeadFold.js';

const { testNames } = cases;

function fakeNode(tag)
{
    return {
        tag,
        closest: (selector) => (selector.split(cases.selectorSeparator).includes(tag)
            ? { tag }
            : null),
    };
}

function boundHead()
{
    const listeners = {};
    const head = {
        addEventListener: (type, handler) =>
        {
            listeners[type] = handler;
        },
    };
    const state = { folds: 0 };
    BindHeadFold(
        head,
        cases.controlSelector,
        () =>
        {
            state.folds += 1;
        },
    );
    return {
        state,
        press: (target) => listeners[cases.pointerDown]({ target }),
        click: (target) => listeners[cases.click]({ target }),
    };
}

test(testNames.bareClick, () =>
{
    const { state, press, click } = boundHead();
    const bare = fakeNode(cases.headTag);
    press(bare);
    click(bare);
    assert.equal(state.folds, 1);
});

test(testNames.controlClick, () =>
{
    const { state, press, click } = boundHead();
    const control = fakeNode(cases.controlTag);
    press(control);
    click(control);
    assert.equal(state.folds, 0);
});

test(testNames.dragSelectEndsOnHead, () =>
{
    const { state, press, click } = boundHead();
    press(fakeNode(cases.controlTag));
    click(fakeNode(cases.headTag));
    assert.equal(state.folds, 0);
});

test(testNames.nextClickFolds, () =>
{
    const { state, press, click } = boundHead();
    press(fakeNode(cases.controlTag));
    click(fakeNode(cases.headTag));
    const bare = fakeNode(cases.headTag);
    press(bare);
    click(bare);
    assert.equal(state.folds, 1);
});
