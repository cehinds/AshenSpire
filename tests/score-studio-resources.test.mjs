import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import catalog from '../tools/score-studio/workshop/catalog.json' with { type: 'json' };
import { Compile, LoadPackages, ReadGame } from '../tools/score-studio/workshop/projects.js';
import { Simulation, Validate } from '../tools/score-studio/workshop/packages/resources/model.js';
import config from '../tools/score-studio/workshop/packages/resources/resources.json' with { type: 'json' };

import { DomTag } from '../tools/score-studio/studio/kit/dom.js';
import fixture from './fixtures/score-studio-resources.json' with { type: 'json' };

const { manifest, words } = config;
const { titles, expected, invalid, crossResource, navigation, selectors } = fixture;
const host = await LoadPackages();
const template = catalog.templates.find(item => item.id === manifest.id);
const resource = host.packages.get(manifest.id);

function project()
{
    return host.registry.create(template.id, template.name, template.modules);
}

function settings()
{
    return Compile(host, project()).modules.get(manifest.id);
}

test(titles.starter, () =>
{
    const setup = settings();
    const [focus] = setup.definitions;
    assert.deepEqual([focus.control, focus.min, focus.max], expected.bounds);
    const run = Simulation(setup);
    const [, cost] = focus.actions;
    assert.ok(run.use(focus, cost).includes(expected.trace));
    assert.equal(run.score(), expected.score);
    assert.equal(run.read(focus), 0);
    assert.ok(run.use(focus, cost).includes(words.enough));
    assert.equal(run.score(), expected.score);
    run.undo();
    assert.equal(run.score(), 0);
    assert.equal(run.read(focus), expected.start);
    assert.equal(run.canUndo(), false);
    assert.equal(focus.start, expected.start);
});

test(titles.overflow, () =>
{
    for (const policy of config.overflow)
    {
        const setup = settings();
        setup.history = 1;
        const [row] = setup.definitions;
        row.overflow = policy.value;
        row.actions[0].base = 1;
        const run = Simulation(setup);
        run.set(row, row.max - 1);
        run.use(row, row.actions[0]);
        const clamp = policy.value === expected.clamp;
        assert.equal(run.read(row), clamp ? row.max : row.max - 1);
        run.use(row, row.actions[0]);
        assert.equal(run.score(), clamp ? 1 : 0);
        assert.equal(run.set(row, row.min - 1), words.bounds);
        assert.equal(run.set(row, row.max + 1), words.bounds);
        assert.equal(run.trace.length, 1);
        run.undo();
        assert.equal(run.canUndo(), false);
    }
});

test(titles.invalid, () =>
{
    for (const edit of [
        row => Object.assign(row, { id: invalid.id }),
        row => Object.assign(row, { min: row.max }),
        row => Object.assign(row, { start: row.min - 1 }),
        row => Object.assign(row, { control: invalid.control }),
        row => Object.assign(row, { actions: [] }),
        row => Object.assign(row.actions[0], { delta: 0 }),
        row => Object.assign(row.actions[0], { variable: invalid.variable }),
        row => Object.assign(row.actions[0], { factor: invalid.factor }),
    ])
    {
        const next = project();
        const definitions = settings().definitions;
        edit(definitions[0]);
        next.modules[0].settings.definitions = definitions;
        assert.throws(() => Compile(host, next));
    }
    const setup = settings();
    setup.definitions.push(structuredClone(setup.definitions[0]));
    assert.ok(Validate({ settings: setup }).length);
});

test(titles.overflowScore, () =>
{
    const setup = settings();
    const [row] = setup.definitions;
    const run = Simulation(setup);
    const action = { ...row.actions[1], factor: Number.MAX_SAFE_INTEGER };
    assert.ok(run.use(row, action).includes(words.safe));
    assert.equal(run.read(row), row.start);
    assert.equal(run.score(), 0);
    assert.equal(run.canUndo(), false);
});

test(titles.authoring, () =>
{
    withKitDom(({ document }) =>
    {
        const root = document.createElement(DomTag.Div);
        const game = project();
        const change = value =>
        {
            game.modules[0].settings.definitions = value;
        };
        resource.editors.definitions({ root, value: settings().definitions, change });
        root.querySelector(selectors.add).onclick();
        const name = root.querySelector(DomTag.Input);
        name.value = crossResource.name;
        name.oninput();
        const id = root.querySelectorAll(DomTag.Input)[1];
        id.value = crossResource.id;
        id.onchange();
        const picker = root.querySelector(selectors.picker);
        picker.value = crossResource.primaryIndex;
        picker.onchange();
        const ids = root.querySelector(DomTag.DataList).children.map(option => option.value);
        assert.deepEqual(ids, crossResource.completion);
        const formula = root.querySelectorAll(selectors.variable)[1];
        formula.value = crossResource.id;
        formula.oninput();
        const loaded = ReadGame(host, JSON.stringify(game));
        const setup = Compile(host, loaded).modules.get(manifest.id);
        const [focus, clarity] = setup.definitions;
        assert.equal(clarity.name, crossResource.name);
        assert.ok(clarity.actions.every(action => action.variable === clarity.id));
        const run = Simulation(setup);
        run.set(clarity, crossResource.balance);
        run.use(focus, focus.actions[1]);
        assert.equal(run.read(clarity), crossResource.balance);
        assert.equal(run.score(), crossResource.score);
    });
});

test(titles.navigation, () =>
{
    withKitDom(({ document }) =>
    {
        const root = document.createElement(DomTag.Div);
        const setup = settings();
        const [row] = setup.definitions;
        setup.definitions.push({ ...row, ...navigation.second });
        const messages = [];
        const opened = [];
        resource.mount({
            root,
            settings: setup,
            report: text => messages.push(text),
            inspect: id => opened.push(id),
        });
        const filter = root.querySelector(DomTag.Select);
        filter.selectedIndex = navigation.filterIndex;
        filter.onchange();
        assert.equal(root.querySelector(selectors.group).hidden, true);
        root.querySelectorAll(selectors.inspect)[1].onclick();
        assert.deepEqual(opened, [navigation.second.id]);
        root.querySelectorAll(selectors.action)[navigation.actionIndex].onclick();
        assert.equal(root.querySelector(selectors.score).textContent, navigation.score);
        root.querySelector(selectors.undo).onclick();
        assert.equal(root.querySelector(selectors.score).textContent, navigation.undoScore);
        assert.equal(messages.length, navigation.reports);
    });
});
