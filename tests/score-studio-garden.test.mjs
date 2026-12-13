import assert from 'node:assert/strict';
import test from 'node:test';
import { CreateProjectRegistry } from '../engine/core/projects/registry.js';
import { DomEvent, DomTag, KeyName } from '../tools/score-studio/studio/kit/dom.js';
import { packages } from '../tools/score-studio/workshop/packages/garden/index.js';
import {
    Affected,
    Move,
    StartGarden,
    Undo,
} from '../tools/score-studio/workshop/packages/garden/puzzle.js';
import cases from './fixtures/score-studio-garden.json' with { type: 'json' };
import { withKitDom } from './helpers/dom.mjs';

const registry = CreateProjectRegistry(packages);
const project = registry.create(cases.project, cases.label, [cases.game]);

function assemble(source)
{
    const entries = registry.resolve(source);
    const modules = new Map(entries.map(({ module, settings }) => [module.manifest.id, settings]));
    const running = entries.find(({ module }) => module.mount);
    return {
        modules,
        mount: running.module.mount,
        settings: running.settings,
    };
}

function createPreview(source)
{
    const root = document.createElement(DomTag.Div);
    document.body.append(root);
    const messages = [];
    const { mount, modules, settings } = assemble(source);
    const dispose = mount({
        root,
        settings,
        modules,
        report: message => messages.push(message),
    });
    return {
        root,
        dispose,
        messages,
    };
}

test(cases.wiring, () =>
{
    const { modules } = assemble(project);
    assert.deepEqual([...modules.keys()], [cases.grid, cases.game]);
    assert.throws(() => registry.toggle(project, cases.grid, false));
    const expanded = registry.toggle(project, cases.addon, true);
    const board = expanded.modules.find(row => row.id === cases.grid);
    board.settings = { ...cases.size };
    assert.ok(assemble(expanded).modules.has(cases.addon));
    const saved = JSON.stringify(registry.toggle(expanded, cases.addon, false));
    const restored = assemble(JSON.parse(saved));
    assert.equal(restored.modules.has(cases.addon), false);
    assert.deepEqual(restored.modules.get(cases.grid), cases.size);
});

test(cases.paths, () =>
{
    const { settings } = assemble(project);
    const positions = (diagonals, index = cases.control) =>
    {
        const state = StartGarden(cases.size, settings, diagonals);
        return Affected(state, index).sort((left, right) => left - right);
    };
    assert.deepEqual(positions(), cases.normal);
    assert.deepEqual(positions(undefined, 0), cases.corner);
    assert.deepEqual(positions({ includeEdges: false }), cases.diagonal);
    assert.deepEqual(positions({ includeEdges: true }), cases.every);
});

test(cases.solvable, () =>
{
    const sizes = [cases.small, cases.large];
    const shapes = sizes.flatMap(width => sizes.map(height => ({ width, height })));
    const rules = [undefined, { includeEdges: false }, { includeEdges: true }];
    for (const grid of [...shapes, cases.size])
    {
        for (const diagonals of rules)
        {
            for (const seed of cases.seeds)
            {
                const settings = { seed, scramble: cases.switches };
                const state = StartGarden(grid, settings, diagonals);
                assert.deepEqual(state, StartGarden(grid, settings, diagonals));
                assert.equal(state.won, false);
                const solved = state.pending.reduce(Move, state);
                assert.equal(solved.won, true);
                assert.equal(solved.lit, grid.width * grid.height);
            }
        }
    }
});

test(cases.reversible, () =>
{
    const { settings } = assemble(project);
    const state = StartGarden(cases.size, { ...settings, scramble: 1 });
    const before = structuredClone(state);
    assert.equal(Move(state, -1), state);
    assert.equal(Move(state, state.globals.grid.cells.length), state);
    assert.equal(Undo(state), state);
    const solved = Move(state, state.pending[0]);
    assert.equal(solved.won, true);
    assert.equal(Move(solved, 0), solved);
    assert.deepEqual(state, before);
    assert.deepEqual(Undo(solved), before);
    assert.deepEqual(Undo(Move(state, cases.control)), before);
});

test(cases.preview, () => withKitDom(dom =>
{
    const { root, dispose, messages } = createPreview(project);
    const tiles = root.querySelectorAll(cases.tile);
    const { settings } = assemble(project);
    tiles[0].focus();
    const key = new dom.Event(DomEvent.KeyDown, {
        key: KeyName.ArrowRight,
        cancelable: true,
    });
    tiles[0].dispatchEvent(key);
    assert.equal(key.defaultPrevented, true);
    assert.equal(document.activeElement, tiles[1]);
    for (let turn = 0; turn < settings.scramble && !root.querySelector(cases.complete); turn++)
    {
        root.querySelector(cases.hint).click();
        const suggested = root.querySelector(cases.marked);
        assert.equal(document.activeElement, suggested);
        suggested.click();
    }
    assert.ok(root.querySelector(cases.complete));
    assert.ok(messages.length);
    root.querySelector(cases.undo).click();
    assert.equal(root.querySelector(cases.complete), null);
    root.querySelector(cases.restart).click();
    assert.equal(root.querySelector(cases.undo).disabled, true);
    dispose();
    assert.equal(root.children.length, 0);
}));

test(cases.custom, () => withKitDom(() =>
{
    const source = structuredClone(project);
    source.modules.find(row => row.id === cases.game).settings = {
        title: cases.alternate,
        hints: false,
        glow: cases.tint,
    };
    const first = createPreview(project);
    const second = createPreview(source);
    assert.equal(second.root.querySelector(cases.title).textContent, cases.alternate);
    const game = second.root.querySelector(cases.host);
    assert.equal(game.style.getPropertyValue(cases.light), cases.tint);
    assert.equal(second.root.querySelector(cases.hint), null);
    first.root.querySelector(cases.tile).click();
    assert.equal(first.messages.length, 1);
    assert.equal(second.messages.length, 0);
    assert.equal(second.root.querySelector(cases.undo).disabled, true);
    assert.equal(first.root.querySelector(cases.undo).disabled, false);
    first.dispose();
    second.dispose();
}));
