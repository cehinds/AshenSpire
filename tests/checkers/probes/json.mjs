// tests/checkers/probes/json.mjs — json.* probes read a value from a config the suite names.
// args.config names the config and args.path a dotted path in it; an empty path is the whole file.

import { LookUpPath } from '../../../src/model/valuePath.js';
import { SingleData } from '../load.mjs';

const NOTE_PREFIX = '$';
const WHOLE_FILE_PATH = '';

function foundValue({ configs, args })
{
    const path = args.path ?? WHOLE_FILE_PATH;
    const found = LookUpPath(SingleData(configs, args.config), path);
    if (!found.found)
    {
        throw new Error(`config ${args.config} has no value at ${JSON.stringify(path)}`);
    }
    return found.value;
}

// The keys of an object, leaving out `$note` and other `$` keys, which only explain the file.
function ownKeys(call)
{
    const value = foundValue(call);
    if (!value || typeof value !== 'object' || Array.isArray(value))
    {
        throw new Error(`config ${call.args.config} at ${call.args.path} is not an object`);
    }
    return Object.keys(value).filter(key => !key.startsWith(NOTE_PREFIX));
}

export const JsonProbes = Object.freeze({
    value: foundValue,
    keys: ownKeys,
});
