import test from 'node:test';
import assert from 'node:assert/strict';
import { animateEvents, setAnimSpeed } from '../src/ui/fx.js';
import { registerStage } from '../src/ui/services/PoseAnimator.js';
import { withKitDom } from './helpers/dom.mjs';
import { haptic } from '../src/ui/haptics.js';
import cases from './fixtures/hit-reaction-hold.json' with { type: 'json' };

function wasFrozen(t, holdReaction)
{
    let frozen = false;
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: cases.clock });
    t.mock.method(globalThis.performance, 'now', () => Date.now());
    withKitDom((dom) =>
    {
        const figure = dom.document.createElement('div');
        const layer = dom.document.createElement('div');
        const combatEl = dom.document.createElement('div');
        figure.className = cases.figureClass;
        const oldSink = haptic.sink;
        haptic.sink = () => {};
        registerStage(figure, { play: () => true, hold() {}, settle() {} });
        const context = {
            layer,
            combatEl,
            anchorFor: () => figure,
            maxHpFor: () => cases.maxHp,
            figureAnimations: false,
            reactionOverride: () => cases.reaction,
            holdReaction,
        };
        try
        {
            animateEvents([cases.event], context, () => {});
            for (let step = 0; step < cases.steps; step++)
            {
                t.mock.timers.tick(cases.stepMs);
                frozen ||= figure.classList.contains(cases.heldClass);
            }
        }
        finally
        {
            haptic.sink = oldSink;
            setAnimSpeed('normal');
        }
    });
    t.mock.timers.reset();
    return frozen;
}

test(cases.title, (t) =>
{
    assert.equal(wasFrozen(t, true), true, cases.message);
});

test(cases.titleOff, (t) =>
{
    assert.equal(wasFrozen(t, false), false, cases.offMessage);
});
