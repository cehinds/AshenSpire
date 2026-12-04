// The current Git branch as the topbar branch menu last read it. The status bar reads it here
// instead of from the button's text. No imports, so it runs in tests.
let current = '';

/** Records the branch the topbar menu read (empty when none is known). */
export function SetCurrentBranch(name)
{
    current = name ?? '';
}

/** The branch the topbar menu last read, or an empty string. */
export function CurrentBranch()
{
    return current;
}
