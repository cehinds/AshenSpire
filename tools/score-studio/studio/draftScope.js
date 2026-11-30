// The draft key's scope: each Studio served under its own folder (one per Pages channel)
// keeps its own draft, while the Studio at the site root keeps the bare key.
const ROOT_SCOPE = '';
const ROOT_ENTRY_AT = 1;

export function DraftScope(pagePath, entryPath)
{
    const entryAt = pagePath.lastIndexOf(entryPath);
    const isRootStudio = entryAt <= ROOT_ENTRY_AT;
    return isRootStudio
        ? ROOT_SCOPE
        : `:${pagePath.slice(0, entryAt)}`;
}
