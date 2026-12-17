// Core entity and scene ops: spawn, destroy, setScene, pushScene, popScene (SPEC.md section 8.1).
import catalog from './coreOps.json' with { type: 'json' };
import { CoreMessage, DeleteAt, WriteAt } from './coreOpState.js';
import { CreateEntityV2 } from './stateV2.js';

const SETTINGS = catalog.settings;
const MESSAGES = SETTINGS.messages;

function entityKeys(id)
{
    return [SETTINGS.entityRoot, id];
}

function withScene(
    state,
    current,
    stack,
)
{
    return {
        ...state,
        scene: {
            ...state.scene,
            id: current,
            stack,
        },
    };
}

function spawnOp(
    state,
    params,
    api,
)
{
    if (Object.hasOwn(state.entities, params.id))
    {
        throw new Error(CoreMessage(MESSAGES.entityExists, {
            op: api.op,
            value: params.id,
        }));
    }

    const entity = CreateEntityV2(
        {
            tags: params.tags,
            components: params.components,
        },
        api.componentDefaults,
    );

    return WriteAt(
        state,
        entityKeys(params.id),
        entity,
        api.op,
    );
}

function destroyOp(
    state,
    params,
    api,
)
{
    if (!Object.hasOwn(state.entities, params.id))
    {
        throw new Error(CoreMessage(MESSAGES.unknownEntity, {
            op: api.op,
            value: params.id,
        }));
    }

    return DeleteAt(
        state,
        entityKeys(params.id),
        api.op,
    );
}

function setSceneOp(state, params)
{
    return withScene(
        state,
        params.scene,
        state.scene.stack,
    );
}

function pushSceneOp(state, params)
{
    return withScene(
        state,
        params.scene,
        [...state.scene.stack, state.scene.id],
    );
}

function popSceneOp(
    state,
    params,
    api,
)
{
    const stack = state.scene.stack;

    if (stack.length === 0)
    {
        throw new Error(CoreMessage(MESSAGES.emptySceneStack, { op: api.op }));
    }

    return withScene(
        state,
        stack.at(-1),
        stack.slice(0, -1),
    );
}

/**
 * The entity and scene ops: each takes (state, params, api) and returns a new state.
 */
export const CoreEntityOps = {
    spawn: spawnOp,
    destroy: destroyOp,
    setScene: setSceneOp,
    pushScene: pushSceneOp,
    popScene: popSceneOp,
};
