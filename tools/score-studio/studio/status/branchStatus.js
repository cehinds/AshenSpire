// The current Git branch: the words the topbar's branch button already shows.
/** options.buttonId: the branch button's element id. */
export function Create({ document, options })
{
    return () => document.getElementById(options.buttonId)?.textContent;
}
