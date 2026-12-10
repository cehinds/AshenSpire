// When a pane sits in a tab whose label already says its title, the pane head repeats it; this
// rule says whether the head should still show the title text.

function normalized(text)
{
    return String(text ?? '').trim().toLowerCase();
}

/** True when the head shows the title: the pane has no tab, or its tab label differs. */
export function ShowsPaneTitle({
    title,
    tabLabel,
})
{
    if (tabLabel === null || tabLabel === undefined)
    {
        return true;
    }
    return normalized(title) !== normalized(tabLabel);
}
