// The run target the topbar's Run control has chosen, for the Deploy & Lists summary line: its
// stored id, its word, and a signal when the topbar changes it. The topbar owns the choice.
// The default project and every other project each remember their own target, and a project's
// default is the project overlay.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import {
    DeployText,
    Words,
} from './deployText.js';
import { ReadStoredJson, WriteStoredJson } from './studioEnv.js';
import { StudioUi } from './studioState.js';
import {
    GameWriters,
    WritesToGame,
} from './projectWriteGuard.js';

const listeners = new Set();
// A target that writes the game's files runs only where the write guard lets that writer write.
const TARGET_WRITERS = Object.freeze({
    [topbarConfig.actions.featureBranch]: GameWriters.featureBranchDeploy,
});

function inProject()
{
    const session = StudioUi.projectSession;
    return Boolean(session) && !session.IsDefault();
}

function targetShown(target)
{
    if (target.onlyInProject && !inProject())
    {
        return false;
    }
    const writer = TARGET_WRITERS[target.action];
    return !writer || WritesToGame(writer);
}

function storageKey()
{
    return inProject()
        ? topbarConfig.storageKeys.projectTarget
        : topbarConfig.storageKeys.target;
}

/** The run targets the open project may show, in menu order. */
export function RunTargets()
{
    return topbarConfig.targets.filter(targetShown);
}

/** The chosen run target, or the open project's default one. */
export function ActiveRunTarget()
{
    const shown = RunTargets();
    const storedId = ReadStoredJson(storageKey(), null);
    const defaultId = inProject()
        ? topbarConfig.projectDefaultTarget
        : topbarConfig.defaultTarget;
    return shown.find(target => target.id === storedId)
        || shown.find(target => target.id === defaultId)
        || shown[0];
}

/** Keeps the chosen run target for the open project's kind. */
export function StoreRunTarget(targetId)
{
    WriteStoredJson(storageKey(), targetId);
}

/** The word for the chosen run target. */
export function RunTargetLabel()
{
    return DeployText(Words.topbar.targets[ActiveRunTarget().id].label);
}

/** Calls `listener()` after the run target changes; returns the function that stops it. */
export function OnRunTargetChanged(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Tells the listeners the run target changed. */
export function NotifyRunTargetChanged()
{
    listeners.forEach(listener => listener());
}
