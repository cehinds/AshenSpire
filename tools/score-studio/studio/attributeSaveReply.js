// Reading the save server's answer: a write that landed but whose rebuild failed is not a failed
// write, so the page keeps what it wrote (a backup id, the new files) and only warns.

/** The first rebuild error's message, or null when the rebuild was clean. */
export function RebuildErrorMessage(data)
{
    return data?.errors?.[0]?.message ?? null;
}

/** True when the server wrote files but answered not ok because a rebuild step failed. */
export function SavedButNotRebuilt(httpOk, data)
{
    return Boolean(httpOk) && RebuildErrorMessage(data) !== null;
}
