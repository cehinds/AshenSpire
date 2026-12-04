// The card gallery's zoom: the percent its zoom control already shows.
/** options.outputId: the element that holds the percent text. */
export function Create({ document, options })
{
    return () => document.getElementById(options.outputId)?.textContent;
}
