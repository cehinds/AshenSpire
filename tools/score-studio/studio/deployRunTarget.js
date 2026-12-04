// The run target the topbar's Run control has chosen, for the Deploy & Lists summary line: its
// stored id, its word, and a signal when the topbar changes it. The topbar owns the choice.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import {
    DeployText,
    Words,
} from './deployText.js';
import { ReadStoredJson } from './studioEnv.js';

const listeners = new Set();

/** The word for the stored run target, or the default one. */
export function RunTargetLabel()
{
    const storedId = ReadStoredJson(topbarConfig.storageKeys.target, null);
    const target = topbarConfig.targets.find(candidate => candidate.id === storedId)
        || topbarConfig.targets.find(candidate => candidate.id === topbarConfig.defaultTarget);
    return DeployText(Words.topbar.targets[target.id].label);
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
