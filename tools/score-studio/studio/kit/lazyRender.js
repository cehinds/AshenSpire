// Draws heavy node content only when the node scrolls into view, through one shared observer.
// The observer factory is a parameter so a test can drive it; null means draw at once.

/**
 * A lazy renderer: Watch(node, draw) draws once when visible; Reset forgets every pending node;
 * ForgetWithin(root) forgets only those inside root; ForgetDetached those no longer in the page.
 */
export function CreateLazyRenderer(createObserver)
{
    const pending = new Map();
    let observer = null;

    function onIntersect(entries)
    {
        for (const entry of entries)
        {
            const draw = pending.get(entry.target);
            if (!entry.isIntersecting || !draw)
            {
                continue;
            }
            pending.delete(entry.target);
            observer?.unobserve(entry.target);
            draw();
        }
    }

    function forgetWhere(matches)
    {
        for (const node of [...pending.keys()].filter(matches))
        {
            pending.delete(node);
            observer?.unobserve(node);
        }
    }

    return {
        Watch(node, draw)
        {
            if (!createObserver)
            {
                draw();
                return;
            }
            observer ??= createObserver(onIntersect);
            pending.set(node, draw);
            observer.observe(node);
        },
        ForgetWithin(root)
        {
            forgetWhere((node) => root.contains(node));
        },
        ForgetDetached()
        {
            forgetWhere((node) => !node.isConnected);
        },
        Reset()
        {
            pending.clear();
            observer?.disconnect();
            observer = null;
        },
    };
}
