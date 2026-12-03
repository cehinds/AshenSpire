// What the local server says about the local deploy: active or stock, how many lists, which merge
// strategy. One copy for the topbar pill, the Run label and the Deploy & Lists pane.
import { GetLocalDeploy } from './deployClient.js';

const listeners = new Set();
const NO_LISTS = 0;
let status = {
    loaded: false,
    unavailable: false,
    active: false,
    listCount: NO_LISTS,
    mergeStrategy: null,
};

function publish(next)
{
    status = {
        ...next,
        loaded: true,
    };
    listeners.forEach(listener => listener(status));
}

export function DeployStatus()
{
    return status;
}

/** Calls `listener(status)` on every change; returns the function that stops it. */
export function OnDeployStatusChanged(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Takes the summary a deploy or reset answered, without asking the server again. */
export function ApplyDeploySummary(summary)
{
    const listCount = summary?.listCount ?? NO_LISTS;
    publish({
        unavailable: false,
        active: listCount > NO_LISTS,
        listCount,
        mergeStrategy: summary?.mergeStrategy ?? null,
    });
}

/** Asks the server; an unavailable server leaves the status unavailable, never throws. */
export async function RefreshDeployStatus()
{
    const answer = await GetLocalDeploy();
    if (!answer.ok)
    {
        publish({
            unavailable: answer.unavailable,
            active: false,
            listCount: NO_LISTS,
            mergeStrategy: null,
        });
        return status;
    }
    const summary = answer.data.summary;
    publish({
        unavailable: false,
        active: Boolean(answer.data.active),
        listCount: summary?.listCount ?? NO_LISTS,
        mergeStrategy: summary?.mergeStrategy ?? null,
    });
    return status;
}
