// The physics-lite module: moves bodies each tick and answers box overlaps (guide.md).
import config from './physicsConfig.json' with { type: 'json' };
import defaults from './defaults.json' with { type: 'json' };
import manifest from './module.json' with { type: 'json' };
import transformManifest from '../transform/module.json' with { type: 'json' };
import timeConfig from '../../runtime/timeConfig.json' with { type: 'json' };
import { ReadPath, WritePath } from '../../runtime/statePaths.js';
import { EntityBox } from '../transform/transformEntities.js';
import { BoxesOverlap, CreateWorld, StepBodies } from './physicsWorld.js';

function readWorld(state)
{
    const world = ReadPath(state, config.statePath);

    if (world === undefined)
    {
        throw new Error(config.messages.notInstalled);
    }

    return world;
}

function step(state, params = {})
{
    return StepBodies(
        state,
        readWorld(state),
        params.dtMs ?? ReadPath(state, config.dtMsPath),
    );
}

function overlaps(state, params)
{
    return BoxesOverlap(
        EntityBox(state, params.a),
        EntityBox(state, params.b),
    );
}

function createWorld(settings = {})
{
    return CreateWorld({
        ...defaults,
        ...settings,
    });
}

/**
 * @interface PhysicsLiteModuleInterface
 * Id: the module id from module.json. Requires: the transform module.
 * Install: (state, settings) => state with the world at globals.physics.
 * Commands: op name to (state, params) => new state.
 * Queries: query name to (state, params) => value.
 * On: clock handler key (engine/runtime/timeConfig.json) to (state) => new state.
 * Create: (settings) => a world; missing settings come from defaults.json.
 */

/**
 * The physics-lite module (engine/modules/physics-lite/guide.md).
 * @type {PhysicsLiteModuleInterface}
 */
export const PhysicsLiteModule = {
    Id: manifest.id,
    Requires: [transformManifest.id],
    Install: (state, settings) =>
    {
        return WritePath(
            state,
            config.statePath,
            createWorld(settings),
        );
    },
    Commands: Object.freeze({
        [config.opNames.step]: step,
    }),
    Queries: Object.freeze({
        [config.queryNames.overlaps]: overlaps,
    }),
    On: Object.freeze({
        [timeConfig.handlerKeys.tick]: (state) =>
        {
            return step(state);
        },
    }),
    Create: createWorld,
};
