// Writes the Game rules files drafted in the workspace to the game: through the editor server
// when it runs, else as one downloaded file the owner places in the repo.
import apiConfig from '../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../contentEditor/contentApi.js';
import { state } from './studioState.js';
import { SaveDraft } from './draft.js';
import { StudioText } from '../studioText.js';
import { Toast } from './toast.js';

const DOWNLOAD_NAME = 'game-rules-files.json';
const DOWNLOAD_TYPE = 'application/json';
const JSON_INDENT = 2;
const KEEP_AUTO_NAMES_OFF = Object.freeze({ autoName: false });
const ExportText = Object.freeze({
    written: 'projects.gameRules.written',
    downloaded: 'projects.gameRules.downloaded',
    failed: 'projects.gameRules.failed',
});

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

async function writeThroughServer(api, paths)
{
    for (const path of paths)
    {
        // Checked against the text the draft was taken from, so a changed file conflicts.
        const base = state.gameContentBases[path] ?? await api.ReadFile(path);
        await api.SaveFile(
            path,
            state.gameContent[path],
            base,
        );
        delete state.gameContent[path];
        delete state.gameContentBases[path];
    }
    SaveDraft(KEEP_AUTO_NAMES_OFF);
}

function download(paths)
{
    const files = Object.fromEntries(paths.map(path => [
        path,
        state.gameContent[path],
    ]));
    const blob = new Blob(
        [JSON.stringify(files, null, JSON_INDENT)],
        { type: DOWNLOAD_TYPE },
    );
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = DOWNLOAD_NAME;
    link.click();
    URL.revokeObjectURL(link.href);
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
            Toast(StudioText(ExportText.written, { count: paths.length }));
        }
        else
        {
            download(paths);
            Toast(StudioText(ExportText.downloaded, { count: paths.length }));
        }
    }
    catch (error)
    {
        Toast(StudioText(ExportText.failed, { message: error.message }));
        return 0;
    }
    return paths.length;
}
