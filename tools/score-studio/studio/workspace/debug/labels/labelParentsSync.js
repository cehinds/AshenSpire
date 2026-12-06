// Reads and saves the shared parent mapping file. A save the server refuses as stale (the file
// changed on disk) rereads the file, merges what the user changed into it and saves that next.
import { MergeMappings } from './labelParentsMerge.js';

const NOTHING_KNOWN = {
    parents: {},
    groups: [],
};

/**
 * api: { ReadFile, SaveFile }; store: the label state (Mapping, MappingRevision, HasKeptMapping,
 * KeptBase, AdoptMapping, MergeMapping, ClearStoredMapping); settings: { file, indent };
 * tell(key, tokens) shows a toast.
 */
export function CreateParentsSync({ api, store, settings, tell })
{
    let baseText = '';
    let saving = false;
    let again = false;

    function fileText(mapping)
    {
        const shared = JSON.parse(baseText);
        return `${JSON.stringify({
            $note: shared.$note,
            parents: mapping.parents,
            groups: mapping.groups,
        }, null, settings.indent)}\n`;
    }

    async function saveOnce()
    {
        try
        {
            const revision = store.MappingRevision();
            const text = fileText(store.Mapping());
            await api.SaveFile(settings.file, text, baseText);
            baseText = text;
            store.ClearStoredMapping(revision, JSON.parse(text));
            tell('saved');
            return true;
        }
        catch (error)
        {
            await onFailure(error);
            return false;
        }
    }

    async function reloadAndMerge()
    {
        const base = JSON.parse(baseText);
        baseText = await api.ReadFile(settings.file);
        const shared = JSON.parse(baseText);
        store.MergeMapping(MergeMappings(base, store.Mapping(), shared), shared);
        tell('reloaded');
    }

    async function onFailure(error)
    {
        if (!error.stale)
        {
            tell('failed', { error: error.message });
            return;
        }
        try
        {
            await reloadAndMerge();
        }
        catch (reloadError)
        {
            tell('failed', { error: reloadError.message });
        }
    }

    return {
        /**
         * Reads the file and adopts it as the mapping; throws when it cannot be read. A copy this
         * browser kept (a save that failed) is merged onto the file, and true says it is unsaved.
         */
        async Load()
        {
            baseText = await api.ReadFile(settings.file);
            const shared = JSON.parse(baseText);
            if (!store.HasKeptMapping())
            {
                store.AdoptMapping(shared);
                return false;
            }
            const base = store.KeptBase() ?? NOTHING_KNOWN;
            store.MergeMapping(MergeMappings(base, store.Mapping(), shared), shared);
            return true;
        },
        /**
         * Saves the mapping; true when the file took it. A change made while a save is on its
         * way keeps this browser's copy and is saved right after, never overlapping.
         */
        async Save()
        {
            if (saving)
            {
                again = true;
                return false;
            }
            saving = true;
            const saved = await saveOnce();
            saving = false;
            if (again)
            {
                again = false;
                return this.Save();
            }
            return saved;
        },
    };
}
