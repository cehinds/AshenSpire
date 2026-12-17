// The one document Save As, Export, Load and Import share: build it, read it back, name its file.
import config from './attributeTransfer.json' with { type: 'json' };
import { contentBundle } from '../../../src/content/index.js';
import {
    GetPathBundleMap,
    PATH_BUNDLE_KEYS,
} from '../../../src/model/pathRegistry.js';
import {
    AttributeSaveProblems,
    ProblemSummary,
} from './attributeSaveProblems.js';

const NONE = 0;
const ALLOWED_SWITCHES = Object.keys(GetPathBundleMap(PATH_BUNDLE_KEYS.attributeFeatureSwitches));
const slugPattern = new RegExp(config.slugPattern, config.regexFlags);
const edgeDashPattern = new RegExp(config.edgeDashPattern, config.regexFlags);
const KEYS = [...config.listKeys, ...config.objectKeys];

function isObject(value)
{
    return Boolean(value) && value.constructor === Object;
}

function problem(code, detail = config.empty)
{
    return {
        problem: code,
        detail,
    };
}

/** A name as a safe file stem: lower case words joined by dashes, never empty. */
export function AttributesSlug(name)
{
    const slug = String(name ?? config.empty)
        .toLowerCase()
        .replace(slugPattern, config.slugJoin)
        .replace(edgeDashPattern, config.empty)
        .slice(NONE, config.slugMaxLength)
        .replace(edgeDashPattern, config.empty);
    return slug || config.defaultName;
}

/** The download name for an attribute set. */
export function AttributesFileName(name)
{
    return AttributesSlug(name) + config.fileSuffix;
}

/** The document for the live attribute state. */
export function AttributesDocument(state)
{
    const document = {
        schema: config.schema,
        formatVersion: config.formatVersion,
    };
    KEYS.forEach(key =>
    {
        document[key] = state[key];
    });
    return document;
}

// The switches the Studio may write are the registry's list, as the save server holds them to.
function badSwitchOf(switches)
{
    return Object.entries(switches).find(([featureId, isOn]) => (
        !ALLOWED_SWITCHES.includes(featureId) || typeof isOn !== config.booleanType
    ))?.[NONE];
}

function shapeProblem(value)
{
    const wrongList = config.listKeys.find(key => !Array.isArray(value[key]));
    const wrongObject = config.objectKeys.find(key => !isObject(value[key]));
    return wrongList ?? wrongObject;
}

/** Reads a parsed file: { data } with the fields the state takes, or { problem, detail }. */
export function ReadAttributesDocument(value)
{
    if (!isObject(value))
    {
        return problem(config.problems.notDocument);
    }
    if (value.schema !== config.schema)
    {
        return problem(config.problems.wrongSchema);
    }
    if (!(value.formatVersion <= config.formatVersion))
    {
        return problem(config.problems.newerVersion, String(value.formatVersion));
    }
    const wrongKey = shapeProblem(value);
    if (wrongKey)
    {
        return problem(config.problems.badShape, wrongKey);
    }
    const badSwitch = badSwitchOf(value.featureSwitches);
    if (badSwitch !== undefined)
    {
        return problem(config.problems.badSwitch, badSwitch);
    }
    const problems = AttributeSaveProblems({
        derivedStatRules: value.derivedStatRules,
        attributes: value.attributes,
        content: contentBundle,
    });
    if (problems.length > NONE)
    {
        return problem(config.problems.invalid, ProblemSummary(problems));
    }
    const data = {};
    KEYS.forEach(key =>
    {
        data[key] = value[key];
    });
    return { data };
}
