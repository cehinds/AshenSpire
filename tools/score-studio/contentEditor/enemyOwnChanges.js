// Writes into a templated entry only what an edit changed, so every other value stays
// inherited. Objects recurse; lists and values compare by JSON and replace whole.
import { EXTENDS_KEY } from '../../../src/config/extendsMerge.js';
import { CloneJson } from './fieldPaths.js';

const OBJECT_TYPE = 'object';
const NO_KEYS = 0;

function isPlainObject(value)
{
    return Boolean(value) && typeof value === OBJECT_TYPE && !Array.isArray(value);
}

function sameValue(first, second)
{
    return JSON.stringify(first) === JSON.stringify(second);
}

function dropDisownedKeys(sheet, raw)
{
    for (const key of Object.keys(raw))
    {
        if (key !== EXTENDS_KEY && sheet[key] === undefined)
        {
            delete raw[key];
        }
    }
}

function writeNested(baseline, sheet, raw, key)
{
    const owned = Object.hasOwn(raw, key) && isPlainObject(raw[key]);
    const target = owned
        ? raw[key]
        : {};
    OwnChanges(baseline[key], sheet[key], target);
    if (owned || Object.keys(target).length > NO_KEYS)
    {
        raw[key] = target;
    }
}

function writeKey(baseline, sheet, raw, key)
{
    const bothObjects = isPlainObject(sheet[key]) && isPlainObject(baseline[key]);
    if (bothObjects)
    {
        writeNested(baseline, sheet, raw, key);
        return;
    }
    if (!sameValue(sheet[key], baseline[key]) || Object.hasOwn(raw, key))
    {
        raw[key] = CloneJson(sheet[key]);
    }
}

/** Updates `raw` so `baseline` merged under it reads as `sheet`, owning only what differs. */
export function OwnChanges(baseline, sheet, raw)
{
    dropDisownedKeys(sheet, raw);
    for (const key of Object.keys(sheet))
    {
        if (key !== EXTENDS_KEY && sheet[key] !== undefined)
        {
            writeKey(baseline, sheet, raw, key);
        }
    }
}
