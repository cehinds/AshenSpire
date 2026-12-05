// The one New branch flow both menus and the Feature branch deploy use: ask the name in Studio's
// own modal, create the branch from the current one and switch to it on the server, then toast.
// The server checks the name.
import { PostCreateBranch } from '../deployClient.js';
import {
    DeployText,
    Words,
} from '../deployText.js';
import {
    NotifyError,
    NotifySuccess,
} from '../deployNotify.js';
import { AskNewBranchName } from '../gitBranchDialogs.js';

const PageDeps = {
    ask: AskNewBranchName,
    create: PostCreateBranch,
    notifyError: NotifyError,
    notifySuccess: NotifySuccess,
};

async function createNamed(name, onCreated, deps)
{
    const answer = await deps.create(name);
    if (!answer.ok)
    {
        deps.notifyError(
            DeployText(Words.topbar.toasts.failed, { error: answer.error }),
            {
                label: DeployText(Words.topbar.toasts.retry),
                run: () => createNamed(name, onCreated, deps),
            },
        );
        return null;
    }
    deps.notifySuccess(DeployText(Words.topbar.toasts.created, { branch: name }));
    await onCreated?.(name);
    return name;
}

/**
 * Asks for a name (with an optional note above it), creates and switches to the branch, then
 * calls onCreated(name); resolves the name, or null when cancelled or refused.
 */
export async function CreateBranchFromStudio({ onCreated, note = '' } = {}, deps = PageDeps)
{
    const name = await deps.ask(note);
    if (!name)
    {
        return null;
    }
    return createNamed(name, onCreated, deps);
}
