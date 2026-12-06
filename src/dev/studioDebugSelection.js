// Selection sync, the game's half: a press on a game object tells Studio which object it is, and
// the objects Studio has selected are outlined wherever they show in the fight. Nothing here
// names a card, an enemy or a screen; the objects are studioDebugTargets.json.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import {
    DescribeTarget,
    FindTarget,
    TargetsOfKind,
    WatchPathOf,
} from './studioDebugInspect.js';

const { toGame, toStudio } = protocol.selection;
const {
    defaultLinked,
    ignoreKinds,
    mark,
    pickEvent,
    primaryButton,
} = protocol.selection;
const STYLE_TAG = 'style';
const CAPTURE = true;
const NO_FRAME = 0;
const NO_ITEMS = 0;
const ignored = new Set(ignoreKinds);

function ensureStyle(doc)
{
    if (doc.getElementById(mark.styleId))
    {
        return;
    }
    const style = doc.createElement(STYLE_TAG);
    style.id = mark.styleId;
    style.textContent = mark.rule;
    doc.head.append(style);
}

function markedElements(doc)
{
    return [...doc.querySelectorAll(`[${mark.attribute}]`)];
}

function wantedTargets(doc, combat, wanted)
{
    return wanted.flatMap((entry) => TargetsOfKind(doc, entry.kind)
        .filter((target) => DescribeTarget(combat, target).hit.id === entry.id));
}

/** Sets selection up on `win`. `combat()` is the fight now; `post` sends to Studio. */
export function CreateSelection({ win, post, combat })
{
    const state = {
        linked: defaultLinked,
        wanted: [],
        frame: NO_FRAME,
        observer: null,
    };

    function paint()
    {
        state.frame = NO_FRAME;
        markedElements(win.document).forEach((element) => element.removeAttribute(mark.attribute));
        if (!state.linked || state.wanted.length === NO_ITEMS)
        {
            return;
        }
        ensureStyle(win.document);
        wantedTargets(win.document, combat(), state.wanted)
            .forEach((target) => target.element.setAttribute(mark.attribute, ''));
    }

    function schedule()
    {
        if (state.frame === NO_FRAME)
        {
            state.frame = win.requestAnimationFrame(paint);
        }
    }

    // The fight redraws its hand and combatants, so a new element is marked as it appears.
    function watchDocument()
    {
        if (state.observer || !win.MutationObserver)
        {
            return;
        }
        state.observer = new win.MutationObserver(() =>
        {
            if (state.wanted.length > NO_ITEMS)
            {
                schedule();
            }
        });
        state.observer.observe(win.document.body, {
            childList: true,
            subtree: true,
        });
    }

    function pick(event)
    {
        if (!state.linked || event.button !== primaryButton)
        {
            return;
        }
        const target = FindTarget(event.target);
        if (!target || ignored.has(target.kind))
        {
            return;
        }
        post(toStudio.pick, {
            hit: DescribeTarget(combat(), target).hit,
            watch: WatchPathOf(combat(), target),
        });
    }

    win.addEventListener(pickEvent, pick, CAPTURE);

    return {
        handlers: {
            [toGame.link]: (payload) =>
            {
                state.linked = Boolean(payload?.on);
                schedule();
            },
            [toGame.highlight]: (payload) =>
            {
                state.wanted = Array.isArray(payload?.targets)
                    ? payload.targets
                    : [];
                watchDocument();
                schedule();
            },
        },
        // The fight changed: read which element is which again.
        Refresh()
        {
            if (state.wanted.length > NO_ITEMS)
            {
                schedule();
            }
        },
    };
}
