import test from 'node:test';
import assert from 'node:assert/strict';
import { playTimeline, setAnimSpeed } from '../src/ui/fx.js';
import { registerStage } from '../src/ui/services/PoseAnimator.js';
import { withKitDom } from './helpers/dom.mjs';
import { haptic } from '../src/ui/haptics.js';
import { setCombatPacing } from '../src/ui/animationPace.js';
import { ReactionEvent, ResolveReaction } from '../src/model/hitReaction.js';
import { HIT_REACTION_CATALOG } from '../src/content/hitReactions.js';
import cases from './fixtures/hit-particles-phase.json' with { type: 'json' };

setCombatPacing({ combatSpeed: cases.combatSpeed });

function firstSeen(t)
{
    const seen = {
        particles: cases.never,
        number: cases.never,
    };
    t.mock.timers.enable({ apis: cases.mockedApis, now: cases.clock });
    t.mock.method(globalThis.performance, cases.clockMethod, () => Date.now());
    withKitDom((dom) =>
    {
        const make = () => dom.document.createElement(cases.tag);
        const [actor, target, layer, combatEl] = [make(), make(), make(), make()];
        actor.className = target.className = cases.figureClass;
        const oldSink = haptic.sink;
        haptic.sink = () => {};
        registerStage(target, { play: () => true, hold() {}, settle() {} });
        const reaction = ResolveReaction(
            ReactionEvent({
                event: cases.event,
                side: cases.side,
                hp: cases.hp,
            }),
            cases.rules,
            HIT_REACTION_CATALOG,
        );
        const context = {
            layer,
            combatEl,
            anchorFor: (id) => (id === cases.actorId ? actor : target),
            animateActor: () => ({
                impactMs: cases.impactMs,
                totalMs: cases.totalMs,
                hold() {},
                cancel() {},
            }),
            onFlush() {},
            onBeatApplied() {},
            maxHpFor: () => cases.maxHp,
            reactionOverride: () => reaction,
        };
        try
        {
            playTimeline(cases.events, context, () => {});
            for (let step = 0; step < cases.steps; step++)
            {
                t.mock.timers.tick(cases.stepMs);
                if (seen.particles === cases.never && layer.querySelector(cases.particleSelector))
                {
                    seen.particles = step;
                }
                if (seen.number === cases.never && layer.querySelector(cases.numberSelector))
                {
                    seen.number = step;
                }
            }
        }
        finally
        {
            haptic.sink = oldSink;
            setAnimSpeed(cases.speed);
        }
    });
    t.mock.timers.reset();
    return seen;
}

test(cases.title, (t) =>
{
    const seen = firstSeen(t);
    assert.ok(seen.particles > cases.never && seen.number > cases.never, cases.message);
    assert.ok(seen.particles < seen.number, cases.orderMessage);
});
