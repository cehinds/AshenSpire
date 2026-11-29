// The save step ops on a saved fighter, their param checks, and an own-keys path walk, so a
// step can never read or write through Object.prototype.
import { MigrationProblemCodes } from './featureMigrationCodes.js';

const PATH_SEPARATOR = '.';
const OP_KEY = 'op';
const UNSAFE_SEGMENTS = Object.freeze([
    '__proto__',
    'constructor',
    'prototype',
]);

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isContainer(value)
{
    return value !== null && typeof value === 'object';
}

function segmentsOf(path)
{
    return typeof path === 'string' && path.length
        ? path.split(PATH_SEPARATOR)
        : null;
}

function isSafeSegment(segment)
{
    return segment.length > 0 && !UNSAFE_SEGMENTS.includes(segment);
}

function walkOwn(data, segments)
{
    let value = data;
    for (const segment of segments)
    {
        if (!isContainer(value) || !Object.hasOwn(value, segment))
        {
            return {
                found: false,
                value: undefined,
            };
        }
        value = value[segment];
    }
    return {
        found: true,
        value,
    };
}

// The object that holds the last key of `path`, or null when it is absent or the path is unsafe.
function locate(fighter, path)
{
    const segments = segmentsOf(path);
    if (!segments || !segments.every(isSafeSegment))
    {
        return null;
    }
    const key = segments.pop();
    const { found, value } = walkOwn(fighter, segments);
    if (!found || !isPlainObject(value))
    {
        return null;
    }
    return {
        container: value,
        key,
    };
}

function holds(spot)
{
    return spot !== null && Object.hasOwn(spot.container, spot.key);
}

function addField(fighter, op)
{
    const spot = locate(fighter, op.path);
    if (spot === null || holds(spot))
    {
        return null;
    }
    spot.container[spot.key] = structuredClone(op.default);
    return null;
}

function renameField(fighter, op)
{
    const source = locate(fighter, op.from);
    const target = locate(fighter, op.to);
    if (!holds(source) || target === null)
    {
        return null;
    }
    target.container[target.key] = source.container[source.key];
    delete source.container[source.key];
    return null;
}

function removeField(fighter, op)
{
    const spot = locate(fighter, op.path);
    if (holds(spot))
    {
        delete spot.container[spot.key];
    }
    return null;
}

function mapValue(fighter, op)
{
    const spot = locate(fighter, op.path);
    if (!holds(spot))
    {
        return null;
    }
    const saved = String(spot.container[spot.key]);
    if (Object.hasOwn(op.map, saved))
    {
        spot.container[spot.key] = structuredClone(op.map[saved]);
    }
    return null;
}

const OP_HANDLERS = Object.freeze({
    addField,
    renameField,
    removeField,
    mapValue,
});

function pathProblem(path)
{
    const segments = segmentsOf(path);
    if (!segments || segments.some(segment => !segment.length))
    {
        return MigrationProblemCodes.badMigrationParam;
    }
    return segments.every(isSafeSegment)
        ? null
        : MigrationProblemCodes.unsafeMigrationPath;
}

function mapProblem(map)
{
    return isPlainObject(map)
        ? null
        : MigrationProblemCodes.badMigrationParam;
}

// Each param that has a kind: paths are dot paths of safe names, a map is a plain object.
const PARAM_PROBLEMS = Object.freeze({
    path: pathProblem,
    from: pathProblem,
    to: pathProblem,
    map: mapProblem,
});

function paramProblem(op, name)
{
    if (op[name] === undefined)
    {
        return MigrationProblemCodes.missingMigrationParam;
    }
    const check = PARAM_PROBLEMS[name];
    return check
        ? check(op[name])
        : null;
}

// The handler for an op, or undefined for an op this build does not have.
export function MigrationOpHandler(op)
{
    return Object.hasOwn(OP_HANDLERS, op?.[OP_KEY])
        ? OP_HANDLERS[op[OP_KEY]]
        : undefined;
}

// [{ name, code }] for an op whose params `opParams` names are missing or of the wrong kind.
export function MigrationOpParamProblems(op, opParams)
{
    return opParams
        .map(name =>
        {
            return {
                name,
                code: paramProblem(op, name),
            };
        })
        .filter(entry => entry.code !== null);
}

// { found, value } at a dot path, walking own keys only.
export function OwnLookUp(data, path)
{
    const segments = segmentsOf(path) ?? [];
    return walkOwn(data, segments);
}
