// The shared parent mapping lives in config/labelParents.json. With a writable local server that
// file is the only source (read on start, saved through the content API a moment after each
// change, this browser's copy dropped once it is saved). Without one, this browser's copy is used.
import rules from '../../config/labelRules.json' with { type: 'json' };
import contentApiConfig from '../../../../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../../../../contentEditor/contentApi.js';
import { StudioText } from '../../../../studioText.js';
import { isLocalServer } from '../../../studioEnv.js';
import { WorkspaceToast } from '../../kit/toast.js';
import { LabelStore } from './labelRuntime.js';

const { keys, storage } = rules;
const TEXT_ROOT = 'workspaceDebug.labels.save';
const api = new ContentApi(contentApiConfig);
let timer = null;
let baseText = '';

function toast(key, tokens)
{
    WorkspaceToast(StudioText(`${TEXT_ROOT}.${key}`, tokens), null);
}

function fileText(mapping)
{
    const shared = JSON.parse(baseText);
    return `${JSON.stringify({
        $note: shared.$note,
        parents: mapping.parents,
        groups: mapping.groups,
    }, null, storage.jsonIndent)}\n`;
}

async function saveMapping()
{
    try
    {
        const text = fileText(LabelStore.Mapping());
        await api.SaveFile(storage.parentsFile, text, baseText);
        baseText = text;
        LabelStore.ClearStoredMapping();
        toast('saved');
    }
    catch (error)
    {
        toast('failed', { error: error.message });
    }
}

function onChange(what)
{
    if (what !== keys.mappingChange)
    {
        return;
    }
    clearTimeout(timer);
    timer = setTimeout(saveMapping, storage.saveDebounceMs);
}

/** Reads the shared file when the server can write it, then keeps it saved. */
export async function InstallLabelParentsSave()
{
    if (!isLocalServer)
    {
        return;
    }
    try
    {
        baseText = await api.ReadFile(storage.parentsFile);
    }
    catch
    {
        return;
    }
    LabelStore.AdoptMapping(JSON.parse(baseText));
    LabelStore.Subscribe(onChange);
}
