import assert from 'node:assert/strict';
import test from 'node:test';
import cases from './fixtures/score-studio-flyout.json' with { type: 'json' };
import { ObserveLayout } from '../tools/score-studio/studio/kit/coalescedRender.js';
import {
    DismissGroup,
    OpenAnchoredSurface,
    SurfaceKinds,
    SurfacePadding,
} from '../tools/score-studio/studio/kit/floatingSurface.js';
import { withKitDom } from './helpers/dom.mjs';
import {
    DefaultLayoutDocument,
    DocumentWithSetting,
    LayoutDefault,
    LayoutDefaultOptions,
    SetDefaultLayoutDocument,
} from '../tools/score-studio/studio/workspace/settings/layoutDefaults.js';
import {
    BindZoneFlyout,
    SetEdgeFlyout,
} from '../tools/score-studio/studio/workspace/panels/panelsEdge.js';
import { GetFlyout } from '../tools/score-studio/studio/workspace/panels/panelsStore.js';

test(cases.defaults, () =>
{
    for (const mode of cases.modes)
    {
        assert.equal(LayoutDefault(mode.name), mode.initial);
        assert.deepEqual(LayoutDefaultOptions(mode.name), [mode.initial, mode.other]);
    }
});

test(cases.choices, () =>
{
    const original = DefaultLayoutDocument();
    try
    {
        for (const mode of cases.modes)
        {
            SetDefaultLayoutDocument(DocumentWithSetting(mode.name, mode.other));
        }
        for (const mode of cases.modes)
        {
            assert.equal(LayoutDefault(mode.name), mode.other);
        }
    }
    finally
    {
        SetDefaultLayoutDocument(original);
    }
});

test(cases.outside, () =>
{
    withKitDom(dom =>
    {
        const host = dom.document.createElement(cases.host);
        dom.document.body.append(host);
        BindZoneFlyout(host, cases.zone);
        SetEdgeFlyout(cases.zone, cases.tab);
        const press = target => dom.document.dispatchEvent({ type: cases.press, target });
        press(host);
        assert.equal(GetFlyout().zone, cases.zone);
        press(dom.document.body);
        assert.equal(GetFlyout().zone, null);
    });
});

test(cases.delay, (context) =>
{
    context.mock.timers.enable({ apis: cases.timers });
    withKitDom(dom =>
    {
        const anchor = dom.document.createElement(cases.host);
        const popup = dom.document.createElement(cases.host);
        const variant = SurfaceKinds.menu;
        let closed = false;
        const group = DismissGroup(variant, () => { closed = true; });
        const unbind = [group.Bind(anchor), group.Bind(popup)];
        anchor.dispatchEvent(new dom.Event(cases.leave));
        popup.dispatchEvent(new dom.Event(cases.enter));
        context.mock.timers.tick(variant.leaveMs);
        assert.equal(closed, false);
        popup.dispatchEvent(new dom.Event(cases.leave));
        context.mock.timers.tick(variant.leaveMs);
        assert.equal(closed, true);
        closed = false;
        popup.dispatchEvent(new dom.Event(cases.leave));
        unbind.forEach((remove) => remove());
        context.mock.timers.tick(variant.leaveMs);
        assert.equal(closed, false);
    });
});

test(cases.editor, (context) =>
{
    context.mock.timers.enable({ apis: cases.timers });
    withKitDom(dom =>
    {
        const anchor = dom.document.createElement(cases.host);
        const editor = dom.document.createElement(cases.host);
        const input = dom.document.createElement(cases.host);
        editor.append(input);
        dom.document.body.append(anchor, editor);
        const close = context.mock.fn();
        const open = () => OpenAnchoredSurface(anchor, editor, { variant: SurfaceKinds.editor, close });
        const press = target => dom.document.dispatchEvent({ type: cases.press, target });
        const release = open();
        input.focus();
        editor.dispatchEvent(new dom.Event(cases.leave));
        context.mock.timers.tick(SurfaceKinds.picker.leaveMs);
        press(input);
        press(anchor);
        assert.equal(close.mock.callCount(), cases.none);
        press(dom.document.body);
        assert.equal(close.mock.callCount(), cases.once);
        assert.equal(dom.document.activeElement, input);
        release();
        press(dom.document.body);
        assert.equal(close.mock.callCount(), cases.once);

        close.mock.resetCalls();
        const stop = open();
        const escape = {
            type: cases.keydown,
            key: cases.escape,
            preventDefault: context.mock.fn(),
            stopImmediatePropagation: context.mock.fn(),
        };
        dom.document.dispatchEvent(escape);
        stop();
        assert.equal(close.mock.callCount(), cases.once);
        assert.equal(escape.preventDefault.mock.callCount(), cases.once);
        assert.equal(escape.stopImmediatePropagation.mock.callCount(), cases.once);
        assert.equal(dom.document.activeElement, anchor);
    });
});

test(cases.padding, () =>
{
    const { viewport, popup, unrelated, margin, notice } = cases;
    const padding = SurfacePadding(viewport, popup, unrelated, margin);
    assert.equal(padding.bottom, margin);
    const reserved = SurfacePadding(viewport, popup, [...unrelated, notice], margin);
    assert.deepEqual(reserved, { ...padding, bottom: cases.inset });
});

test(cases.resize, context =>
{
    const frames = [];
    const element = { isConnected: true };
    const fit = context.mock.fn();
    const disconnect = context.mock.fn();
    let notify;
    const release = ObserveLayout(element, fit, {
        requestAnimationFrame: draw => frames.push(draw),
        ResizeObserver: class
        {
            constructor(callback)
            {
                notify = callback;
                this.disconnect = disconnect;
            }
            observe(target)
            {
                assert.equal(target, element);
            }
        },
    });
    notify();
    notify();
    assert.equal(frames.length, cases.once);
    assert.equal(fit.mock.callCount(), cases.none);
    frames.shift()();
    assert.equal(fit.mock.callCount(), cases.once);
    notify();
    element.isConnected = false;
    frames.shift()();
    element.isConnected = true;
    notify();
    release();
    frames.shift()();
    assert.equal(fit.mock.callCount(), cases.once);
    assert.equal(disconnect.mock.callCount(), cases.once);
});
