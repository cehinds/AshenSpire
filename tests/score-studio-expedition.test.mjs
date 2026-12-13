import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import lab from '../tools/score-studio/workshop/packages/resources/resources.json' with {
    type: 'json',
};
import catalog from '../tools/score-studio/workshop/catalog.json' with { type: 'json' };
import config from '../tools/score-studio/workshop/packages/expedition/expedition.json' with {
    type: 'json',
};
import { Journey } from '../tools/score-studio/workshop/packages/expedition/model.js';
import { Play } from '../tools/score-studio/workshop/runtime.js';
import { Workshop } from '../tools/score-studio/workshop/workspace.js';
import { DrawInspector } from '../tools/score-studio/workshop/inspector.js';
import {
    Compile,
    GameTransfer,
    LoadPackages,
    ReadGame,
} from '../tools/score-studio/workshop/projects.js';
import { DraftDocument } from '../tools/score-studio/studio/workspace/systems/document.js';
import { DomTag } from '../tools/score-studio/studio/kit/dom.js';
import fixture from './fixtures/score-studio-expedition.json' with { type: 'json' };

const listMethods = {
    prepend(node)
    {
        this.children.unshift(node);
        this.lastChild = { remove: () => this.children.pop() };
    },
    remove()
    {},
};

function element(tag)
{
    return {
        tag,
        children: [],
        dataset: {},
        style: {
            setProperty()
            {},
        },
        classList: {
            toggle()
            {},
        },
        setAttribute()
        {},
        focus()
        {},
        select()
        {},
        get options()
        {
            return this.children;
        },
        get valueAsNumber()
        {
            return Number(this.value);
        },
        append(...children)
        {
            this.children.push(...children);
        },
        replaceChildren(...children)
        {
            this.children = children;
        },
        ...listMethods,
    };
}

function descendants(root)
{
    return [root, ...root.children.flatMap(descendants)];
}

function field(view, step)
{
    const nodes = descendants(view.ui.form);
    const fields = nodes.filter(node =>
        node.tag === DomTag.Label && node.children[0]?.textContent === step.input
    );
    const control = fields[step.index ?? 0]?.children.at(-1)
        ?? nodes.find(node =>
            node.dataset.field
            && view.manifest.fields.some(row =>
                row.id === node.dataset.field && row.label === step.input
            )
        );
    assert.ok(control, step.input);
    if (step.option)
    {
        control.selectedIndex = control.options.findIndex(node => node.textContent === step.option);
        assert.ok(control.selectedIndex >= 0, step.option);
        control.onchange();
    }
    else
    {
        control.value = step.value;
        (control.oninput ?? control.onchange)();
    }
}

function operate(view, step)
{
    if (step.module)
    {
        view.selected = step.module;
        view.manifest = view.host.packages.get(view.selected).manifest;
        DrawInspector(view);
    }
    else if (step.click)
    {
        const nodes = descendants(view.ui.form);
        const button = nodes.find(node =>
            node.tag === DomTag.Button
            && node.textContent === step.click
        );
        assert.ok(button && !button.disabled, step.click);
        button.onclick();
        if (step.protected)
        {
            const blocked = step.click === lab.words.remove
                ? lab.words.locked
                : config.words.linked;
            assert.ok(nodes.some(node => node.textContent === blocked));
        }
    }
    else
    {
        field(view, step);
    }
    assert.ok(!view.issue, view.issue);
}

function author(host, project)
{
    const view = new Workshop();
    view.ui = new Proxy(
        {},
        {
            get(target, key)
            {
                return target[key] ??= element(DomTag.Div);
            },
        },
    );
    view.ui.projectName.value = project.name;
    view.host = host;
    view.document = new DraftDocument(project);
    view.draft = view.document.read();
    view.compiled = Compile(host, view.draft);
    view.preview = () =>
    {};
    for (const step of fixture.operations)
    {
        operate(view, step);
    }
    assert.equal(view.document.canUndo, true);
    const result = view.document.read();
    view.document.undo();
    assert.notDeepEqual(view.document.read(), result);
    view.document.redo();
    assert.deepEqual(view.document.read(), result);
    return GameTransfer(result);
}

function play(settings, scenario)
{
    const run = Journey(settings);
    const role = run.read().roles.findIndex(row => row.name === scenario.role);
    assert.ok(run.select(role));
    assert.equal(run.select(role), false);
    for (const name of scenario.moves)
    {
        const step = run.read();
        const choice = step.choices.findIndex(row => row.label === name);
        assert.ok(run.choose(choice), name);
    }
    const result = run.read();
    assert.equal(result.score, scenario.score);
    assert.equal(run.choose(0), false);
    run.restart();
    assert.equal(run.read().phase, config.stages.choose);
    return result;
}

function playExport(compiled)
{
    const ui = {
        canvas: element(DomTag.Div),
        scenes: element(DomTag.Div),
        readout: element(DomTag.Div),
    };
    const done = Play(
        compiled,
        ui,
        config.manifest.id,
    );
    const nodes = () => descendants(ui.canvas);
    const click = name =>
    {
        const button = nodes().find(node =>
            node.tag === DomTag.Button && node.textContent === name
        );
        assert.ok(button && !button.disabled, name);
        button.onclick();
    };
    click(fixture.game.role);
    fixture.game.moves.forEach(click);
    assert.ok(nodes().some(node => node.textContent === config.words.victory));
    click(config.words.restart);
    assert.ok(nodes().some(node => node.textContent === config.words.select));
    done();
}

function checkGame(host, json)
{
    const project = ReadGame(host, json);
    const compiled = Compile(host, project);
    playExport(compiled);
    const { modules } = compiled;
    const settings = modules.get(config.manifest.id);
    assert.equal(settings.goal, fixture.game.goal);
    const result = play(settings, fixture.game);
    assert.equal(result.phase, config.stages.victory);
    assert.equal(result.balances.get(fixture.game.resource), fixture.game.remaining);
    assert.deepEqual(play(settings, fixture.game), result);
    const lost = play({ ...settings, goal: fixture.game.lostGoal }, fixture.game);
    assert.equal(lost.phase, config.stages.lost);
    const first = settings.rules.stages[0];
    const definition = settings.rules.definitions[0];
    definition.start = definition.min;
    first.choices = [{
        ...first.choices[0],
        resource: definition.id,
        action: fixture.game.blockedAction,
    }];
    const run = Journey(settings);
    run.select(settings.rules.classes.findIndex(row => row.name === fixture.game.role));
    assert.equal(run.read().phase, config.stages.stuck);
    assert.equal(run.choose(0), false);
    const active = project.modules.find(row => row.id === config.manifest.id);
    active.settings.rules.classes[0].resource = fixture.game.invalid;
    assert.throws(() => Compile(host, project));
}

test(fixture.name, async () =>
{
    const host = await LoadPackages();
    const entry = catalog.templates.find(row => row.id === fixture.template);
    const project = host.registry.create(
        fixture.id,
        fixture.title,
        entry.modules,
    );
    const base = Compile(host, project).modules.get(config.manifest.id);
    assert.equal(play(base, fixture.base).phase, config.stages.victory);
    const previous = { window: globalThis.window, document: globalThis.document };
    try
    {
        globalThis.window = {};
        globalThis.document = { createElement: element, querySelectorAll: () => [] };
        const transfer = author(host, project);
        assert.ok(transfer.portable);
        const saved = JSON.parse(readFileSync(fixture.export));
        assert.deepEqual(JSON.parse(transfer.text), saved);
        checkGame(host, transfer.text);
    }
    finally
    {
        Object.assign(globalThis, previous);
    }
});
