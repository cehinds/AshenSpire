// A small JSON schema check: type, required, properties, items, pattern. Returns every problem
// as plain words, so a file with several mistakes is told about all of them at once.
import checkText from './schemaCheck.json' with { type: 'json' };

const { types, words } = checkText;

function describe(template, tokens)
{
    return template.replace(/\{(\w+)\}/g, (match, name) => String(tokens[name] ?? match));
}

function typeOf(value)
{
    if (Array.isArray(value))
    {
        return types.array;
    }
    return value === null
        ? types.null
        : typeof value;
}

function checkType(value, schema, path)
{
    const actual = typeOf(value);
    if (!schema.type || schema.type === actual)
    {
        return [];
    }
    return [describe(words.wrongType, { path, expected: schema.type, actual })];
}

function childPath(path, key)
{
    return path === words.root
        ? key
        : describe(words.childPath, { path, key });
}

function checkObject(value, schema, path)
{
    const problems = (schema.required ?? [])
        .filter(key => !(key in value))
        .map(key => describe(words.missing, { path, key }));
    for (const [key, childSchema] of Object.entries(schema.properties ?? {}))
    {
        if (key in value)
        {
            problems.push(...CheckSchema(value[key], childSchema, childPath(path, key)));
        }
    }
    return problems;
}

function checkList(value, schema, path)
{
    if (!schema.items)
    {
        return [];
    }
    return value.flatMap((entry, at) => CheckSchema(entry, schema.items, describe(words.itemPath, { path, at })));
}

function checkPattern(value, schema, path)
{
    if (!schema.pattern || new RegExp(schema.pattern).test(value))
    {
        return [];
    }
    return [describe(words.pattern, { path, value })];
}

/** Every way value breaks schema, as sentences naming the path; empty when it fits. */
export function CheckSchema(value, schema, path = words.root)
{
    const typeProblems = checkType(value, schema, path);
    if (typeProblems.length)
    {
        return typeProblems;
    }
    if (typeOf(value) === types.object)
    {
        return checkObject(value, schema, path);
    }
    if (typeOf(value) === types.array)
    {
        return checkList(value, schema, path);
    }
    return typeOf(value) === types.string
        ? checkPattern(value, schema, path)
        : [];
}
