import author from '../tools/score-studio/studio/workspace/authoring.json' with { type: 'json' };
import documentConfig from '../tools/score-studio/studio/workspace/inspector/objectDocument.json'
    with { type: 'json' };
import creation from '../tools/score-studio/studio/workspace/creation/creation.json'
    with { type: 'json' };
import history from '../tools/score-studio/studio/history.json'
    with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import examples from './fixtures/inspector-designer.json' with { type: 'json' };
import fixture from './fixtures/inspector-layout.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/inspector/inspectorDesigner.json'
    with { type: 'json' };
import inspector from '../tools/score-studio/studio/workspace/config/inspector.json'
    with { type: 'json' };
import prefs from '../tools/score-studio/studio/workspace/config/propertyLayout.json'
    with { type: 'json' };
import { DomAttr, DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';
import { ConfigureKit } from '../tools/score-studio/studio/workspace/kit/kitHost.js';
import { GalleryKind } from '../tools/score-studio/workingContext.js';
import { withKitDom } from './helpers/dom.mjs';

const storage = new Map();
globalThis.localStorage ??= {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
};
globalThis.location ??= fixture.location;
globalThis.requestAnimationFrame ??= () => 0;
await import('../tools/score-studio/studio/cardEdit.js');
const model = await import('../tools/score-studio/studio/workspace/inspector/designerModel.js');
const { MountDesigner } = await import(
    '../tools/score-studio/studio/workspace/inspector/designerPanel.js'
);
const { NumberControl } = await import(
    '../tools/score-studio/studio/workspace/inspector/designerControls.js'
);

const { PropertyCommands, FavoriteRows } = await import(
    '../tools/score-studio/studio/workspace/inspector/designerActions.js'
);
const { words } = config;
const { cases, rows, selectors, names } = examples;
const { primary, fields } = prefs.scopes;
const { columnChoices } = inspector.sections[inspector.ids.basics];
const kind = GalleryKind.Cards;
const groups = {
    [primary]: [
        { id: inspector.ids.basics, label: words.sections, hidden: false },
        { id: inspector.ids.effects, label: words.properties, hidden: false },
    ],
    [fields]: rows.map(row => ({ ...row, hidden: false })),
};
const context = {
    kind,
    groups,
    defaults: groups,
    workspace: fixture.workspace,
    columns: {
        value: columnChoices[0],
        initial: columnChoices[0],
        choices: columnChoices.map(value => ({ value, label: value })),
    },
};

function mount(dom)
{
    const body = dom.document.createElement(DomTag.Div);
    const parent = dom.document.body;
    parent.append(body);
    const commits = [];
    MountDesigner(body, context, {
        commit: (...args) => commits.push(args),
        redraw: () => {},
        precise: () => {},
    });
    const button = name => parent.querySelectorAll(selectors.button)
        .find(node => node.textContent === name);
    button(words.custom).click();
    return { body, button, commits };
}

test(cases.mode, () =>
{
    assert.equal(model.InspectorMode(), config.initial);
    assert.ok(model.SetInspectorMode(config.essential));
    assert.equal(model.InspectorMode(), config.essential);
    assert.equal(model.InspectorMode(config.developer), config.developer);
    assert.equal(model.SetInspectorMode(names.invalid), false);
    assert.ok(model.SetInspectorMode(config.initial));
});

test(cases.design, () =>
{
    const draft = model.CreateDesign(context);
    draft.groups[fields][0].alias = names.alias;
    draft.groups[primary][0].mode = config.developer;
    assert.ok(model.SaveLibrary(kind, [{ name: names.copy, design: draft }]));
    const [saved] = model.LibraryFor(kind);
    const other = { ...context, workspace: fixture.other };
    const transferred = model.LoadDesign(other, saved.design);
    assert.deepEqual(transferred, draft);
    transferred.groups[fields][0].alias = '';
    assert.equal(model.LibraryFor(kind)[0].design.groups[fields][0].alias, names.alias);
    assert.deepEqual(model.LibraryFor(GalleryKind.Items), []);
    assert.ok(model.SaveLibrary(kind, []));
});

test(cases.guard, () =>
{
    const draft = model.CreateDesign(context);
    const section = { id: names.section, label: names.section };
    draft.sections = [section, section];
    assert.throws(() => model.LoadDesign(context, draft));
    draft.sections = [section];
    draft.groups[fields][0].when = names.invalid;
    assert.throws(() => model.LoadDesign(context, draft));
    draft.groups[fields][0].when = '';
    draft.groups[fields].at(-1).control = config.range;
    assert.throws(() => model.LoadDesign(context, draft));
});

test(cases.visibility, () =>
{
    const draft = model.CreateDesign(context);
    const [cost, mana, rarity] = draft.groups[fields];
    cost.when = rarity.id;
    cost.value = rarity.value;
    mana.essential = false;
    const shown = dependency => model.VisibleProperties(
        rows,
        draft.groups[fields],
        config.essential,
        id => id === rarity.id ? dependency : null,
    ).map(row => row.id);
    assert.deepEqual(shown(rarity.value), [cost.id, rarity.id]);
    assert.deepEqual(shown(names.invalid), [rarity.id]);
    mana.favorite = true;
    assert.deepEqual(shown(names.invalid), [mana.id, rarity.id]);
});

test(cases.position, () => withKitDom(dom =>
{
    const { body, button, commits } = mount(dom);
    const original = structuredClone(groups);
    button(words.downIcon).click();
    const [grip, target] = body.querySelectorAll(selectors.grips);
    target.dispatchEvent(new dom.Event(DomEvent.DragStart));
    grip.parentElement.parentElement.dispatchEvent(new dom.Event(DomEvent.Drop));
    button(words.cancel).click();
    assert.equal(commits.length, 0);
    assert.deepEqual(groups, original);
    assert.equal(body.querySelector(config.selectors.root), null);
}));

test(cases.save, () => withKitDom(dom =>
{
    const { body, button, commits } = mount(dom);
    const mode = body.querySelector(selectors.options);
    mode.value = config.developer;
    mode.dispatchEvent(new dom.Event(DomEvent.Change));
    button(words.downIcon).click();
    const name = body.querySelectorAll(selectors.input)
        .find(input => input.getAttribute(DomAttr.ariaLabel) === words.name);
    name.value = names.copy;
    button(words.saveAs).click();
    button(words.save).click();
    assert.equal(commits.length, 1);
    const [[draft, templates]] = commits;
    assert.equal(draft.groups[primary][1].id, inspector.ids.basics);
    assert.equal(draft.groups[primary][1].mode, config.developer);
    assert.deepEqual(templates[0].design, draft);
}));

test(cases.numeric, () => withKitDom(dom =>
{
    const row = {
        ...rows[0],
        range: inspector.basics.numberRange,
        display: { control: config.range },
    };
    const element = NumberControl(fixture.card, row);
    const control = element.querySelector(selectors.input);
    assert.equal(control.min, row.range.min);
    assert.equal(control.max, row.range.max);
    control.value = examples.value;
    control.dispatchEvent(new dom.Event(DomEvent.Input));
    assert.equal(element.querySelector(selectors.value).textContent, examples.value);
    assert.equal(row.value, rows[0].value);
}));

test(cases.actions, t => withKitDom(() =>
{
    ConfigureKit({ toastsEnabled: false });
    t.after(() => ConfigureKit({ toastsEnabled: true }));
    const scope = inspector.ids.effects;
    const other = inspector.ids.tags;
    const available = [];
    const actions = row => PropertyCommands(row, null, {
        apply: (field, value) => available.push([field.id, value]),
    });
    const command = (row, name) => actions(row).find(entry => entry.label === name);
    const [source, target] = FavoriteRows(scope, rows);
    command(source, words.copy).run();
    assert.equal(command(target, words.paste), undefined);
    const choice = { ...target, choices: [{ value: source.value }] };
    assert.equal(command({ ...choice, locked: true }, words.paste), undefined);
    command(choice, words.paste).run();
    assert.deepEqual(available, [[target.id, source.value]]);
    command(target, words.pin).run();
    assert.equal(FavoriteRows(scope, rows)[0].id, target.id);
    assert.equal(FavoriteRows(other, rows)[0].id, source.id);
    command(FavoriteRows(scope, rows)[0], words.unpin).run();
    assert.equal(FavoriteRows(scope, rows)[0].id, source.id);
}));

test(cases.drag, () => withKitDom(dom =>
{
    const { body, button, commits } = mount(dom);
    const input = body.querySelectorAll(selectors.input)
        .find(node => node.getAttribute(DomAttr.ariaLabel) === words.newSection);
    input.value = names.section;
    input.dispatchEvent(new dom.Event(DomEvent.Input));
    button(words.addSection).click();
    const target = button(words.remove).parentElement.parentElement;
    const grip = body.querySelectorAll(selectors.grips).at(-1);
    grip.dispatchEvent(new dom.Event(DomEvent.DragStart));
    target.dispatchEvent(new dom.Event(DomEvent.Drop));
    button(words.save).click();
    const [[draft]] = commits;
    assert.equal(draft.sections[0].label, names.section);
    assert.equal(draft.groups[fields].at(-1).section, draft.sections[0].id);
    assert.equal(groups[fields].at(-1).section, undefined);
}));

test(cases.schema, () => withKitDom(dom =>
{
    const { body, button, commits } = mount(dom);
    const source = body.querySelector(selectors.json);
    button(words.refresh).click();
    const first = JSON.parse(source.value);
    source.value = examples.badJson;
    button(words.import).click();
    button(words.refresh).click();
    assert.deepEqual(JSON.parse(source.value), first);
    first.groups[fields][0].control = config.range;
    source.value = JSON.stringify(first);
    button(words.import).click();
    button(words.save).click();
    assert.equal(commits[0][0].groups[fields][0].control, config.range);
}));

const { ReadInspector } = await import(
    '../tools/score-studio/studio/workspace/inspector/designerSchema.js'
);
const amounts = await import('../tools/score-studio/studio/workspace/inspector/amountModel.js');
const { AmountEditor } = await import(
    '../tools/score-studio/studio/workspace/inspector/amountEditor.js'
);
const { EvaluateFormula } = await import('../tools/score-studio/engineAdapter.js');

test(cases.starter, () => withKitDom(dom =>
{
    const { body, button, commits } = mount(dom);
    const source = body.querySelector(selectors.json);
    button(words.schemaNew).click();
    const original = JSON.parse(source.value);
    const [cost, mana] = rows;
    const field = {
        id: mana.id,
        alias: names.alias,
        control: config.range,
        section: names.section,
        when: cost.id,
        test: config.atLeast,
        value: mana.value,
    };
    const schema = { ...original.schema, [fields]: [field] };
    const read = value => ReadInspector(context, { kind, schema: { ...schema, [fields]: value } });
    assert.throws(() => read([names.invalid]));
    assert.throws(() => read([field, field.id]));
    assert.throws(() => read([{ ...field, value: names.invalid }]));
    assert.throws(() => read([{ ...field, when: rows.at(-1).id }]));
    source.value = JSON.stringify({ kind, schema });
    button(words.import).click();
    button(words.save).click();
    const draft = commits[0][0];
    const preferences = draft.groups[fields];
    assert.deepEqual(preferences.filter(row => !row.hidden).map(row => row.id), [mana.id]);
    assert.equal(draft.sections[0].label, names.section);
    assert.equal(preferences[0].section, draft.sections[0].id);
    const shown = amount =>
        model.VisibleProperties([mana], preferences, config.initial, () => amount);
    assert.equal(shown(cost.value).length, 0);
    assert.equal(shown(mana.value)[0].label, names.alias);
    assert.equal(shown(null).length, 0);
}));

test(cases.real, () =>
{
    const count = { field: inspector.effects.amountField };
    const { effect, hp, block, actor } = examples;
    for (const trigger of [false, true])
    {
        const source = { effect, trigger };
        assert.ok(amounts.SupportsFormula(source, count));
        const converted = amounts.CheckedAmount(source, amounts.AsFormula(effect.amount));
        assert.equal(EvaluateFormula(converted), effect.amount);
        const sum = amounts.CheckedAmount(source, { ...converted, args: [hp, block] });
        assert.equal(EvaluateFormula(sum, { entities: actor }), examples.total);
        const { reads } = amounts.AmountInputs(sum);
        assert.deepEqual(reads, [hp, block].map(item => [item.of, item.f].join(config.separator)));
        for (const entry of amounts.AmountOperations(false))
        {
            const node = amounts.AmountTemplate(entry.value, effect.amount);
            assert.deepEqual(amounts.CheckedAmount(source, node), node);
        }
        assert.throws(() => amounts.CheckedAmount(source, examples.badFormula));
    }
    assert.equal(amounts.SupportsFormula({ effect: examples.fixedOnly }, count), false);
    assert.equal(amounts.SupportsFormula({ effect: examples.badNode }, count), false);
    const stack = { field: inspector.effects.stacksField };
    assert.equal(amounts.SupportsFormula({ effect }, stack), false);
});

test(cases.bind, () => withKitDom(dom =>
{
    const commits = [];
    const effect = structuredClone(examples.effect);
    const source = {
        effect,
        read: () => effect,
        write: value => commits.push(value),
        title: words.effect,
    };
    let closes = 0;
    const edit = type => AmountEditor(source, type, () => closes += 1);
    const button = (panel, text) => panel.querySelectorAll(DomTag.Button)
        .find(node => node.textContent === text);
    const initial = edit(config.types.formula);
    const raw = initial.querySelector(DomTag.TextArea);
    raw.value = JSON.stringify(examples.badFormula);
    raw.dispatchEvent(new dom.Event(DomEvent.Input));
    assert.ok(button(initial, words.apply).disabled);
    button(initial, words.cancel).click();
    assert.equal(closes, 1);
    assert.equal(commits.length, 0);
    const form = edit(config.types.bind);
    const [operation] = form.querySelectorAll(DomTag.Select);
    operation.value = examples.block.f;
    operation.dispatchEvent(new dom.Event(DomEvent.Change));
    const entity = form.querySelectorAll(DomTag.Select).at(-1);
    entity.value = examples.block.of;
    entity.dispatchEvent(new dom.Event(DomEvent.Input));
    assert.equal(commits.length, 0);
    button(form, words.apply).click();
    assert.deepEqual(commits, [examples.block]);
    const stale = edit(config.types.bind);
    effect.amount += 1;
    button(stale, words.apply).click();
    assert.deepEqual(commits, [examples.block]);
}));

const { InheritanceFor } = await import(
    '../tools/score-studio/studio/workspace/inspector/designerLinks.js'
);

test(cases.inheritance, () =>
{
    const [parent, child, grandchild] = examples.family;
    const records = examples.family.map(id => ({ id, _custom: true, rarity: rows.at(-1).value }));
    const own = id => ({ kind: examples.kind, id });
    const field = rows.at(-1);
    const inherited = { [field.id]: field.value };
    const link = (parent, child) => ({ kind: examples.kind, parent, child, inherited });
    const links = [link(parent, child), link(child, grandchild)];
    const read = id => InheritanceFor(own(id), [field.id], links, records);
    const children = id => read(id).filter(row => !row.parent).map(row => row.id);
    assert.deepEqual(children(parent), [child, grandchild]);
    assert.equal(read(child).find(row => row.parent).id, parent);
    links.push(link(grandchild, parent));
    assert.deepEqual(children(parent), []);
    links.pop();
    records[1].rarity = names.invalid;
    assert.deepEqual(children(parent), []);
    assert.deepEqual(read(child), []);
});

const objectModel = await import('../tools/score-studio/studio/workspace/inspector/objectModel.js');
const { Documents } = await import(
    '../tools/score-studio/studio/workspace/documents/host.js'
);
const { BuildObjectDocument, OpenObjectDocument } = await import(
    '../tools/score-studio/studio/workspace/inspector/objectDocument.js'
);
const { PlanRecord } = await import('../tools/score-studio/studio/workspace/creation/records.js');
const { cardEditor } = await import('../tools/score-studio/studio/cardEdit.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { RegisterKindStores } = await import(
    '../tools/score-studio/studio/workspace/kinds/kindStores.js'
);
const { AddRecord } = await import('../tools/score-studio/studio/workspace/kinds/kindRecords.js');

function createTab(dom, kind, name)
{
    const type = creation.types.find(row => row.kind === kind);
    const { record } = PlanRecord(type, name, {});
    AddRecord(kind, record);
    const snapshot = objectModel.ObjectSnapshot({ kind, id: record.id });
    const box = dom.document.createElement(DomTag.Div);
    dom.document.body.append(box);
    const view = BuildObjectDocument(box, snapshot);
    const save = dom.document.createElement(DomTag.Button);
    view.focus(save, () => {});
    const controls = box.querySelectorAll(selectors.button);
    const button = name => controls.find(node => node.textContent === name);
    function rename(value)
    {
        const input = box.querySelectorAll(DomTag.Input)
            .find(node => node.getAttribute(DomAttr.ariaLabel) === documentConfig.words.name);
        input.value = value;
        input.dispatchEvent(new dom.Event(DomEvent.Input));
        input.dispatchEvent(new dom.Event(DomEvent.Change));
    }
    return { snapshot, view, save, rename, button };
}

test(cases.tabs, t => withKitDom(dom =>
{
    const { tabs } = examples;
    const { card, character, words } = documentConfig;
    RegisterKindStores();
    const first = createTab(dom, card, tabs.cardName);
    const other = createTab(dom, character, tabs.characterName);
    const cardId = first.snapshot.id;
    state.selectedCardId = cardId;
    assert.equal(first.save.disabled, true);
    const cost = new Map([[tabs.cost, examples.value]]);
    const plan = objectModel.ObjectPlan(first.snapshot, cost);
    assert.equal(plan.draft.staminaCost, Number(examples.value));
    assert.notDeepEqual(plan.draft, first.snapshot.original);
    other.rename(tabs.newHero);
    assert.equal(other.save.disabled, false);
    assert.equal(first.save.disabled, true);
    const levels = new Map([[tabs.heroLevel, examples.value]]);
    const hero = objectModel.ObjectPlan(other.snapshot, levels);
    assert.equal(hero.draft.levelProfile.min, Number(examples.value));
    assert.throws(() => objectModel.ObjectPlan(other.snapshot, new Map([[tabs.heroLevel, '']])));
    first.rename('');
    assert.equal(first.save.disabled, true);
    first.rename(tabs.renamed);
    assert.equal(first.save.disabled, false);
    first.button(words.revert).click();
    assert.equal(first.save.disabled, true);
    first.button(words.undo).click();
    assert.equal(first.save.disabled, false);
    first.button(words.redo).click();
    assert.equal(first.save.disabled, true);
    first.rename(tabs.renamed);
    const heroRecord = objectModel.ObjectSnapshot(other.snapshot).original;
    assert.equal(heroRecord.name, tabs.characterName);
    const current = state.cards.find(record => record.id === cardId);
    current.name = names.invalid;
    assert.equal(first.view.canClose(first.view.read()), false);
    assert.equal(current.name, names.invalid);
    current.name = tabs.cardName;
    for (const id of [history.buttonIds.undo, history.buttonIds.redo])
    {
        const button = dom.document.createElement(DomTag.Button);
        button.id = id;
        dom.document.body.append(button);
    }
    t.mock.method(cardEditor, tabs.render, () => {});
    const save = t.mock.method(cardEditor, tabs.save, () => {});
    const before = state.undoStack.length;
    assert.equal(first.view.canClose(first.view.read()), true);
    assert.equal(save.mock.callCount(), 1);
    assert.equal(state.undoStack.length, before + 1);
    assert.equal(current.name, tabs.renamed);
    assert.equal(current._autoName, false);
    assert.equal(objectModel.ObjectIsCurrent(other.snapshot), true);
    other.button(words.revert).click();
    assert.equal(other.view.canClose(null), true);
    checkDocumentHost(dom, [first.snapshot, other.snapshot]);
}));

function checkDocumentHost(dom, records)
{
    const prior = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class
    {
        observe() {}
        disconnect() {}
    };
    try
    {
        const frame = dom.document.body;
        ConfigureKit({ frame });
        const host = Documents();
        for (const record of [...records, records[0]])
        {
            OpenObjectDocument(record);
        }
        assert.equal(host.entries.size, records.length);
        const [item] = host.entries.values();
        const input = item.box.querySelector(DomTag.Input);
        input.value = names.copy;
        input.dispatchEvent(new dom.Event(DomEvent.Input));
        item.cancel();
        assert.equal(host.entries.size, records.length);
        const find = (root, label) => root.querySelectorAll(DomTag.Button)
            .find(node => node.textContent === label);
        find(frame, author.words.keep).click();
        assert.equal(input.value, names.copy);
        find(item.box, documentConfig.words.revert).click();
        for (const entry of [...host.entries.values()])
        {
            entry.cancel();
        }
        assert.equal(host.entries.size, 0);
    }
    finally
    {
        ConfigureKit({ frame: null });
        if (prior)
        {
            globalThis.ResizeObserver = prior;
        }
        else
        {
            delete globalThis.ResizeObserver;
        }
    }
}
