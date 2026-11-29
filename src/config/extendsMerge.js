// The one `extends` merge for JSON entries: content templates, Studio forms and feature templates.
// An entry names a template and holds only what differs; objects merge deep, lists replace.
import { FillTemplate } from '../model/textTemplate.js';

export const EXTENDS_KEY = 'extends';
export const EXTENDS_PROBLEMS = Object.freeze({
    unknownTemplate: 'unknownTemplate',
    cycle: 'cycle',
    idClash: 'idClash',
    badExtends: 'badExtends',
});

const NOTE_PREFIX = '$';
const CHAIN_SEPARATOR = ' > ';
const DEFAULT_KEY_FIELD = 'id';

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNoteKey(key)
{
    return key.startsWith(NOTE_PREFIX);
}

function cloneJson(value)
{
    return value === undefined
        ? undefined
        : JSON.parse(JSON.stringify(value));
}

// Template notes describe the template, so they never flow into the entries built from it.
function withoutNotes(value)
{
    if (!isPlainObject(value))
    {
        return cloneJson(value);
    }
    const kept = Object.entries(value).filter(([key]) =>
    {
        return !isNoteKey(key);
    });
    return Object.fromEntries(kept.map(([key, child]) =>
    {
        return [
            key,
            withoutNotes(child),
        ];
    }));
}

function problem(code, id, template, chain = [])
{
    return {
        code,
        id,
        template,
        chain,
    };
}

function hasBadExtends(entry)
{
    const named = entry[EXTENDS_KEY];
    return named !== undefined && (typeof named !== 'string' || named.trim() === '');
}

// `child` over `parent`: objects merge deep, lists and values replace, `extends` is dropped.
// The child's own keys come first, so an entry reads in the order it was written.
export function MergeOver(parent, child)
{
    const inherited = withoutNotes(parent);
    const merged = {};
    for (const [key, value] of Object.entries(child))
    {
        if (key === EXTENDS_KEY)
        {
            continue;
        }
        const bothObjects = isPlainObject(value) && isPlainObject(inherited[key]);
        merged[key] = bothObjects
            ? MergeOver(inherited[key], value)
            : cloneJson(value);
    }
    for (const [key, value] of Object.entries(inherited))
    {
        if (!Object.hasOwn(merged, key))
        {
            merged[key] = value;
        }
    }
    return merged;
}

// Resolves entries against one set of named templates; `$` keys of the set are notes.
export class ExtendsResolver
{
    constructor(templates = {})
    {
        this.templates = templates;
        this.cache = new Map();
    }

    TemplateIds()
    {
        return Object.keys(this.templates).filter((id) =>
        {
            return !isNoteKey(id);
        });
    }

    HasTemplate(id)
    {
        return typeof id === 'string' && !isNoteKey(id) && Object.hasOwn(this.templates, id);
    }

    // { value, problems } for one template with its own chain merged in.
    Template(id, chain = [])
    {
        if (this.cache.has(id))
        {
            return this.cache.get(id);
        }
        if (chain.includes(id))
        {
            const loop = [
                ...chain,
                id,
            ];
            return {
                value: {},
                problems: [
                    problem(
                        EXTENDS_PROBLEMS.cycle,
                        id,
                        id,
                        loop,
                    ),
                ],
            };
        }
        const result = this.ResolveFrom(this.templates[id], id, [
            ...chain,
            id,
        ]);
        this.cache.set(id, result);
        return result;
    }

    ResolveFrom(entry, id, chain)
    {
        if (hasBadExtends(entry))
        {
            return {
                value: MergeOver({}, entry),
                problems: [
                    problem(
                        EXTENDS_PROBLEMS.badExtends,
                        id,
                        entry[EXTENDS_KEY],
                    ),
                ],
            };
        }
        const parentId = entry[EXTENDS_KEY];
        if (parentId === undefined)
        {
            return {
                value: MergeOver({}, entry),
                problems: [],
            };
        }
        if (!this.HasTemplate(parentId))
        {
            return {
                value: MergeOver({}, entry),
                problems: [
                    problem(
                        EXTENDS_PROBLEMS.unknownTemplate,
                        id,
                        parentId,
                    ),
                ],
            };
        }
        const parent = this.Template(parentId, chain);
        return {
            value: MergeOver(parent.value, entry),
            problems: parent.problems,
        };
    }

    // The values an entry inherits from its template, or null when it extends nothing.
    Inherited(entry)
    {
        const parentId = entry?.[EXTENDS_KEY];
        if (!this.HasTemplate(parentId))
        {
            return null;
        }
        return this.Template(parentId).value;
    }

    // { value, problems } for one entry; `id` names it in problems.
    Resolve(entry, id)
    {
        return this.ResolveFrom(entry, id, []);
    }

    // { values, problems } for a list of entries; a repeated key is an id clash.
    ResolveAll(entries, keyField = DEFAULT_KEY_FIELD)
    {
        const seen = new Set();
        const problems = [];
        const values = entries.map((entry, index) =>
        {
            const id = entry?.[keyField] ?? String(index);
            if (seen.has(id))
            {
                const clash = problem(
                    EXTENDS_PROBLEMS.idClash,
                    id,
                    entry[EXTENDS_KEY],
                );
                problems.push(clash);
            }
            seen.add(id);
            const result = this.Resolve(entry, id);
            problems.push(...result.problems);
            return result.value;
        });
        return {
            values,
            problems,
        };
    }
}

// One problem as the plain message its JSON `messages` table gives for its code.
export function ExtendsMessage(found, messages)
{
    const template = messages[found.code] ?? found.code;
    return FillTemplate(template, {
        id: found.id,
        template: found.template,
        chain: found.chain.join(CHAIN_SEPARATOR),
    });
}
