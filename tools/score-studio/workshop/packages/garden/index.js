import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../../studio/kit/dom.js';
import { El } from '../../dom.js';
import {
    Affected,
    Move,
    Neighbor,
    StartGarden,
    Undo,
} from './puzzle.js';
import manifests from './manifest.json' with { type: 'json' };
import config from './view.json' with { type: 'json' };

const {
    classes,
    css,
    motions,
    strings,
    tokens,
} = config;

function button(style, text, action)
{
    const control = El(DomTag.Button, style, text);
    control.type = InputType.button;
    control.addEventListener(DomEvent.Click, action);
    return control;
}

function position(view, index, pattern)
{
    return pattern
        .replace(tokens.row, Math.floor(index / view.width) + 1)
        .replace(tokens.col, index % view.width + 1);
}

function highlight(view, index)
{
    const group = index < 0 || view.state.won
        ? []
        : Affected(view.state, index);
    view.tiles.forEach((tile, number) =>
    {
        tile.classList.toggle(classes.affected, group.includes(number));
    });
}

function activate(view, index)
{
    view.tiles[view.active].tabIndex = -1;
    view.active = index;
    view.tiles[index].tabIndex = 0;
    highlight(view, index);
}

function navigate(view, index, event)
{
    if (!Object.hasOwn(motions, event.key))
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    const next = Neighbor(view.state.globals.grid, index, motions[event.key]);
    if (next >= 0)
    {
        view.tiles[next].focus();
    }
}

function switchTile(view, index)
{
    const tile = button(classes.tile, undefined, () =>
    {
        if (view.state.won)
        {
            return;
        }
        activate(view, index);
        update(view, Move(view.state, index));
        const message = position(view, index, strings.switched);
        view.report(view.state.won
            ? view.message.textContent
            : message.replace(tokens.progress, view.progress.textContent));
    });
    tile.tabIndex = index === view.active ? 0 : -1;
    tile.setAttribute(DomAttr.ariaLabel, position(view, index, strings.position));
    tile.append(El(DomTag.Span, classes.lamp));
    tile.addEventListener(DomEvent.Focus, () => activate(view, index));
    tile.addEventListener(DomEvent.Blur, () => highlight(view, -1));
    tile.addEventListener(DomEvent.PointerEnter, () => highlight(view, index));
    tile.addEventListener(DomEvent.PointerLeave, () => highlight(view, -1));
    tile.addEventListener(DomEvent.KeyDown, event => navigate(view, index, event));
    return tile;
}

function completeText(count)
{
    const message = count === 1 ? strings.singleVictory : strings.victory;
    return message.replace(tokens.count, count);
}

function update(view, state)
{
    view.state = state;
    const count = state.moves.length;
    view.game.classList.toggle(classes.complete, state.won);
    view.tiles.forEach((tile, index) =>
    {
        const lit = Boolean(state.globals.grid.cells[index]);
        tile.classList.toggle(classes.lit, lit);
        tile.classList.remove(classes.marked);
        tile.setAttribute(DomAttr.ariaPressed, String(lit));
        tile.setAttribute(DomAttr.ariaDisabled, String(state.won));
    });
    view.progress.textContent = strings.progress
        .replace(tokens.lit, state.lit)
        .replace(tokens.total, view.tiles.length);
    view.count.textContent = count;
    view.undo.disabled = count === 0;
    view.hint.disabled = state.won;
    view.message.textContent = state.won
        ? completeText(count)
        : view.instructions;
    if (state.won)
    {
        highlight(view, -1);
    }
}

function suggest(view)
{
    const index = view.state.pending[0];
    if (view.state.won || index === undefined)
    {
        return;
    }
    const tile = view.tiles[index];
    tile.classList.add(classes.marked);
    view.message.textContent = position(view, index, strings.suggest);
    view.report(view.message.textContent);
    tile.focus();
}

function buildControls(view, initial, hints)
{
    const actions = El(DomTag.Div, classes.tools);
    view.hint = button(classes.hint, strings.hint, () => suggest(view));
    view.undo = button(classes.undo, strings.undo, () =>
    {
        update(view, Undo(view.state));
        view.report(strings.undone.replace(tokens.progress, view.progress.textContent));
    });
    const restart = button(classes.restart, strings.restart, () =>
    {
        update(view, initial);
        view.report(strings.restarted.replace(tokens.progress, view.progress.textContent));
    });
    if (hints)
    {
        actions.append(view.hint);
    }
    actions.append(view.undo, restart);
    return actions;
}

function heading(view, title, label)
{
    const header = El(DomTag.Header, classes.top);
    const mode = El(DomTag.Span, classes.mode, label);
    const name = El(DomTag.Heading3, classes.title, title);
    const stats = El(DomTag.Div, classes.stats);
    const moves = El(DomTag.Span, classes.moves, strings.moves);
    view.count = El(DomTag.Strong);
    view.progress = El(DomTag.Span, classes.progress);
    moves.append(view.count);
    stats.append(view.progress, moves);
    header.append(mode, name, stats);
    return header;
}

function connect(diagonals)
{
    if (!diagonals)
    {
        return [strings.crossMode, strings.instructions];
    }
    return diagonals.includeEdges
        ? [strings.allMode, strings.all]
        : [strings.cornersMode, strings.corners];
}

function board(view)
{
    const grid = view.state.globals.grid;
    const panel = El(DomTag.Div, classes.board);
    panel.setAttribute(DomAttr.role, strings.group);
    panel.setAttribute(DomAttr.ariaLabel, strings.board);
    panel.style.setProperty(css.columns, grid.width);
    panel.style.setProperty(css.edge, Math.max(grid.height, grid.width));
    view.tiles = grid.cells.map((_, index) => switchTile(view, index));
    panel.append(...view.tiles);
    return panel;
}

/**
 * Run the current set of package settings in a self-contained preview.
 * @param {object} context Root, effective settings, active modules and report callback.
 * @returns {Function} Remove only the nodes owned by this mounted instance.
 */
function mount({ root, settings, modules, report })
{
    const grid = modules.get(manifests.grid.id);
    const diagonals = modules.get(manifests.diagonals.id);
    const [label, instructions] = connect(diagonals);
    const initial = StartGarden(grid, settings, diagonals);
    const view = {
        active: 0,
        width: grid.width,
        state: initial,
        instructions,
        report,
        game: El(DomTag.Section, classes.game),
        message: El(DomTag.Paragraph, classes.instructions),
    };
    view.game.style.setProperty(css.glow, settings.glow);
    view.message.setAttribute(DomAttr.ariaLive, strings.polite);
    view.game.append(
        heading(view, settings.title, label),
        board(view),
        view.message,
        buildControls(view, initial, settings.hints),
    );
    update(view, initial);
    root.append(view.game);
    return () => view.game.remove();
}

export const packages = [
    { manifest: manifests.grid },
    { manifest: manifests.garden, mount },
    { manifest: manifests.diagonals },
];
