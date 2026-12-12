// Datalists of suggested values for text inputs, and the file loads every option source needs.
// Sources are the kit's (formKit/optionSource.js): fixed options, a file, a section or the entry.
import { DataList } from './dom.js';
import { LoadModuleSource } from './formKit/moduleSource.js';
import {
    IsEntrySource,
    SourceFiles,
    SourceFolders,
    SourceItems,
    SourceModules,
    SourceOptions,
} from './formKit/optionSource.js';

const LIST_ID_JOIN = '-';
const SOURCE_KEYS = [
    'suggest',
    'from',
    'tokens',
    'keySuggest',
    'groupSource',
    'events',
    'methods',
    'defaultFrom',
];

function fieldSources(fields)
{
    return fields.flatMap((field) =>
    {
        const own = SOURCE_KEYS.map((key) => field[key]).filter(Boolean);
        const tagSources = (field.tagGroups || []).map((group) => group.source);
        const children = [
            ...(field.fields || []),
            ...Object.values(field.paramInputs || {}),
            ...Object.values(field.paramInputsByParam || {}),
        ];
        return [
            ...own,
            ...tagSources,
            ...fieldSources(children),
        ];
    });
}

export class SuggestionLists
{
    // `host` holds the datalists; ids start with `prefix` and the section id.
    constructor({ host, store, prefix, sectionId, sections })
    {
        this.host = host;
        this.store = store;
        this.sections = sections || [];
        this.idStart = [prefix, sectionId].join(LIST_ID_JOIN);
        this.ids = new Map();
        this.lists = new Map();
    }

    // Loads every file the fields read options from, every file of the folders they name,
    // and every module they read a list from.
    async LoadFor(fields)
    {
        const sources = fieldSources(fields);
        const files = sources.flatMap((source) => SourceFiles(source, this.sections));
        const folders = sources.flatMap((source) => SourceFolders(source, this.sections));
        const modules = sources.flatMap(SourceModules);
        const listed = await Promise.all([...new Set(folders)].map((folder) =>
        {
            return this.store.FolderFiles(folder);
        }));
        const allFiles = new Set([
            ...files,
            ...listed.flat(),
        ]);
        await Promise.all([
            ...[...allFiles].map((file) => this.store.Load(file)),
            ...modules.map(LoadModuleSource),
        ]);
    }

    Options(source, entryValue)
    {
        return SourceOptions(source, {
            store: this.store,
            sections: this.sections,
            entryValue,
        });
    }

    // Each option with the file item it came from, for controls that show an item's words.
    Items(source, entryValue)
    {
        return SourceItems(source, {
            store: this.store,
            sections: this.sections,
            entryValue,
        });
    }

    // The datalist id for a source; an entry source is rebuilt each time, as the entry changes.
    ListId(source, entryValue)
    {
        const cacheKey = JSON.stringify(source);
        const isNew = !this.ids.has(cacheKey);
        if (isNew)
        {
            this.ids.set(cacheKey, [this.idStart, this.ids.size].join(LIST_ID_JOIN));
        }
        const id = this.ids.get(cacheKey);
        if (isNew || IsEntrySource(source))
        {
            const list = DataList(id, this.Options(source, entryValue));
            this.lists.get(id)?.remove();
            this.lists.set(id, list);
            this.host.append(list);
        }
        return id;
    }
}
