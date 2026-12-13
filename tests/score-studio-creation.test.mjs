import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import fixture from './fixtures/score-studio-creation.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/creation/creation.json'
    with { type: 'json' };
import history from '../tools/score-studio/studio/history.json' with { type: 'json' };
import { DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';

const storage = new Map();
globalThis.localStorage ??= {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
};
globalThis.location ??= fixture.location;
globalThis.requestAnimationFrame ??= () => 0;
await import('../tools/score-studio/studio/cardEdit.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { RegisterKindStores } = await import(
    '../tools/score-studio/studio/workspace/kinds/kindStores.js'
);
const { DraftSnapshot } = await import('../tools/score-studio/studio/draft.js');
const { SnapshotState, PushHistory } = await import('../tools/score-studio/studio/history.js');
const { EmitStudioEvent, StudioEventNames } = await import(
    '../tools/score-studio/studio/studioEvents.js'
);
const { BlankFields, PlanRecord, ReadFields, Sources } = await import(
    '../tools/score-studio/studio/workspace/creation/records.js'
);
const { Link, Chains, Impact, Propagation, Properties } = await import(
    '../tools/score-studio/studio/workspace/creation/inheritance.js'
);
const { AddTriggerTemplateTo, TriggerTemplateChoices } = await import(
    '../tools/score-studio/studio/workspace/inspector/triggersEdits.js'
);
const { InstallCreationLinks, MountCreation } = await import(
    '../tools/score-studio/studio/workspace/creation/index.js'
);
const type = config.types.find(row => row.kind === fixture.cardId);

function creationPlans()
{
    for (const schema of config.types)
    {
        const fields = BlankFields(schema);
        const imported = ReadFields(schema, JSON.stringify(fields));
        const { record, score } = PlanRecord(schema, fixture.names[0], imported);
        assert.ok(record.id);
        assert.equal(record.name, fixture.names[0]);
        if (schema.kind === type.kind)
        {
            assert.ok(Number.isFinite(score.cp));
        }
        const sample = Sources(schema).find(row => row.value.enemy);
        if (sample)
        {
            const copied = PlanRecord(schema, fixture.names[1], Properties(schema, sample.value));
            assert.ok(Number.isFinite(copied.record.level));
            assert.equal(copied.record.enemy, true);
            assert.notEqual(copied.record.id, sample.id);
        }
    }
    for (const invalid of [fixture.wrong, fixture.bad, fixture.danger])
    {
        assert.throws(() => ReadFields(type, invalid));
    }
}

function validateGraph(cards, links)
{
    const [parent, child, grand] = cards;
    const [, childLink] = links;
    assert.equal(Impact(type, links, parent.id).size, links.length);
    assert.deepEqual(Chains(type, undefined), []);
    assert.deepEqual(Chains(type, [null, {}, childLink, childLink]), []);
    assert.deepEqual(Chains(type, [...links, Link(type, grand, parent)]), []);
    const changed = structuredClone(cards);
    changed[0].rarity = fixture.after;
    changed[1].rarity = fixture.override;
    const [edit] = Propagation(type, links, cards, changed);
    assert.equal(edit.record.id, child.id);
    assert.equal(edit.inherited.rarity, undefined);
    assert.deepEqual(edit.changed, []);
    const stale = structuredClone(cards);
    stale[0].rarity = fixture.override;
    changed[1].rarity = parent.rarity;
    assert.deepEqual(Propagation(type, links, stale, changed), []);
    changed[1]._custom = false;
    assert.deepEqual(Propagation(type, links, cards, changed), []);
}

function checkTriggerInheritance()
{
    const step = change =>
    {
        PushHistory();
        change();
        EmitStudioEvent(StudioEventNames.content);
    };
    const template = TriggerTemplateChoices()[0].value;
    const insert = () => AddTriggerTemplateTo(state.cards[0], template);
    const remove = () => delete state.cards[0].triggers;
    const [, child] = state.cards;
    assert.equal(child.triggers, undefined);
    // Include legacy links that saved only already-present fields.
    delete state.creationLinks[0].unset;
    step(insert);
    assert.ok(state.cards[0].triggers.length);
    assert.deepEqual(state.cards[1].triggers, state.cards[0].triggers);
    assert.deepEqual(state.cards[fixture.grandchildIndex].triggers, state.cards[0].triggers);
    assert.notEqual(state.cards[1].triggers, state.cards[0].triggers);
    step(remove);
    assert.equal(state.cards[1].triggers, undefined);
    assert.equal(state.cards[fixture.grandchildIndex].triggers, undefined);
    state.creationLinks = JSON.parse(JSON.stringify(DraftSnapshot().creationLinks));
    step(insert);
    assert.deepEqual(state.cards[fixture.grandchildIndex].triggers, state.cards[0].triggers);
    step(() => delete state.cards[1].triggers);
    assert.equal(state.cards[fixture.grandchildIndex].triggers, undefined);
    step(remove);
    step(insert);
    assert.equal(state.cards[1].triggers, undefined);
    assert.equal(state.cards[fixture.grandchildIndex].triggers, undefined);
}

function historyEdit(dom)
{
    for (const id of [history.buttonIds.undo, history.buttonIds.redo])
    {
        const button = dom.document.createElement(DomTag.Button);
        button.id = id;
        dom.document.body.append(button);
    }
    const names = [];
    const grandchildName = state.cards.find(card => card.id === state.creationLinks[1].child).name;
    const dispose = InstallCreationLinks(affected => names.push(affected));
    const before = structuredClone(state.creationLinks);
    try
    {
        PushHistory();
        state.cards[0].rarity = fixture.after;
        EmitStudioEvent(StudioEventNames.content);
        EmitStudioEvent(StudioEventNames.content);
        assert.deepEqual(names, [[fixture.names[1], grandchildName]]);
        const [parent, child, grand] = state.cards;
        assert.equal(child.rarity, parent.rarity);
        assert.equal(grand.rarity, parent.rarity);
        assert.notEqual(child.effects, parent.effects);
        assert.equal(state.cards.at(-1).rarity, fixture.before);
        assert.deepEqual(JSON.parse(state.undoStack.at(-1)).creationLinks, before);
        const saved = JSON.parse(JSON.stringify(DraftSnapshot()));
        assert.deepEqual(saved.creationLinks, JSON.parse(SnapshotState()).creationLinks);
        assert.equal(saved.creationLinks[0].inherited.rarity, fixture.after);
        EmitStudioEvent(StudioEventNames.historyStep);
        EmitStudioEvent(StudioEventNames.history);
        state.cards[0].rarity = fixture.override;
        EmitStudioEvent(StudioEventNames.content);
        assert.equal(state.cards[1].rarity, fixture.after);
        assert.equal(names.length, 1);
        checkTriggerInheritance();
    }
    finally
    {
        dispose();
    }
}

function documentControls(dom)
{
    const root = dom.document.createElement(DomTag.Div);
    dom.document.body.append(root);
    const view = MountCreation(root);
    try
    {
        const { selectors } = fixture;
        const picker = root.querySelector(selectors.mode);
        assert.ok(root.querySelector(selectors.create).disabled);
        assert.ok(JSON.parse(root.querySelector(selectors.code).value).effects);
        picker.value = fixture.mode;
        picker.dispatchEvent(new dom.Event(DomEvent.Change));
        const selected = JSON.parse(root.querySelector(selectors.code).value);
        assert.equal(selected.rarity, state.cards[0].rarity);
        assert.equal(view.canClose(), true);
    }
    finally
    {
        view.dispose();
    }
}

test(fixture.title, () =>
{
    RegisterKindStores();
    creationPlans();
    state.cards = fixture.cards.map((id, index) =>
    {
        const { record } = PlanRecord(type, fixture.names[index], { rarity: fixture.before });
        return { ...record, id };
    });
    const [parent, child, grand] = state.cards;
    state.creationLinks = [Link(type, parent, child), Link(type, child, grand)];
    validateGraph(state.cards, state.creationLinks);
    withKitDom(historyEdit);
    withKitDom(documentControls);
});
