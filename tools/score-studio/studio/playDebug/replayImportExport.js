// File > Import / export for replays: download them as JSON, or import a file of them. Hidden
// controls carry each action, as the dialog's rows expect.
import config from './playWatch.json' with { type: 'json' };
import { DomEvent } from '../kit/dom.js';
import { WorkspaceToast } from '../workspace/kit/toast.js';
import {
    ImportReplays,
    Replays,
    ReplaysDocument,
} from './replayStore.js';
import { ReplayWords } from './playWatchWords.js';

const { replay } = config;
const NO_ACTION = null;
const NO_TEXT = '';
const PROBLEM_JOIN = ' ';
const LINK_TAG = 'a';
const FIRST = 0;
const NO_ITEMS = 0;

function toast(key, tokens)
{
    WorkspaceToast(ReplayWords(`import.${key}`, tokens), NO_ACTION);
}

async function importFile(file)
{
    let parsed;
    try
    {
        parsed = JSON.parse(await file.text());
    }
    catch (error)
    {
        toast('badJson', { error: error.message });
        return;
    }
    const result = ImportReplays(parsed);
    if (!result)
    {
        toast('notReplays');
        return;
    }
    toast('imported', {
        added: result.added,
        replaced: result.replaced,
    });
    if (result.problems.length > NO_ITEMS)
    {
        toast('skipped', { problems: result.problems.join(PROBLEM_JOIN) });
    }
}

function downloadReplays()
{
    const text = JSON.stringify(ReplaysDocument(Replays()), null, replay.indent);
    const link = document.createElement(LINK_TAG);
    link.href = URL.createObjectURL(new Blob([text], { type: replay.mime }));
    link.download = replay.fileName;
    link.click();
    URL.revokeObjectURL(link.href);
}

/** Wires the hidden controls the Import / export dialog's Replays row clicks. */
export function WireReplayImportExport()
{
    const input = document.getElementById(replay.importId);
    input?.addEventListener(DomEvent.Change, async () =>
    {
        const file = input.files?.[FIRST];
        input.value = NO_TEXT;
        if (file)
        {
            await importFile(file);
        }
    });
    document.getElementById(replay.downloadId)?.addEventListener(DomEvent.Click, downloadReplays);
}
