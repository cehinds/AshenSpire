// The templates one section's entries may extend, read from the shared templates JSON file.
// Lists, search and badges show an entry resolved over its template; edits keep the raw entry.
import {
    EXTENDS_KEY,
    EXTENDS_PROBLEMS,
    ExtendsResolver,
} from '../../../src/config/extendsMerge.js';
import { ExtendsMessage } from '../../../src/model/extendsMessage.js';

const NOTE_KEY = '$note';
const EMPTY_ID_CODE = 'emptyId';
const BAD_ID_CODE = 'badId';
const NO_CHAIN = [];
const STRING_TYPE = 'string';

function messageFor(code, id, messages)
{
    const found = {
        code,
        id,
        template: '',
        chain: NO_CHAIN,
    };
    return ExtendsMessage(found, messages);
}

export class EntryTemplates
{
    // `kind` is one `kinds` entry of the templates file; `messages` its plain problem texts.
    // A kind's own `idPattern` wins, as tag ids hold a colon ("school:frost").
    constructor(kind, messages, idPattern)
    {
        this.kind = kind;
        this.idPattern = new RegExp(kind.idPattern ?? idPattern);
        this.keyField = kind.keyField;
        this.messages = messages;
        this.resolver = new ExtendsResolver(kind.templates);
    }

    TemplateIds()
    {
        return this.resolver.TemplateIds();
    }

    Note(templateId)
    {
        return this.kind.templates[templateId]?.[NOTE_KEY] ?? '';
    }

    TemplateOf(entryValue)
    {
        return entryValue?.[EXTENDS_KEY];
    }

    // The entry with its template's values filled in, or the entry itself when it extends nothing.
    ResolvedValue(entryValue, key)
    {
        if (this.TemplateOf(entryValue) === undefined)
        {
            return entryValue;
        }
        return this.resolver.Resolve(entryValue, key).value;
    }

    // What the entry inherits, or null when it extends no known template.
    Inherited(entryValue)
    {
        if (typeof this.TemplateOf(entryValue) !== STRING_TYPE)
        {
            return null;
        }
        return this.resolver.Inherited(entryValue);
    }

    // Plain messages for an unknown template or a template loop.
    Problems(entryValue, key)
    {
        if (this.TemplateOf(entryValue) === undefined)
        {
            return [];
        }
        const { problems } = this.resolver.Resolve(entryValue, key);
        return problems.map((found) => ExtendsMessage(found, this.messages));
    }

    // The message that stops a new id, or null when its key is free; `taken` holds used keys.
    NewIdProblem(id, takenKey, taken)
    {
        if (id === '')
        {
            return messageFor(EMPTY_ID_CODE, id, this.messages);
        }
        if (!this.idPattern.test(id))
        {
            return messageFor(BAD_ID_CODE, id, this.messages);
        }
        // Windows file names ignore case, so ids that differ only in case clash too.
        const lowerKey = takenKey.toLowerCase();
        if (taken.some((usedKey) => usedKey.toLowerCase() === lowerKey))
        {
            return messageFor(EXTENDS_PROBLEMS.idClash, id, this.messages);
        }
        return null;
    }

    // A joined kind's template resolved to its blocks, one per home, notes dropped.
    Blocks(templateId, key)
    {
        const named = { [EXTENDS_KEY]: templateId };
        return this.resolver.Resolve(named, key).value;
    }

    // The authored shape of a new entry: its id and the template it extends, nothing else.
    // A kind with copyOnCreate starts from a full copy of the template instead.
    NewEntry(id, templateId)
    {
        const entry = {
            [this.keyField]: id,
            [EXTENDS_KEY]: templateId,
        };
        return this.kind.copyOnCreate
            ? this.resolver.Resolve(entry, id).value
            : entry;
    }
}

// Gives every entry the templates and a resolved View; without templates View stays the raw entry.
export function ApplyTemplates(entries, templates)
{
    if (!templates)
    {
        return;
    }
    for (const entry of entries)
    {
        entry.templates = templates;
        entry.View = () => templates.ResolvedValue(entry.Read(), entry.key);
    }
}

// The section's EntryTemplates, or null when the section names no templates kind.
export async function LoadEntryTemplates(section, templateSource, store)
{
    if (!section.templates || !templateSource?.file)
    {
        return null;
    }
    await store.Load(templateSource.file);
    const file = store.Root(templateSource.file);
    return new EntryTemplates(file.kinds[section.templates], file.messages, file.idPattern);
}
