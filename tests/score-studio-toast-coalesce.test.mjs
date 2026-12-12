// Edits to one field inside the window update one toast. Values are in the fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/score-studio-toast-coalesce.json' with { type: 'json' };
import kit from '../tools/score-studio/studio/workspace/config/kit.json' with { type: 'json' };
import {
    UpdateCoalescedToast,
} from '../tools/score-studio/studio/workspace/kit/toastCoalesce.js';

const { testNames } = cases;
const { toast } = kit;
const START = 1;

function fakeToast(key, text, shownAt)
{
    return {
        dataset: {
            [toast.coalesceKeyData]: key,
            [toast.shownAtData]: String(shownAt),
        },
        firstElementChild: { textContent: text },
        restarts: 0,
        restartHide()
        {
            this.restarts += 1;
        },
    };
}

test(testNames.coalesces, () =>
{
    const first = fakeToast(cases.key, cases.firstText, START);
    const stack = { children: [first] };
    const merged = UpdateCoalescedToast(stack, cases.secondText, cases.key, toast, START + 1);
    assert.equal(merged, true);
    assert.equal(first.firstElementChild.textContent, cases.secondText);
    assert.equal(first.restarts, 1);
});

test(testNames.otherKeys, () =>
{
    const stack = { children: [fakeToast(cases.key, cases.firstText, START)] };
    assert.equal(
        UpdateCoalescedToast(stack, cases.otherText, cases.otherKey, toast, START + 1),
        false,
    );
});

test(testNames.afterWindow, () =>
{
    const stack = { children: [fakeToast(cases.key, cases.firstText, START)] };
    const late = START + toast.coalesceMs + 1;
    assert.equal(UpdateCoalescedToast(stack, cases.secondText, cases.key, toast, late), false);
});
