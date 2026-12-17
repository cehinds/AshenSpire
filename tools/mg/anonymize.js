// tools/mg/anonymize.js - strip personal text from a save export so it can join the corpus.
import config from './anonymizeConfig.json' with { type: 'json' };
import { FillMessage } from './mgQueue.js';

const REPLACEMENT_BY_KEY = Object.fromEntries([
    ...config.textKeys.map((key) =>
    {
        return [key, config.textPlaceholder];
    }),
    ...config.timestampKeys.map((key) =>
    {
        return [key, config.timestampPlaceholder];
    }),
]);

function isPlainObject(value)
{
    return value !== null
        && typeof value === config.typeName.object
        && !Array.isArray(value);
}

function isConfiguredKey(key)
{
    return Object.hasOwn(REPLACEMENT_BY_KEY, key);
}

function mapTree(
    node,
    path,
    transform,
)
{
    if (Array.isArray(node))
    {
        return node.map((child, index) =>
        {
            return mapTree(
                child,
                [...path, index],
                transform,
            );
        });
    }
    if (!isPlainObject(node))
    {
        return node;
    }
    return Object.fromEntries(
        Object.entries(node).map(([key, child]) =>
        {
            const childPath = [...path, key];
            const replaced = transform(
                key,
                child,
                childPath,
            );
            const mapped = mapTree(
                replaced,
                childPath,
                transform,
            );
            return [key, mapped];
        }),
    );
}

function redactValue(key, value)
{
    if (!isConfiguredKey(key))
    {
        return value;
    }
    const replacement = REPLACEMENT_BY_KEY[key];
    if (Array.isArray(value))
    {
        return value.map((item) =>
        {
            return typeof item === config.typeName.string
                ? replacement
                : item;
        });
    }
    return typeof value === config.typeName.string
        ? replacement
        : value;
}

function holdsPersonalText(key, value)
{
    return JSON.stringify(redactValue(key, value)) !== JSON.stringify(value);
}

function parseEntry(text)
{
    try
    {
        return { isJson: true, value: JSON.parse(text) };
    }
    catch
    {
        return { isJson: false };
    }
}

function readEntries(envelope)
{
    if (!isPlainObject(envelope) || !isPlainObject(envelope.entries))
    {
        throw new Error(config.message.noEntries);
    }
    return envelope.entries;
}

function mapEntry(entryText, transform)
{
    if (typeof entryText !== config.typeName.string)
    {
        return entryText;
    }
    const parsed = parseEntry(entryText);
    if (!parsed.isJson)
    {
        return entryText;
    }
    const mapped = mapTree(
        parsed.value,
        [],
        transform,
    );
    return JSON.stringify(mapped);
}

/**
 * Replaces every configured personal key at any depth, keeping gameplay data as it was.
 * @param {object} envelope A save export: format, version and entries of JSON strings.
 * @returns {object} A new envelope; the input is never changed.
 */
export function AnonymizeEnvelope(envelope)
{
    const entries = readEntries(envelope);
    const redactedEntries = Object.fromEntries(
        Object.entries(entries).map(([entryKey, text]) =>
        {
            return [entryKey, mapEntry(text, redactValue)];
        }),
    );
    return { ...envelope, entries: redactedEntries };
}

/**
 * Lists the places an envelope still holds a configured key with a non-placeholder value.
 * @param {object} envelope A save export.
 * @returns {{ entryKey: string, path: string }[]} Empty for an anonymized envelope.
 */
export function FindPersonalText(envelope)
{
    const found = [];
    Object.entries(readEntries(envelope)).forEach(([entryKey, text]) =>
    {
        mapEntry(text, (
            key,
            value,
            path,
        ) =>
        {
            if (holdsPersonalText(key, value))
            {
                found.push({ entryKey, path: path.join(config.pathSeparator) });
            }
            return value;
        });
    });
    return found;
}

/**
 * Says where personal text remains, one line.
 * @param {{ entryKey: string, path: string }} finding One result of FindPersonalText.
 * @returns {string} The message line.
 */
export function FindingMessage(finding)
{
    return FillMessage(config.message.stillPersonal, {
        [config.token.entryKey]: finding.entryKey,
        [config.token.where]: finding.path,
    });
}
