// The shared parent mapping lives in config/labelParents.json. With a writable local server that
// file is the only source (read on start, saved through the content API a moment after each
// change, this browser's copy dropped once it is saved). Without one, this browser's copy is used.
import rules from '../../config/labelRules.json' with { type: 'json' };
import contentApiConfig from '../../../../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../../../../contentEditor/contentApi.js';
import { StudioText } from '../../../../studioText.js';
import { isLocalServer } from '../../../studioEnv.js';
import { WorkspaceToast } from '../../kit/toast.js';
import { CreateParentsSync } from './labelParentsSync.js';
import { LabelStore } from './labelRuntime.js';

const { keys, storage } = rules;
const TEXT_ROOT = 'workspaceDebug.labels.save';
let timer = null;

function toast(key, tokens)
{
    WorkspaceToast(StudioText(`${TEXT_ROOT}.${key}`, tokens), null);
}

function onChange(sync, what)
{
    if (what !== keys.mappingChange)
    {
        return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => sync.Save(), storage.saveDebounceMs);
}

/** Reads the shared file when the server can write it, then keeps it saved. */
export async function InstallLabelParentsSave()
{
    if (!isLocalServer)
    {
        return;
    }
    const sync = CreateParentsSync({
        api: new ContentApi(contentApiConfig),
        store: LabelStore,
        settings: {
            file: storage.parentsFile,
            indent: storage.jsonIndent,
        },
        tell: toast,
    });
    let unsaved = false;
    try
    {
        unsaved = await sync.Load();
    }
    catch
    {
        return;
    }
    LabelStore.Subscribe((what) => onChange(sync, what));
    if (unsaved)
    {
        sync.Save();
    }
}
