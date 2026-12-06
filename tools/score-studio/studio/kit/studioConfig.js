// The one reader for the Studio's shared config in studio/config/*.json: a value by its dot path,
// and selector templates filled with tokens. A missing file, path or token throws.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { LookUpPath } from '../../../../src/model/valuePath.js';
import domConfig from '../config/dom.json' with { type: 'json' };
import featuresConfig from '../config/features.json' with { type: 'json' };
import storageConfig from '../config/storage.json' with { type: 'json' };

const ConfigFiles = Object.freeze({
    dom: domConfig,
    features: featuresConfig,
    storage: storageConfig,
});
const DOM_FILE = 'dom';
const IDS_PATH = 'ids';
const SELECTORS_PATH = 'selectors';
const UNKNOWN_FILE_PREFIX = 'Score Studio config file is unknown: ';
const MISSING_VALUE_PREFIX = 'Score Studio config has no value at ';
const UNFILLED_TOKEN_PREFIX = 'Score Studio template has an unfilled token: ';
const UNFILLED_TOKEN = /\{[\w.:]+\}/;

/** A whole config file by name, such as 'dom'. */
export function StudioConfig(fileName)
{
    const config = ConfigFiles[fileName];
    if (!config)
    {
        throw new Error(UNKNOWN_FILE_PREFIX + fileName);
    }
    return config;
}

/** The value at a dot path inside one config file; throws when nothing is there. */
export function ConfigValue(fileName, path)
{
    const { found, value } = LookUpPath(StudioConfig(fileName), path);
    if (!found)
    {
        throw new Error(`${MISSING_VALUE_PREFIX}${fileName}:${path}`);
    }
    return value;
}

/** Fills a config template's {tokens}; every token must be given. */
export function FillConfigTemplate(template, tokens)
{
    const filled = FillTemplate(template, tokens);
    const unfilled = UNFILLED_TOKEN.exec(filled);
    if (unfilled)
    {
        throw new Error(UNFILLED_TOKEN_PREFIX + unfilled[0]);
    }
    return filled;
}

/** A config object whose unknown keys throw instead of reading as undefined. */
export function ConfigSection(fileName, path)
{
    const section = ConfigValue(fileName, path);
    return new Proxy(section, {
        get(target, key)
        {
            if (typeof key !== 'string' || key in target)
            {
                return target[key];
            }
            throw new Error(`${MISSING_VALUE_PREFIX}${fileName}:${path}.${key}`);
        },
    });
}

/** Element ids in index.html that two or more modules share, from config/dom.json. */
export const DomIds = ConfigSection(DOM_FILE, IDS_PATH);

/** Shared selector templates from config/dom.json; fill them with FillConfigTemplate. */
export const DomSelectors = ConfigSection(DOM_FILE, SELECTORS_PATH);
