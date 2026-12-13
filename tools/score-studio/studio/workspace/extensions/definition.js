import config from './designer.json' with { type: 'json' };
import workshop from '../../../workshop/workshop.json' with { type: 'json' };

const {
    words,
    allowed,
    keys,
    layout,
} = config;
const pattern = new RegExp(config.idPattern);
const reserved = new RegExp(config.reserved, config.insensitive);
const string = value => typeof value === typeof '';

function properties(value, fields)
{
    if (!value || typeof value !== typeof {} || Array.isArray(value))
    {
        throw new Error(words.invalid);
    }
    for (const key of Object.keys(value))
    {
        if (!fields.includes(key))
        {
            throw new Error([words.unsupported, key].join(config.separator));
        }
    }
}

function checkField(field)
{
    properties(field, allowed.field);
    if (field.help !== undefined && !string(field.help))
    {
        throw new Error(words.invalid);
    }
    if (field.options !== undefined)
    {
        if (!Array.isArray(field.options))
        {
            throw new Error(words.invalid);
        }
        field.options.forEach(option => properties(option, allowed.option));
    }
}

function appearanceIssues({ manifest, appearance })
{
    const {
        columns,
        accent,
        target,
        step,
        button,
    } = appearance;
    if (
        !Number.isInteger(columns) || columns < layout.min || columns > layout.max
        || !string(accent) || !/^#[0-9a-f]{6}$/i.test(accent)
    )
    {
        throw new Error(words.invalidLayout);
    }
    const field = manifest.fields.find(entry => entry.id === target);
    if (
        !string(target) || (target && field?.type !== keys.integer)
        || !Number.isSafeInteger(step) || !step || !string(button) || !button.trim()
    )
    {
        throw new Error(words.invalidAction);
    }
}

/**
 * Checks designer documents before the project registry validates field values and dependencies.
 * @param {object} data Declarative component from a draft or imported game.
 * @returns {void}
 */
export function CheckDefinition(data)
{
    properties(data, allowed.document);
    properties(data.manifest, allowed.manifest);
    properties(data.appearance, allowed.appearance);
    const {
        id,
        description,
        fields,
        requires,
        conflicts,
    } = data.manifest;
    if (
        !string(id) || !pattern.test(id) || reserved.test(id) || !string(description)
        || !Array.isArray(fields) || !Array.isArray(requires) || !Array.isArray(conflicts)
    )
    {
        throw new Error(words.unsafe);
    }
    requires.forEach(link => properties(link, allowed.dependency));
    fields.forEach(checkField);
    appearanceIssues(data);
    if (new Blob([JSON.stringify(data)]).size > workshop.limit)
    {
        throw new Error(words.oversize);
    }
}
