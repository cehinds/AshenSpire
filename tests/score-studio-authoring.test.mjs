import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/studioLocationGlobal.mjs';
import './helpers/studioStorageGlobal.mjs';
import { withKitDom } from './helpers/dom.mjs';
import art from './fixtures/card-art-studio-actions.json' with { type: 'json' };
import cases from './fixtures/score-studio-authoring.json' with { type: 'json' };
import finder from '../tools/score-studio/studio/workspace/menus/toolFinder.json' with { type: 'json' };
import preview from '../tools/score-studio/studio/workspace/config/cardPreview.json' with { type: 'json' };
import parts from '../tools/score-studio/studio/faceSelection.json' with { type: 'json' };
import { illustratedCardHtml } from '../src/ui/components/illustratedCard.js';
import { CollectTools, FindTools } from '../tools/score-studio/studio/workspace/menus/toolIndex.js';

function build(entry)
{
    if (entry.section === cases.layoutsSection)
    {
        return [
            { head: cases.layoutsHeading },
            { toolId: cases.layoutId, label: cases.layoutName, run: () => true },
        ];
    }
    return entry.command === cases.disabled
        ? [{ label: entry.command, stateTip: cases.reason }]
        : [{ label: entry.command, run: () => true }];
}

const tools = CollectTools(cases.menus, build, (text) => text);
const label = (row) => row.label;

test(cases.lookup, () =>
{
    assert.deepEqual(tools.map(label), cases.tools);
    const results = FindTools(tools, cases.query, new Set());
    const [preview] = cases.tools;
    assert.deepEqual(results.map(label), [preview]);
    const disabled = tools.find((tool) => tool.label === cases.disabled);
    assert.equal(disabled.stateTip, cases.reason);
    assert.equal(disabled.run, undefined);
});

test(cases.filtering, () =>
{
    const pins = new Set([cases.layoutKey]);
    const scope = filter => FindTools(tools, cases.empty, pins, filter).map(label);
    assert.deepEqual(scope(finder.filters.pinned), [cases.layoutName]);
    assert.deepEqual(scope(finder.filters.available), cases.enabled);
    assert.deepEqual(scope(cases.menu), [cases.layoutName]);
    assert.deepEqual(FindTools(tools, cases.query, pins, cases.menu), []);
});

test(cases.layouts, () =>
{
    const results = FindTools(tools, cases.empty, new Set([cases.layoutKey]));
    assert.deepEqual(results.map(label), cases.pinned);
});

function badge(componentOverrides)
{
    const html = illustratedCardHtml(cases.model, { ...cases.render, componentOverrides });
    const [, tail] = html.split(cases.badge);
    const [tag] = tail.split(cases.end);
    return tag;
}

function numberAfter(tag, token)
{
    const [, value] = tag.split(token);
    return Number.parseFloat(value);
}

test(cases.transform, () =>
{
    const part = parts.parts.find((item) => item.id === cases.part);
    const initial = badge();
    const moved = badge({ [part.componentId]: cases.patch });
    for (const [token, amount] of [
        [cases.left, cases.patch.x],
        [cases.top, cases.patch.y],
        [cases.inset, cases.patch.y],
    ])
    {
        const delta = numberAfter(moved, token) - numberAfter(initial, token);
        assert.ok(Math.abs(delta - amount) < cases.epsilon);
    }
    assert.ok(moved.includes(cases.scale));
    assert.equal(badge(), initial);
});

function withCardEditor(run)
{
    return withKitDom(({ document }) =>
    {
        document.getElementById = () => document.createElement(cases.control);
        return run();
    });
}

test(cases.gestures, async (context) =>
{
    context.mock.timers.enable({ apis: cases.timers });
    await import('../tools/score-studio/studio/cardEdit.js');
    const { state } = await import('../tools/score-studio/studio/studioState.js');
    const { ComponentDriver, ComponentValues, ResetComponent } =
        await import('../tools/score-studio/studio/faceHandles/componentDriver.js');
    const card = structuredClone(art.testCard);
    state.cards = [card];
    state.selectedCardId = card.id;
    const element = { closest: () => ({ getBoundingClientRect: () => cases.geometry }) };
    for (const part of parts.parts.filter((item) => item.componentId))
    {
        const entry = { partId: part.id, faceKey: preview.faceKeyPrefix + card.id };
        const other = { ...entry, faceKey: preview.faceKeyPrefix + art.targetCard.id };
        assert.equal(ComponentDriver.Handles(other), false);
        const id = part.componentId;
        const initial = ComponentValues(id);
        const before = state.undoStack.length;
        assert.ok(ComponentDriver.Handles(entry));
        const move = await ComponentDriver.Begin(entry, element);
        withCardEditor(() => move.Move(cases.motion));
        assert.deepEqual(ComponentValues(id), cases.expectedOffset);
        const scale = await ComponentDriver.Begin(entry, element);
        withCardEditor(() =>
        {
            scale.Scale(cases.patch.scale);
            ResetComponent(id, cases.positionGroup);
            assert.deepEqual(ComponentValues(id), { ...initial, scale: cases.patch.scale });
            ResetComponent(id, cases.scaleGroup);
        });
        assert.deepEqual(ComponentValues(id), initial);
        assert.equal(state.undoStack.length - before, cases.steps);
    }
});
