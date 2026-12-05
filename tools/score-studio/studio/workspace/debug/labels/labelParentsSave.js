// Sends the parent mapping to the Studio server (a short moment after the last change) so it is
// saved in the config file everyone shares. Without a writable local server nothing is sent; the
// mapping still stays in this browser.
import rules from '../../config/labelRules.json' with { type: 'json' };
import { StudioText } from '../../../../studioText.js';
import { isLocalServer } from '../../../studioEnv.js';
import { WorkspaceToast } from '../../kit/toast.js';
import { LabelStore } from './labelRuntime.js';

const { keys, storage } = rules;
const TEXT_ROOT = 'workspaceDebug.labels.save';
const JSON_TYPE = 'application/json';
const POST = 'POST';
let timer = null;

function toast(key, tokens)
{
    WorkspaceToast(StudioText(`${TEXT_ROOT}.${key}`, tokens), null);
}

async function sendMapping()
{
    try
    {
        const response = await fetch(storage.parentsEndpoint, {
            method: POST,
            headers: { 'Content-Type': JSON_TYPE },
            body: JSON.stringify(LabelStore.Mapping()),
        });
        const answer = await response.json();
        toast(answer.ok
            ? 'saved'
            : 'failed', { error: answer.error ?? '' });
    }
    catch (error)
    {
        toast('failed', { error: error.message });
    }
}

/** Saves the mapping to the server after each change to it (local servers only). */
export function InstallLabelParentsSave()
{
    if (!isLocalServer)
    {
        return;
    }
    LabelStore.Subscribe((what) =>
    {
        if (what !== keys.mappingChange)
        {
            return;
        }
        clearTimeout(timer);
        timer = setTimeout(sendMapping, storage.saveDebounceMs);
    });
}
