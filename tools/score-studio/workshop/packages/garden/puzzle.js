// Build a solvable board by applying reversible switches to an illuminated grid.
import { GridModule } from '../../../../../engine/modules/grid/grid.js';
import gridConfig from '../../../../../engine/modules/grid/gridConfig.json' with { type: 'json' };
import config from './view.json' with { type: 'json' };

const { offsets, shuffle } = config;
const place = GridModule.Commands[gridConfig.opNames.place];
const count = GridModule.Queries[gridConfig.queryNames.count];
const point = { cells: offsets.origin };

function paths(diagonals)
{
    const useEdges = !diagonals || diagonals.includeEdges;
    return [
        ...offsets.origin,
        ...(useEdges ? offsets.edges : []),
        ...(diagonals ? offsets.corners : []),
    ];
}

function shuffleCells(size, seed)
{
    const order = Array.from({ length: size }, (_, index) => index);
    let value = seed;
    for (let end = size - 1; end > 0; end--)
    {
        value = value * shuffle.multiplier % shuffle.modulus;
        const pick = Math.floor(value / shuffle.modulus * (end + 1));
        [order[end], order[pick]] = [order[pick], order[end]];
    }
    return order;
}

/**
 * Locate a neighbor without wrapping across a row boundary.
 * @param {object} grid Engine grid.
 * @param {number} index Row-major lantern index.
 * @param {number[]} offset Horizontal and vertical steps.
 * @returns {number} Index or -1 outside the garden.
 */
export function Neighbor(grid, index, [across, down])
{
    const x = index % grid.width + across;
    const y = Math.floor(index / grid.width) + down;
    return x < 0 || x >= grid.width || y < 0 || y >= grid.height
        ? -1
        : x + y * grid.width;
}

/**
 * Find every lantern a switch will affect, including itself.
 * @param {object} state Current puzzle.
 * @param {number} index Selected lantern.
 * @returns {number[]} In-bounds lantern indices.
 */
export function Affected(state, index)
{
    const { grid } = state.globals;
    return state.paths
        .map(offset => Neighbor(grid, index, offset))
        .filter(position => position >= 0);
}

function flip(state, index)
{
    const { grid } = state.globals;
    return place(state, {
        x: index % grid.width,
        y: Math.floor(index / grid.width),
        value: 1 - grid.cells[index],
        shape: point,
    });
}

// Toggling a switch twice cancels its effect. Track the remaining solution by parity.
function toggle(state, index)
{
    const next = Affected(state, index).reduce(flip, state);
    const pending = new Set(state.pending);
    if (!pending.delete(index))
    {
        pending.add(index);
    }
    const lit = count(next, { value: 1 });
    return {
        ...next,
        pending: [...pending].sort((left, right) => left - right),
        lit,
        won: lit === next.globals.grid.cells.length,
    };
}

/**
 * Install the engine grid and derive a repeatable starting board.
 * @param {object} grid Width and height from the grid package.
 * @param {object} garden Seed and scramble controls.
 * @param {object} [diagonals] Optional corner connection settings.
 * @returns {object} Isolated state containing the grid and its solution.
 */
export function StartGarden(grid, garden, diagonals)
{
    let state = GridModule.Install({
        globals: {},
        paths: paths(diagonals),
        moves: [],
        pending: [],
    }, {
        width: grid.width,
        height: grid.height,
        emptyValue: 1,
    });
    const order = shuffleCells(grid.width * grid.height, garden.seed);
    for (const index of order)
    {
        const next = toggle(state, index);
        if (!next.won)
        {
            state = next;
        }
        if (state.pending.length >= garden.scramble)
        {
            break;
        }
    }
    return state;
}

/**
 * Activate one switch without mutating the source position.
 * @param {object} state Puzzle before the move.
 * @param {number} index Selected lantern.
 * @returns {object} Next position or the original if the move is invalid.
 */
export function Move(state, index)
{
    if (state.won || !Number.isInteger(index) || state.globals.grid.cells[index] === undefined)
    {
        return state;
    }
    return {
        ...toggle(state, index),
        moves: [...state.moves, index],
    };
}

/**
 * Reverse the last switch, including one that finished the puzzle.
 * @param {object} state Current puzzle.
 * @returns {object} Previous state.
 */
export function Undo(state)
{
    if (!state.moves.length)
    {
        return state;
    }
    return {
        ...toggle(state, state.moves.at(-1)),
        moves: state.moves.slice(0, -1),
    };
}
