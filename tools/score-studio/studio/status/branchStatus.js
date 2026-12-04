// The current Git branch for the status bar's far right: the last path segment of the branch the
// topbar menu read (feature/x gives x), as the mockup does.
import { CurrentBranch } from '../git/branchState.js';

const PATH_SEPARATOR = '/';

/** The last path segment of a branch name. */
export function BranchName(branch)
{
    return String(branch ?? '').trim().split(PATH_SEPARATOR).pop();
}

export function Create()
{
    return () => BranchName(CurrentBranch());
}
