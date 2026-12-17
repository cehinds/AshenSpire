import config from './registryConfig.json' with { type: 'json' };
import { FillTemplate } from '../../runtime/textTemplate.js';

const { messages, types } = config;
const color = new RegExp(config.color);
const identifier = new RegExp(config.identifiers);
const reserved = new Set(config.unsafeKeys);

function inRange(value, field)
{
    return (field.min === undefined || value >= field.min)
        && (field.max === undefined || value <= field.max);
}

function validOptions(options)
{
    if (!Array.isArray(options) || !options.length)
    {
        return false;
    }

    const values = new Set();
    const labels = new Set();
    for (const option of options)
    {
        if (
            !Named(option?.label) || !Named(option.value)
            || values.has(option.value) || labels.has(option.label.trim().toLowerCase())
        )
        {
            return false;
        }
        values.add(option.value);
        labels.add(option.label.trim().toLowerCase());
    }
    return true;
}

const checks = {
    integer: (value, field) => Number.isSafeInteger(value) && inRange(value, field),
    boolean: value => typeof value === typeof true,
    text: (value, field) => typeof value === typeof '' && inRange([...value].length, field),
    choice: (value, field) => field.options.some(option => option.value === value),
    color: value => typeof value === typeof '' && color.test(value),
    json: value => JsonData(value),
};

function settingMessage(id, field)
{
    const info = {
        id,
        field: field.id,
        type: field.type,
    };
    if (field.type === types.choice)
    {
        info.options = field.options.map(option => option.value).join(messages.options);
        return FillTemplate(messages.choose, info);
    }
    if (field.min !== undefined || field.max !== undefined)
    {
        let range = messages.bound;
        if (field.min === undefined)
        {
            range = messages.upper;
        }
        else if (field.max === undefined)
        {
            range = messages.lower;
        }
        info.unit = messages[field.type];
        info.range = FillTemplate(range, field);
        return FillTemplate(messages.range, info);
    }
    return FillTemplate(messages.invalid, info);
}

/**
 * Checks that a map of overrides has ordinary object semantics.
 * @param {*} value Candidate record.
 * @returns {boolean} True for a plain object.
 */
export function Record(value)
{
    return value !== null
        && typeof value === typeof {}
        && Object.getPrototypeOf(value) === Object.prototype;
}

/**
 * Accepts plain JSON only and refuses unsafe object keys at any depth.
 * @param {*} value Candidate data.
 * @param {number} depth Current nesting depth.
 * @returns {boolean} True for safe, serializable data.
 */
export function JsonData(value, depth = 0)
{
    if (depth > config.maxDepth)
    {
        return false;
    }
    if (value === null || typeof value === typeof '' || typeof value === typeof true)
    {
        return true;
    }
    if (Array.isArray(value))
    {
        return Object.keys(value).length === value.length
            && value.every(entry => JsonData(entry, depth + 1));
    }
    if (!Record(value))
    {
        return Number.isFinite(value);
    }
    return Object.keys(value).every(key =>
    {
        return !reserved.has(key) && JsonData(value[key], depth + 1);
    });
}

/**
 * Checks a nonempty display label.
 * @param {*} value Candidate label.
 * @returns {boolean} Whether text remains after trimming.
 */
export function Named(value)
{
    return typeof value === typeof '' && Boolean(value.trim());
}

/**
 * Checks a project, module or field ID before indexing by it.
 * @param {*} value Candidate ID.
 * @returns {boolean} Whether the ID is usable.
 */
export function Identifier(value)
{
    return Named(value) && identifier.test(value) && !reserved.has(value);
}

/**
 * Checks a field declaration, including its default.
 * @param {object} field A manifest field.
 * @returns {boolean} True when the field can be rendered and validated.
 */
export function FieldValid(field)
{
    if (
        !Identifier(field?.id) || !Named(field.label)
        || !Named(field.type) || !Object.hasOwn(checks, field.type)
    )
    {
        return false;
    }
    if (field.type === types.choice && !validOptions(field.options))
    {
        return false;
    }
    const bounds = [field.min, field.max].filter(bound => bound !== undefined);
    if (
        bounds.length && (field.type !== types.integer && field.type !== types.text
            || !bounds.every(Number.isSafeInteger))
    )
    {
        return false;
    }
    return checks[field.type](field.default, field);
}

/**
 * Validates explicit settings without changing the source or the manifest.
 * @param {object} manifest Trusted module description.
 * @param {object} settings Project overrides.
 * @returns {string[]} Problems identifying the affected module and field.
 */
export function SettingIssues(manifest, settings)
{
    const { id, fields } = manifest;
    const problems = [];
    for (const [key, value] of Object.entries(settings))
    {
        const field = fields.find(candidate => candidate.id === key);
        if (!field)
        {
            problems.push(FillTemplate(messages.extra, { id, field: key }));
        }
        else if (!checks[field.type](value, field))
        {
            problems.push(settingMessage(id, field));
        }
    }
    return problems;
}
