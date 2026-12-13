import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/studioLocationGlobal.mjs';
import './helpers/studioStorageGlobal.mjs';
import { withKitDom } from './helpers/dom.mjs';
import { contentBundle } from '../tools/score-studio/engineAdapter.js';
import { DomAttr, DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';
import { BuildRuleLab } from '../tools/score-studio/studio/workspace/ruleLab.js';
import { ReplayRules, RunRules } from '../tools/score-studio/studio/workspace/ruleSimulation.js';
import {
    Advance,
    DebugState,
    ReadWatches,
    ResetRun,
} from '../tools/score-studio/studio/workspace/rules/debugger.js';
import {
    Example,
    FormulaRules,
    FormulaSlots,
    Suggestions,
} from '../tools/score-studio/studio/workspace/rules/expressions.js';
import { InsertCopy } from '../tools/score-studio/studio/workspace/rules/library.js';
import config from '../tools/score-studio/studio/workspace/rules/debug.json' with { type: 'json' };
import lab from '../tools/score-studio/studio/workspace/ruleLab.json' with { type: 'json' };
import author from '../tools/score-studio/studio/workspace/authoring.json' with { type: 'json' };
import cases from './fixtures/score-studio-world-lab.json' with { type: 'json' };
import fixture from './fixtures/score-studio-rule-debugger.json' with { type: 'json' };

const settings = {
    ...fixture.scenario,
    enemy: contentBundle.enemies[0].id,
    event: cases.rule.on,
};
const sample = () => ({ ...cases.card, triggers: [structuredClone(cases.rule)] });
const { words } = config;

test(fixture.breakpoint, () =>
{
    const state = DebugState();
    const card = sample();
    state.breaks.add(1);
    const first = Advance(state, { card, settings });
    assert.equal(state.frames.length, 1);
    assert.equal(state.pause, 1);
    assert.equal(first.result.steps.length, 1);
    assert.equal(state.session.done(), false);
    assert.equal(state.frames[0].before[1].value, 0);
    assert.equal(ReadWatches(state)[1].value, cases.rule.do[0].amount);
    assert.ok(ReplayRules(first).matches);
    card.triggers[0].do[0].amount++;
    const end = Advance(state, { card, settings });
    assert.equal(state.pause, null);
    assert.equal(end.result.steps.length, settings.times);
    assert.deepEqual(end.result, RunRules(sample(), settings));
    assert.ok(ReplayRules(first).matches);
    assert.equal(state.history.length, 1);
    assert.equal(state.frames[1].step.decisions[0].reason, lab.words.turnLimit);
    assert.ok(state.frames.every(frame => frame.elapsed >= 0));
});

test(fixture.step, () =>
{
    const state = DebugState();
    const card = sample();
    state.watches.push(fixture.invalid);
    const first = Advance(state, {
        card,
        settings,
        single: true,
    });
    assert.equal(first.result.steps.length, 1);
    assert.ok(state.frames[0].after.at(-1).error);
    const second = Advance(state, {
        card,
        settings,
        single: true,
    });
    assert.equal(second.result.steps.length, cases.times);
    assert.ok(ReplayRules(second).matches);
    ResetRun(state);
    card.triggers[0].do[0].amount++;
    const third = Advance(state, { card, settings });
    assert.notEqual(third.result.digest, second.result.digest);
    assert.deepEqual(state.history, [third, second]);
});

test(fixture.formula, () =>
{
    const card = sample();
    const [slot] = FormulaSlots(card);
    const [match] = Suggestions(fixture.search);
    const expression = Example(match.id, { entity: config.reference, expression: slot.expression });
    const triggers = FormulaRules(card, { ...slot, expression });
    const result = RunRules({ ...card, triggers }, settings);
    assert.equal(result.after.block, slot.expression + 1);
    assert.throws(() => FormulaRules(card, { ...slot, expression: fixture.invalid }));
    assert.deepEqual(card, sample());
    const nested = { ...card, triggers: [fixture.nested] };
    assert.deepEqual(FormulaSlots(nested).map(entry => entry.expression), fixture.amounts);
});

test(fixture.copies, () =>
{
    const card = sample();
    const trigger = structuredClone(cases.rule);
    InsertCopy(card, { trigger });
    InsertCopy(card, { trigger, destination: 0 });
    trigger.do[0].amount++;
    assert.deepEqual(card.triggers[1], cases.rule);
    assert.deepEqual(card.triggers[0].do, [...cases.rule.do, ...cases.rule.do]);
    const previous = structuredClone(card);
    assert.throws(() => InsertCopy(card, { trigger: cases.invalidTrigger }));
    assert.deepEqual(card, previous);
});

function surface(dom)
{
    const card = sample();
    const box = dom.document.body;
    const confirm = dom.document.createElement(DomTag.Button);
    const editor = BuildRuleLab(box, card);
    editor.focus(confirm, () =>
    {});
    const inputs = box.querySelectorAll(DomTag.Input);
    for (const field of inputs)
    {
        field.reportValidity = () => true;
        field.valueAsNumber = Number(field.value);
    }
    inputs.find(field => field.getAttribute(DomAttr.ariaLabel) === author.words.times)
        .valueAsNumber = settings.times;
    const button = text =>
        box.querySelectorAll(DomTag.Button)
            .find(control => control.textContent === text);
    const update = value =>
    {
        const field = box.querySelector(DomTag.TextArea);
        field.value = JSON.stringify(value);
        field.dispatchEvent(new dom.Event(DomEvent.Input));
    };
    return {
        box,
        button,
        card,
        confirm,
        editor,
        update,
    };
}

test(fixture.editor, () => withKitDom(dom =>
{
    const {
        box,
        button,
        card,
        confirm,
        editor,
        update,
    } = surface(dom);
    button(lab.modes.graph).click();
    button(words.editFormula).click();
    update(fixture.invalid);
    assert.ok(button(lab.modes.debug).disabled);
    assert.ok(button(words.apply).disabled);
    assert.ok(confirm.disabled);
    assert.deepEqual(editor.read(), card);
    update(fixture.expression);
    assert.ok(!button(words.apply).disabled);
    button(words.addWatch).click();
    button(words.apply).click();
    assert.deepEqual(editor.read().triggers[0].do[0].amount, fixture.expression);
    button(lab.modes.graph).click();
    button([words.pause, 1].join(author.space)).click();
    button(lab.modes.debug).click();
    button(words.cont).click();
    assert.ok(box.outerHTML.includes(words.paused));
    button(words.cont).click();
    assert.ok(box.outerHTML.includes(words.ended));
    button(words.replay).click();
    assert.ok(box.outerHTML.includes(lab.words.matched));
    button(author.words.undo).click();
    assert.deepEqual(editor.read(), card);
    assert.deepEqual(card, sample());
}));

test(fixture.library, () => withKitDom(dom =>
{
    const {
        box,
        button,
        editor,
        card,
    } = surface(dom);
    button(lab.modes.graph).click();
    const name = box.querySelectorAll(DomTag.Input)
        .find(field => field.getAttribute(DomAttr.ariaLabel) === words.name);
    name.value = fixture.copyName;
    button(words.save).click();
    button(lab.modes.guided).click();
    button(lab.modes.graph).click();
    assert.ok(box.outerHTML.includes(fixture.copyName));
    button(words.append).click();
    assert.equal(editor.read().triggers[0].do.length, cases.times);
    button(author.words.undo).click();
    button(words.insert).click();
    assert.equal(editor.read().triggers.length, cases.times);
    button(author.words.undo).click();
    assert.deepEqual(editor.read(), card);
}));

test(fixture.preset, () =>
{
    const card = sample();
    const [slot] = FormulaSlots(card);
    const state = DebugState();
    state.watches = Suggestions('').map(row =>
    {
        const expression = Example(row.id, {
            entity: config.reference,
            expression: slot.expression,
        });
        FormulaRules(card, { ...slot, expression });
        return expression;
    });
    Advance(state, {
        card,
        settings,
        single: true,
    });
    for (const row of ReadWatches(state))
    {
        assert.ok(Number.isFinite(row.value), JSON.stringify(row));
    }
});

test(fixture.early, () =>
{
    const state = DebugState();
    const provider = fixture.provider;
    const recording = Advance(state, {
        card: sample(),
        settings: {
            ...settings,
            provider,
        },
    });
    assert.equal(state.frames.length, 1);
    assert.ok(state.session.done());
    assert.ok(ReplayRules(recording).matches);
});

test(fixture.profile, () =>
{
    const state = DebugState();
    const card = { ...cases.card, triggers: [structuredClone(fixture.profileCase)] };
    const baseline = RunRules(card, settings);
    const record = Advance(state, { card, settings });
    assert.deepEqual(record.result, baseline);
    assert.ok(ReplayRules(record).matches);
    assert.deepEqual(RunRules(card, settings), baseline);
    const frame = state.frames.find(entry => entry.step.decisions[0].fired);
    assert.deepEqual(frame.nodes.map(row => row.key), fixture.timedKeys);
    const [
        ,
        predicate,
        parent,
        child,
    ] = frame.nodes;
    assert.equal(predicate.last, true);
    assert.equal(child.calls, fixture.profileCase.do[0].times);
    assert.equal(child.deltas.block, frame.step.after.block - frame.step.before.block);
    assert.equal(parent.deltas.block, child.deltas.block);
    assert.ok(parent.elapsed >= child.elapsed);
    assert.ok(frame.nodes.every(row => row.elapsed >= 0 && row.elapsed <= frame.elapsed));
});

function lookup(
    box,
    type,
    label,
)
{
    return box.querySelectorAll(type).find(field =>
        field.getAttribute(DomAttr.ariaLabel) === label
    );
}

test(fixture.links, () => withKitDom(dom =>
{
    const {
        box,
        button,
        editor,
        card,
    } = surface(dom);
    assert.throws(() => FormulaRules(card, {
        path: fixture.targetPath,
        expression: fixture.expression,
    }));
    button(lab.modes.graph).click();
    button(words.step).click();
    const badge = () => box.querySelectorAll(config.path + config.styles.metric).at(-1);
    assert.ok(badge().textContent.includes(author.words.block));
    assert.ok(badge().textContent.includes(words.ms));
    button(words.step).click();
    assert.equal(badge().textContent, words.unmapped);
    const target = lookup(
        box,
        DomTag.Select,
        fixture.targetLabel,
    );
    target.reportValidity = () => true;
    target.value = fixture.alternate;
    target.dispatchEvent(new dom.Event(DomEvent.Change));
    assert.equal(editor.read().triggers[0].do[0].target, fixture.alternate);
    assert.ok(badge().hidden);
    button(author.words.undo).click();
    assert.deepEqual(editor.read(), card);
    button([words.pause, 1].join(author.space)).click();
    button(author.words.test).click();
    assert.ok(box.outerHTML.includes(words.ended));
    assert.ok(box.outerHTML.includes(lab.words.turnLimit));
    button(lab.modes.debug).click();
    const actionKey = fixture.timedKeys.find(key => key.includes(config.actionList));
    assert.ok(box.outerHTML.includes(actionKey));
}));

function defineBindings(box, button)
{
    const name = lookup(
        box,
        DomTag.Input,
        words.localName,
    );
    name.value = fixture.functionName;
    lookup(
        box,
        DomTag.Select,
        words.argument,
    ).value = fixture.argument;
    button(words.saveBinding).click();
    button(words.resetFormula).click();
    name.value = fixture.variableName;
    lookup(
        box,
        DomTag.Select,
        words.argument,
    ).value = '';
    button(words.saveBinding).click();
}

test(fixture.bindings, () => withKitDom(dom =>
{
    const {
        box,
        button,
        editor,
        card,
        update,
    } = surface(dom);
    button(lab.modes.formula).click();
    update(fixture.expression);
    defineBindings(box, button);
    button(lab.modes.graph).click();
    button(words.editFormula).click();
    button(words.useBinding).click();
    button(words.apply).click();
    const original = card.triggers[0].do[0].amount;
    const expanded = structuredClone(fixture.expression);
    expanded.args[0] = original;
    assert.deepEqual(editor.read().triggers[0].do[0].amount, expanded);
    assert.equal(RunRules(editor.read(), settings).after.block, original + expanded.args[1]);
    button(words.clearBinding).click();
    button(words.useBinding).click();
    button(words.apply).click();
    assert.deepEqual(editor.read(), card);
    button(author.words.undo).click();
    assert.deepEqual(editor.read().triggers[0].do[0].amount, expanded);
}));
