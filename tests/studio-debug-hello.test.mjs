import test from 'node:test';
import assert from 'node:assert/strict';
import { ApplyHello } from '../src/dev/studioDebugHello.js';

const INTERVAL = 5;
const BADGE = 'Paused at a breakpoint';

function startedView()
{
    const view = {
        badgeText: '',
        checkpointEvery: 0,
    };
    ApplyHello(view, {
        badgeText: '',
        checkpointEvery: INTERVAL,
    });
    return view;
}

test('a badge-only hello keeps the checkpoint interval the first hello set', () =>
{
    const view = startedView();
    ApplyHello(view, { badgeText: BADGE });
    assert.equal(view.checkpointEvery, INTERVAL);
    assert.equal(view.badgeText, BADGE);
});

test('a checkpoint-only hello keeps the badge', () =>
{
    const view = startedView();
    ApplyHello(view, { badgeText: BADGE });
    ApplyHello(view, { checkpointEvery: 0 });
    assert.equal(view.badgeText, BADGE);
    assert.equal(view.checkpointEvery, 0);
});

test('an empty hello changes nothing', () =>
{
    const view = startedView();
    ApplyHello(view, null);
    ApplyHello(view, {});
    assert.equal(view.checkpointEvery, INTERVAL);
});
