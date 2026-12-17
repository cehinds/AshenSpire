import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/studioLocationGlobal.mjs';
import './helpers/studioStorageGlobal.mjs';
import { withKitDom } from './helpers/dom.mjs';
import cases from './fixtures/score-studio-world-lab.json' with { type: 'json' };
import fixture from './fixtures/score-studio-rule-graph.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { DomAttr, DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';
import {
    RecordRules,
    ReplayRules,
    RuleProviders,
    RunRules,
} from '../tools/score-studio/studio/workspace/ruleSimulation.js';
import { DraftDocument } from '../tools/score-studio/studio/workspace/systems/document.js';
import config from '../tools/score-studio/studio/workspace/authoring.json' with { type: 'json' };
import systems from '../tools/score-studio/studio/workspace/systems/systems.json'
    with { type: 'json' };
import lab from '../tools/score-studio/studio/workspace/ruleLab.json' with { type: 'json' };

const { words } = lab;
const scenario = {
    hp: fixture.hp,
    enemy: contentBundle.enemies[0].id,
    event: cases.rule.on,
    times: cases.times,
    seed: fixture.seed,
};

function sample()
{
    const trigger = { ...structuredClone(cases.rule), if: fixture.guard };
    return { ...cases.card, triggers: [trigger] };
}

test(fixture.record, () =>
{
    const card = sample();
    const options = { ...scenario };
    const recorded = RecordRules(card, options);
    card.triggers[0].do[0].amount = fixture.amount;
    options.seed++;
    const replay = ReplayRules(recorded);
    assert.ok(replay.matches);
    assert.equal(replay.firstDifference, null);
    assert.deepEqual(replay.result, recorded.result);
    assert.equal(replay.result.settings.seed, scenario.seed);
    assert.equal(replay.result.after.block, cases.rule.do[0].amount);
    recorded.result.steps[1].after.block++;
    assert.equal(ReplayRules(recorded).firstDifference, cases.one);
    assert.equal(ReplayRules(recorded).matches, false);
});

test(fixture.boundary, () =>
{
    const card = sample();
    const result = RunRules(card, scenario);
    const reasons = trace => trace.steps.map(entry => entry.decisions[0].reason);
    assert.deepEqual(reasons(result), [words.active, words.turnLimit]);
    assert.deepEqual(result.steps[0].after, result.steps[1].before);
    const missed = RunRules(card, { ...scenario, hp: fixture.above });
    assert.deepEqual(reasons(missed), [words.miss, words.miss]);
    assert.deepEqual(missed.fires, [cases.none]);
    delete card.triggers[0].limitPerTurn;
    card.triggers[0].once = true;
    assert.deepEqual(reasons(RunRules(card, scenario)), [words.active, words.combatLimit]);
});

test(fixture.seedError, () =>
{
    const check = seed => RunRules(sample(), { ...scenario, seed });
    assert.throws(() => check(lab.seed.min - 1), { message: words.invalidSeed });
    assert.throws(() => check(lab.seed.max + 1), { message: words.invalidSeed });
    assert.throws(() => check(NaN), { message: words.invalidSeed });
});

test(fixture.graph, async () =>
{
    await import('../tools/score-studio/studio/cardEdit.js');
    const { RuleGraph } = await import('../tools/score-studio/studio/workspace/ruleGraph.js');
    const original = sample();
    original.triggers[0].extension = fixture.extension;
    const document = new DraftDocument(original);
    function edit(change)
    {
        const draft = document.read();
        change(draft);
        document.replace(draft);
    }
    withKitDom(dom =>
    {
        const lane = () => RuleGraph(document.read(), edit)[0];
        const field = lane().querySelector(DomTag.Input);
        field.reportValidity = () => true;
        field.valueAsNumber = fixture.amount;
        field.dispatchEvent(new dom.Event(DomEvent.Change));
        const edited = document.read();
        assert.equal(edited.triggers[0].do[0].amount, fixture.amount);
        assert.deepEqual(edited.triggers[0].extension, fixture.extension);
        const buttons = lane().querySelectorAll(DomTag.Button);
        buttons.find(button => button.textContent === words.copy).click();
        const source = JSON.parse(JSON.stringify(document.read()));
        assert.equal(source.triggers[0].do.length, cases.times);
        assert.deepEqual(source.triggers[0].extension, fixture.extension);
        document.undo();
        assert.deepEqual(document.read(), edited);
        document.undo();
        assert.deepEqual(document.read(), original);
        document.redo();
        assert.deepEqual(document.read(), edited);
        const custom = sample();
        custom.triggers[0].do[0].op = fixture.extension.mode;
        const [node] = RuleGraph(custom, edit);
        assert.ok(node.outerHTML.includes(words.extension));
        assert.ok(node.outerHTML.includes(fixture.extension.mode));
    });
});

test(fixture.bench, async () =>
{
    const { RuleBench } = await import('../tools/score-studio/studio/workspace/ruleTrace.js');
    withKitDom(dom =>
    {
        const card = sample();
        const event = dom.document.createElement(DomTag.Select);
        event.value = scenario.event;
        const view = { card, document: new DraftDocument(card), event };
        const side = RuleBench(view, () => {});
        for (const field of side.querySelectorAll(DomTag.Input))
        {
            field.reportValidity = () => true;
            field.valueAsNumber = Number(field.value);
        }
        const byLabel = label => side.querySelectorAll(DomTag.Input)
            .find(field => field.getAttribute(DomAttr.ariaLabel) === label);
        const hp = byLabel(config.words.hp);
        const times = byLabel(config.words.times);
        hp.valueAsNumber = fixture.hp;
        times.valueAsNumber = cases.times;
        assert.ok(view.replay.disabled);
        view.run.click();
        assert.ok(!view.replay.disabled, view.output.textContent);
        assert.ok(view.trace.outerHTML.includes(words.active));
        const buttons = view.trace.querySelectorAll(DomTag.Button);
        assert.ok(buttons.length, view.trace.outerHTML);
        buttons.find(button => button.textContent === words.next).click();
        assert.ok(view.trace.outerHTML.includes(words.turnLimit));
        hp.valueAsNumber = fixture.above;
        hp.dispatchEvent(new dom.Event(DomEvent.Input, { bubbles: true }));
        view.replay.click();
        assert.ok(view.output.textContent.includes(words.matched));
        assert.ok(view.output.textContent.includes(words.previous));
        assert.ok(view.trace.outerHTML.includes(words.active));
    });
});

test(fixture.roundTrip, async () =>
{
    await import('../tools/score-studio/studio/cardEdit.js');
    const { BuildRuleLab } = await import('../tools/score-studio/studio/workspace/ruleLab.js');
    withKitDom(dom =>
    {
        const card = sample();
        const box = dom.document.body;
        const confirm = dom.document.createElement(DomTag.Button);
        const editor = BuildRuleLab(box, card);
        editor.focus(confirm, () => {});
        const button = text => box.querySelectorAll(DomTag.Button)
            .find(control => control.textContent === text);
        assert.ok(box.querySelector(fixture.triggerSelector), box.outerHTML);
        assert.ok(confirm.disabled);
        button(lab.modes.graph).click();
        const input = box.querySelector(fixture.inputSelector);
        input.reportValidity = () => true;
        input.valueAsNumber = fixture.amount;
        input.dispatchEvent(new dom.Event(DomEvent.Change));
        assert.ok(!confirm.disabled);
        button(lab.modes.source).click();
        const source = box.querySelector(DomTag.TextArea);
        const rules = JSON.parse(source.value);
        assert.equal(rules[0].do[0].amount, fixture.amount);
        source.value = JSON.stringify([cases.invalidTrigger]);
        source.dispatchEvent(new dom.Event(DomEvent.Input));
        assert.ok(confirm.disabled);
        assert.ok(button(lab.modes.guided).disabled);
        assert.deepEqual(editor.read().triggers, rules);
        rules[0].do[0].amount++;
        source.value = JSON.stringify(rules);
        source.dispatchEvent(new dom.Event(DomEvent.Input));
        button(config.words.refresh).click();
        button(lab.modes.guided).click();
        assert.ok(box.querySelector(fixture.triggerSelector));
        assert.deepEqual(editor.read().triggers, rules);
        button(lab.modes.graph).click();
        assert.equal(Number(box.querySelector(fixture.inputSelector).value), fixture.amount + 1);
        button(words.link).click();
        const linked = box.querySelector(DomTag.TextArea);
        linked.value = JSON.stringify([cases.rule]);
        linked.dispatchEvent(new dom.Event(DomEvent.Input));
        assert.deepEqual(editor.read().triggers, [cases.rule]);
        assert.equal(Number(box.querySelector(fixture.inputSelector).value), cases.rule.do[0].amount);
        linked.value = JSON.stringify([cases.invalidTrigger]);
        linked.dispatchEvent(new dom.Event(DomEvent.Input));
        assert.ok(confirm.disabled);
        assert.ok(button(words.impact).disabled);
        assert.deepEqual(editor.read().triggers, [cases.rule]);
        button(config.words.discard).click();
        assert.equal(JSON.parse(linked.value)[0].on, cases.rule.on);
        button(config.words.undo).click();
        assert.deepEqual(editor.read().triggers, rules);
        assert.deepEqual(card, sample());
    });
});

test(fixture.provider, () =>
{
    const slot = systems.slots.combat;
    const id = fixture.providerId;
    const version = systems.providerVersion + 1;
    const run = RuleProviders.resolve(slot, lab.provider);
    const remove = RuleProviders.install([{ slot, id, version, run }]);
    const card = sample();
    let record;
    try
    {
        const provider = { id, version };
        record = RecordRules(card, { ...scenario, provider });
        assert.deepEqual(record.result.settings.provider, provider);
        assert.ok(ReplayRules(record).matches);
        assert.throws(() => RunRules(card, { ...scenario, provider: { id } }));
    }
    finally
    {
        remove();
    }
    assert.throws(() => ReplayRules(record));
});

test(fixture.example, () =>
{
    const card = { ...cases.card, triggers: [fixture.lowHealth] };
    const event = fixture.lowHealth.on;
    const run = hp => RecordRules(card, { ...scenario, event, hp, times: cases.one });
    const recorded = run(fixture.injured);
    const { before, after, events } = recorded.result;
    const [block, draw] = fixture.lowHealth.do;
    assert.equal(after.block - before.block, block.amount);
    assert.equal(after.hand - before.hand, draw.amount);
    assert.deepEqual(events, fixture.events);
    assert.ok(ReplayRules(recorded).matches);
    const skipped = run(fixture.hp).result;
    assert.deepEqual(skipped.before, skipped.after);
    assert.equal(skipped.steps[0].decisions[0].reason, words.miss);
    assert.deepEqual(skipped.events, [event]);
});
