// Keep for boss phase edits: the changed fields are written into the boss's own file through the
// Game rules editor's store, which is Studio's normal way to save a content file.
import { ContentEditorStore } from '../../contentEditor/contentEditor.js';
import { OpenGameRules } from '../gameRulesHost.js';
import { DefValues } from './liveEditState.js';
import { WriteBossDefs } from './bossWrite.js';

const NOTHING_WRITTEN = Object.freeze({ written: 0, problems: [] });

async function openStore()
{
    return (await ContentEditorStore()) ?? (await OpenGameRules(), ContentEditorStore());
}

/**
 * Writes every changed boss field into its file and saves. Resolves to { written, problems }:
 * problems are the reasons the save refused or the rebuild failed, empty when it all went through.
 */
export async function KeepBossDefs()
{
    const changes = DefValues();
    if (changes.length === 0)
    {
        return NOTHING_WRITTEN;
    }
    const store = await openStore();
    if (!store)
    {
        return NOTHING_WRITTEN;
    }
    return WriteBossDefs(store, changes);
}
