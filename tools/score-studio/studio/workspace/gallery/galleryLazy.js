// Fills the box and list facts of a tile only when it nears the viewport, through one observer
// with the same margin the faces use, so the first paint of a view does not price every card.
import gallery from '../config/gallery.json' with { type: 'json' };
import { CreateLazyRenderer } from '../../kit/lazyRender.js';

const observerOptions = { rootMargin: gallery.limits.faceMargin };
const lazyFacts = CreateLazyRenderer(
    typeof IntersectionObserver === 'function'
        ? callback => new IntersectionObserver(callback, observerOptions)
        : null,
);

/** Calls fill() once when the node nears the viewport (at once with no observer). */
export function FillWhenNear(node, fill)
{
    lazyFacts.Watch(node, fill);
}

/** Forgets the tiles waiting inside a holder about to be redrawn; other sections keep theirs. */
export function ForgetWaitingFillsIn(holder)
{
    lazyFacts.ForgetWithin(holder);
}

/** Forgets the waiting tiles of holders that were thrown away (no longer in the page). */
export function ForgetDetachedFills()
{
    lazyFacts.ForgetDetached();
}

/** Forgets every tile still waiting; a redraw of the whole gallery calls it first. */
export function ForgetAllWaitingFills()
{
    lazyFacts.Reset();
}
