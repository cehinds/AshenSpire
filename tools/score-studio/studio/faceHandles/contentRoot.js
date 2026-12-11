// Opens one Game rules file in the content editor and hands back its draft root, so every hand
// handle writes the same draft the Game rules fields edit. A change marks the project unsaved,
// reaches the live faces and the Playtest, and refreshes the section the Inspector shows.
import {
    ContentEditorStore,
    RedrawContentSection,
} from '../../contentEditor/contentEditor.js';
import { GetFieldValue } from '../../contentEditor/fieldPaths.js';
import { OpenGameRules } from '../gameRulesHost.js';
import config from './contentRoot.json' with { type: 'json' };

const pending = new Map();
const lastRun = new Map();

function refreshNow(sectionId)
{
    lastRun.set(sectionId, Date.now());
    pending.delete(sectionId);
    RedrawContentSection(sectionId);
}

// A drag changes the file many times a second; the open section redraws at most once per window.
function refreshThrottled(sectionId)
{
    if (!sectionId || pending.has(sectionId))
    {
        return;
    }
    const wait = Math.max(0, config.refreshMs - (Date.now() - (lastRun.get(sectionId) ?? 0)));
    pending.set(sectionId, setTimeout(() => refreshNow(sectionId), wait));
}

/** The root a path names inside a file, plus a way to say it changed. */
export async function OpenFileRoot(file, rootPath, sectionId)
{
    await OpenGameRules();
    const store = await ContentEditorStore();
    await store.Load(file);
    return {
        root: () => GetFieldValue(store.Root(file), rootPath),
        changed: () =>
        {
            store.MarkChanged(file);
            refreshThrottled(sectionId);
        },
    };
}
