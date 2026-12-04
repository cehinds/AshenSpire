// The current Git branch for the status bar's far right: the last path segment of the name the
// topbar's branch button shows (feature/x gives x), as the mockup does.
const GLYPH_SEPARATOR = ' ';
const PATH_SEPARATOR = '/';

/** The branch name from the button's text (a glyph, a space, then the name; a glyph alone is no branch), last segment only. */
export function BranchName(buttonText)
{
    const text = String(buttonText ?? '').trim();
    const name = text.includes(GLYPH_SEPARATOR)
        ? text.slice(text.indexOf(GLYPH_SEPARATOR) + GLYPH_SEPARATOR.length)
        : '';
    return name.split(PATH_SEPARATOR).pop();
}

/** options.buttonId: the branch button's element id. */
export function Create({ document, options })
{
    return () => BranchName(document.getElementById(options.buttonId)?.textContent);
}
