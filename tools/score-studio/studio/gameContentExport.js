// Writes the Game rules files drafted in the workspace to the game: through the editor server
// when it runs, else as one downloaded file the owner places in the repo.
import apiConfig from '../contentEditor/contentApi.json' with { type: 'json' };
import exportConfig from './gameContentExport.json' with { type: 'json' };
import { ContentApi } from '../contentEditor/contentApi.js';
import { state } from './studioState.js';
import { SaveDraft } from './draft.js';
import { Notify } from './kit/text.js';
import { Toast } from './toast.js';
import { GameWriters, RunGameWrite } from './projectWriteGuard.js';
import { BuildProjectOverlayForPlay } from './projectOverlayRun.js';

const KEEP_AUTO_NAMES_OFF = Object.freeze({ autoName: false });
const {
    downloadName,
    downloadTag,
    downloadType,
    jsonIndent,
    text: ExportText,
} = exportConfig;

async function serverApi()
{
    const api = new ContentApi(apiConfig);
    try
    {
        await api.ListFolder(apiConfig.offline.probeFolder);
        return api;
    }
    catch
    {
        return null;
    }
}

// A drafted file the game does not have yet reads as no base, and is created on save.
async function readBase(api, path)
{
    try
    {
        return await api.ReadFile(path);
    }
    catch
    {
        return undefined;
    }
}

async function writeThroughServer(api, paths)
{
    try
    {
        for (const path of paths)
        {
            // Checked against the text the draft was taken from, so a changed file conflicts.
            const base = state.gameContentBases[path] ?? await readBase(api, path);
            await api.SaveFile(
                path,
                state.gameContent[path],
                base ?? '',
                base === undefined,
            );
            delete state.gameContent[path];
            delete state.gameContentBases[path];
        }
    }
    finally
    {
        SaveDraft(KEEP_AUTO_NAMES_OFF);
    }
}

function download(paths)
{
    const files = Object.fromEntries(paths.map(path => [
        path,
        state.gameContent[path],
    ]));
    const json = JSON.stringify(
        files,
        null,
        jsonIndent,
    );
    const blob = new Blob(
        [json],
        { type: downloadType },
    );
    const link = document.createElement(downloadTag);
    link.href = URL.createObjectURL(blob);
    link.download = downloadName;
    link.click();
    URL.revokeObjectURL(link.href);
}

/** Playtest and Keep: writes the drafts to the game only when the open project may. */
export async function ExportGameContentForPlay()
{
    return RunGameWrite(
        GameWriters.playtestRebuild,
        ExportGameContent,
        (text) =>
        {
            Toast(text);
            return 0;
        },
        async () =>
        {
            await BuildProjectOverlayForPlay();
            return 0;
        },
    );
}

/** Writes or downloads every drafted Game rules file; resolves to how many were handled. */
export async function ExportGameContent()
{
    const paths = Object.keys(state.gameContent || {});
    if (!paths.length)
    {
        return 0;
    }
    try
    {
        const api = await serverApi();
        if (api)
        {
            await writeThroughServer(api, paths);
            Notify(ExportText.written, { count: paths.length });
        }
        else
        {
            download(paths);
            Notify(ExportText.downloaded, { count: paths.length });
        }
    }
    catch (error)
    {
        Notify(ExportText.failed, { message: error.message });
        return 0;
    }
    return paths.length;
}
