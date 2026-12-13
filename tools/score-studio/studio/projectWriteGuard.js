// One answer to "may this edit write the game's own files?": the registry in
// projectWriteGuard.json says what each writer does in a project other than the default one.
import { PanelSession } from './workspace/instances/storage.js';
import { StudioText } from '../studioText.js';
import { SetContentWriteGate } from '../contentEditor/contentApi.js';
import guardConfig from './projectWriteGuard.json' with { type: 'json' };

const { routes } = guardConfig;
const WRITE_ROUTE = Symbol();

/** The registry's writer ids by name, so a call site never writes the id as a literal. */
export const GameWriters = Object.freeze(
    Object.fromEntries(Object.keys(guardConfig.writers).map(id => [id, id])),
);

let projectSessionSource = () => null;

/** Where the guard reads the open project from; set by studioState so this file needs no DOM. */
export function UseProjectSessionSource(source)
{
    projectSessionSource = source;
}

function writesAllowed()
{
    const session = projectSessionSource();
    return !PanelSession && (!session || session.IsDefault());
}

/** What a writer does now: WRITE_ROUTE in the default project, else its registry route. */
export function GameWriteRoute(writerId)
{
    return writesAllowed()
        ? WRITE_ROUTE
        : guardConfig.writers[writerId].inProject;
}

/** True when the writer writes the game's files now (the default project is open). */
export function WritesToGame(writerId)
{
    return GameWriteRoute(writerId) === WRITE_ROUTE;
}

/** True when the writer keeps its edits in the project snapshot instead of the game files. */
export function KeepsEditsInProject(writerId)
{
    return GameWriteRoute(writerId) === routes.snapshot;
}

/**
 * Runs `write` in the default project. Elsewhere it runs nothing: a refuse route calls
 * `onRefused(text)` and returns its answer, an overlay route returns `onOverlay()`'s answer, a
 * skip or snapshot route returns undefined.
 */
export function RunGameWrite(
    writerId,
    write,
    onRefused = () => undefined,
    onOverlay = () => undefined,
)
{
    const route = GameWriteRoute(writerId);
    if (route === WRITE_ROUTE)
    {
        return write();
    }
    if (route === routes.overlay)
    {
        return onOverlay();
    }
    return route === routes.refuse
        ? onRefused(StudioText(guardConfig.refusedTextKey))
        : undefined;
}

// The one gate every Game content server write passes, so no caller can skip the registry.
SetContentWriteGate(() => RunGameWrite(
    GameWriters.serverContentApi,
    () => null,
    text => text,
));
