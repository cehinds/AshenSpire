import fixture from './fixtures/friendly-target-canvas.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import { rewardDom, installDom } from './helpers/dom.mjs';
import {
    renderTargetSilhouette,
    clearTargetSilhouettes,
} from '../src/ui/components/friendlyTargets.js';
import { stageFor, registerStage } from '../src/ui/services/PoseAnimator.js';
import { playerPlacementRules as rules } from '../src/content/generated/playerPlacementRules.js';

test(fixture.title, () =>
{
    const dom = rewardDom();
    dom.document.documentElement = dom.document.createElement(fixture.div);
    dom.document.documentElement.dataset.effects = fixture.effectsOn;
    const restore = installDom(dom);
    const prototype = Object.getPrototypeOf(dom.document.body);
    prototype.insertBefore = function(child, before)
    {
        if (!before)
        {
            return this.appendChild(child);
        }
        child.parentNode = this;
        this.children.splice(this.children.indexOf(before), 0, child);
        return child;
    };
    Object.defineProperty(prototype, fixture.firstChild, {
        get()
        {
            return this.children[0] || null;
        },
    });
    const cloneNode = prototype.cloneNode;
    prototype.cloneNode = function(deep)
    {
        const clone = cloneNode.call(this, deep);
        Object.assign(clone.style, this.style);
        if (this.tagName === fixture.canvasUpper)
        {
            clone.getContext = () => ({
                drawImage: source =>
                {
                    clone.pixels = [...source.pixels];
                },
            });
        }
        return clone;
    };
    try
    {
        const combatant = dom.document.createElement(fixture.div);
        combatant.className = fixture.combatant;
        const sprite = dom.document.createElement(fixture.div);
        sprite.className = fixture.sprite;
        const stage = dom.document.createElement(fixture.div);
        stage.className = fixture.stage;
        const registered = { el: stage };
        registerStage(stage, registered);
        const canvas = dom.document.createElement(fixture.canvas);
        [canvas.width, canvas.height] = fixture.initialSize;
        canvas.pixels = fixture.initialPixels;
        canvas.style.left = fixture.initialLeft;
        stage.append(canvas);
        sprite.append(stage);
        combatant.append(sprite);
        dom.document.body.append(combatant);
        assert.equal(renderTargetSilhouette(combatant, fixture.self), true);
        assert.equal(stageFor(sprite), registered);
        let copied = sprite.querySelector(fixture.selector).querySelector(fixture.canvas);
        assert.deepEqual(copied.pixels, fixture.initialPixels);
        assert.equal(copied.style.left, fixture.initialLeft);
        canvas.pixels = fixture.nextPixels;
        canvas.style.left = fixture.nextLeft;
        stage.dispatchEvent(new dom.CustomEvent(rules.stagePaintEvent));
        copied = sprite.querySelector(fixture.selector).querySelector(fixture.canvas);
        assert.deepEqual(copied.pixels, fixture.nextPixels);
        assert.equal(copied.style.left, fixture.nextLeft);
        assert.equal(stage.listeners.get(rules.stagePaintEvent).length, 1);
        renderTargetSilhouette(combatant, fixture.self);
        assert.equal(stage.listeners.get(rules.stagePaintEvent).length, 1);
        clearTargetSilhouettes(combatant);
        assert.equal(stage.listeners.get(rules.stagePaintEvent).length, 0);
        assert.equal(stage.listeners.get(rules.stageDisposeEvent).length, 0);
        assert.equal(sprite.querySelector(fixture.selector), null);
        dom.document.documentElement.dataset.effects = fixture.effectsOff;
        renderTargetSilhouette(combatant, fixture.self);
        assert.equal(
            sprite.querySelector(fixture.selector).classList.contains(fixture.outline),
            true,
        );
        assert.equal(stage.listeners.get(rules.stagePaintEvent).length, 0);
    }
    finally
    {
        restore();
    }
});
