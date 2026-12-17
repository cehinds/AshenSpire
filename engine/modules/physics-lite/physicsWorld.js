// The physics world: built from settings, moved one step, and the AABB overlap test.
import config from './physicsConfig.json' with { type: 'json' };
import transformConfig from '../transform/transformConfig.json' with { type: 'json' };
import { EntitiesWith, ReadComponent, WriteComponent } from '../transform/transformEntities.js';

const COMPONENTS = transformConfig.componentNames;
const BODY_COMPONENTS = [
    COMPONENTS.transform,
    COMPONENTS.body,
];
const EDGE_RULES = Object.fromEntries(
    Object.entries(config.edgeRules).filter(([key]) =>
    {
        return !key.startsWith(config.notePrefix);
    }),
);

function fail(template, values)
{
    const text = Object.entries(values).reduce((filled, [tokenKey, value]) =>
    {
        return filled.replaceAll(config.tokens[tokenKey], String(value));
    }, template);

    throw new Error(text);
}

function edgeFactor(edge)
{
    if (Object.hasOwn(EDGE_RULES, edge))
    {
        return EDGE_RULES[edge];
    }

    return fail(config.messages.unknownEdge, {
        edge,
        expected: Object.keys(EDGE_RULES).join(),
    });
}

function scaledBounds(bounds, unitsPerPixel)
{
    if (bounds === null)
    {
        return null;
    }

    return Object.fromEntries(
        Object.entries(bounds).map(([side, pixels]) =>
        {
            return [side, pixels * unitsPerPixel];
        }),
    );
}

// Adding 0 turns -0 into 0, so a stopped body reads as 0 in saves and hashes.
function turnedVelocity(velocity, factor)
{
    return velocity * factor + 0;
}

function hitWall(
    wall,
    velocity,
    factor,
    isInto,
)
{
    return {
        position: wall,
        velocity: isInto
            ? turnedVelocity(velocity, factor)
            : velocity,
    };
}

function holdAtWalls(
    axis,
    moved,
    size,
    world,
)
{
    if (world.bounds === null)
    {
        return moved;
    }

    const low = world.bounds[axis.low];
    const high = world.bounds[axis.high] - size;
    const factor = edgeFactor(world.edge);

    if (moved.position < low)
    {
        return hitWall(
            low,
            moved.velocity,
            factor,
            moved.velocity < 0,
        );
    }

    if (moved.position > high)
    {
        return hitWall(
            high,
            moved.velocity,
            factor,
            moved.velocity > 0,
        );
    }

    return moved;
}

function stepAxis(
    axis,
    components,
    world,
    dtMs,
)
{
    const velocity = components.body[axis.velocity];
    const distance = Math.trunc((velocity * dtMs) / config.msPerSecond);
    const moved = {
        position: components.transform[axis.position] + distance,
        velocity,
    };

    return holdAtWalls(
        axis,
        moved,
        components.body[axis.size],
        world,
    );
}

function readBody(state, entityId)
{
    return {
        transform: ReadComponent(
            state,
            entityId,
            COMPONENTS.transform,
        ),
        body: ReadComponent(
            state,
            entityId,
            COMPONENTS.body,
        ),
    };
}

function writeBody(
    state,
    entityId,
    components,
)
{
    const placed = WriteComponent(
        state,
        entityId,
        COMPONENTS.transform,
        components.transform,
    );

    return WriteComponent(
        placed,
        entityId,
        COMPONENTS.body,
        components.body,
    );
}

function stepBody(
    state,
    entityId,
    world,
    dtMs,
)
{
    const components = readBody(state, entityId);
    const nextTransform = {
        ...components.transform,
    };
    const nextBody = {
        ...components.body,
    };

    config.axes.forEach((axis) =>
    {
        const result = stepAxis(
            axis,
            components,
            world,
            dtMs,
        );

        nextTransform[axis.position] = result.position;
        nextBody[axis.velocity] = result.velocity;
    });

    return writeBody(
        state,
        entityId,
        {
            transform: nextTransform,
            body: nextBody,
        },
    );
}

/**
 * The physics global from settings: bounds go from pixels to world units.
 * @param {{ unitsPerPixel: number, bounds: object|null, edge: string }} settings Full settings
 *     (engine/modules/physics-lite/defaults.json).
 * @returns {{ unitsPerPixel: number, bounds: object|null, edge: string }} The world.
 */
export function CreateWorld(settings)
{
    edgeFactor(settings.edge);

    return {
        unitsPerPixel: settings.unitsPerPixel,
        bounds: scaledBounds(settings.bounds, settings.unitsPerPixel),
        edge: settings.edge,
    };
}

/**
 * Moves every entity with a transform and a body by one step, holding it inside the walls.
 * @param {object} state Runtime state v2 (not mutated).
 * @param {{ bounds: object|null, edge: string }} world The physics global.
 * @param {number} dtMs Step length in whole milliseconds.
 * @returns {object} New state.
 */
export function StepBodies(
    state,
    world,
    dtMs,
)
{
    return EntitiesWith(state, BODY_COMPONENTS).reduce((current, entityId) =>
    {
        return stepBody(
            current,
            entityId,
            world,
            dtMs,
        );
    }, state);
}

/**
 * True when two axis-aligned boxes overlap; boxes that only touch do not.
 * @param {{ x: number, y: number, width: number, height: number }} boxA First box.
 * @param {{ x: number, y: number, width: number, height: number }} boxB Second box.
 * @returns {boolean} Whether they overlap.
 */
export function BoxesOverlap(boxA, boxB)
{
    const overlapX = boxA.x < boxB.x + boxB.width && boxB.x < boxA.x + boxA.width;
    const overlapY = boxA.y < boxB.y + boxB.height && boxB.y < boxA.y + boxA.height;

    return overlapX && overlapY;
}
