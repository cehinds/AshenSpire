// The grid module: ops and queries over globals.grid in runtime state v2 (guide.md).
import config from './gridConfig.json' with { type: 'json' };
import defaults from './defaults.json' with { type: 'json' };
import manifest from './module.json' with { type: 'json' };
import { ReadPath, WritePath } from '../../runtime/statePaths.js';
import { ClearCell, ClearRows, CreateGrid, PlaceShape, ShiftDown } from './gridOps.js';
import { CellAt, Collides, CountCells, FullRows } from './gridQueries.js';

const GRID_OPS = {
    place: PlaceShape,
    clearCell: ClearCell,
    clearRows: ClearRows,
    shiftDown: ShiftDown,
};

const GRID_QUERIES = {
    collides: (grid, params) =>
    {
        return Collides(
            grid,
            params.shape,
            params.x,
            params.y,
            params.rotation,
        );
    },
    fullRows: (grid) =>
    {
        return FullRows(grid);
    },
    at: (grid, params) =>
    {
        return CellAt(
            grid,
            params.x,
            params.y,
        );
    },
    count: (grid, params) =>
    {
        return CountCells(grid, params.value);
    },
};

function stateOp(gridOp)
{
    return (state, params) =>
    {
        const grid = ReadPath(state, config.statePath);

        return WritePath(
            state,
            config.statePath,
            gridOp(grid, params),
        );
    };
}

function stateQuery(gridQuery)
{
    return (state, params = {}) =>
    {
        return gridQuery(ReadPath(state, config.statePath), params);
    };
}

function namedTable(
    names,
    implementations,
    wrap,
)
{
    return Object.freeze(Object.fromEntries(
        Object.entries(names).map(([key, name]) =>
        {
            return [name, wrap(implementations[key])];
        }),
    ));
}

function createGrid(settings = {})
{
    return CreateGrid({
        ...defaults,
        ...settings,
    });
}

/**
 * @interface GridModuleInterface
 * Id: the module id from module.json. Requires: module ids it needs (none).
 * Install: (state, settings) => state with a new empty grid at globals.grid.
 * Commands: op name to (state, params) => new state, over globals.grid.
 * Queries: query name to (state, params) => value.
 * Create: (settings) => a new empty grid; missing settings come from defaults.json.
 */

/**
 * The grid module (engine/modules/grid/guide.md).
 * @type {GridModuleInterface}
 */
export const GridModule = {
    Id: manifest.id,
    Requires: [],
    Install: (state, settings) =>
    {
        return WritePath(
            state,
            config.statePath,
            createGrid(settings),
        );
    },
    Commands: namedTable(
        config.opNames,
        GRID_OPS,
        stateOp,
    ),
    Queries: namedTable(
        config.queryNames,
        GRID_QUERIES,
        stateQuery,
    ),
    Create: createGrid,
};
