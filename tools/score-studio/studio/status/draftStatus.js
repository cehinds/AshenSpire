// The draft status: the words the Studio's draft pill already shows (saved, unsaved changes).
/** options.pillId: the draft pill's element id. */
export function Create({ document, options })
{
    return () => document.getElementById(options.pillId)?.textContent;
}
