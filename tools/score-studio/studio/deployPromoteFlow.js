// Promote writes the server's deployed snapshot, not the Studio's lists. So the lists the
// confirmation showed are deployed again first, and the repo gets exactly what was confirmed.

/**
 * Posts `manifest`, then promotes `chosen`. `postDeploy` and `postPromote` return the client's
 * { ok, data, error } answer; a failed deploy is returned and nothing is promoted.
 */
export async function PromoteWithCurrentLists({
    manifest,
    chosen,
    postDeploy,
    postPromote,
})
{
    const deployed = await postDeploy(manifest);
    if (!deployed.ok)
    {
        return deployed;
    }
    const promoted = await postPromote(chosen);
    return {
        ...promoted,
        deployed,
    };
}
