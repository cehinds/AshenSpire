// Lights, in the Inspector, the fields of the selected card that were changed in this fight: an
// orange mark on the field's row. The Inspector draws itself in many ways, so the marks are laid
// again whenever it changes.
import timing from './liveTiming.json' with { type: 'json' };
import { state } from '../studioState.js';
import { ChangedPathsOf, KIND_CARD, SubscribeLiveChanges } from './liveEditState.js';
import { MarkedFields } from './liveEditModel.js';
import { StudioText } from '../../studioText.js';

const { markClass, fieldMarkAttribute, effectMark } = timing;
const MARK_TIP_KEY = 'workspaceHosted.live.mark.tip';
const FIRST_GROUP = 1;
const NONE = 0;
const effectPattern = new RegExp(effectMark.pattern);
let scheduled = false;

function attributeSelector(attribute, value)
{
    return `[${attribute}="${CSS.escape(String(value))}"]`;
}

function effectIndexes(paths)
{
    return [...new Set(paths
        .map((path) => effectPattern.exec(path)?.[FIRST_GROUP])
        .filter((index) => index !== undefined))];
}

function mark(selector)
{
    document.querySelectorAll(selector).forEach((node) =>
    {
        node.classList.add(markClass);
        node.title = StudioText(MARK_TIP_KEY);
    });
}

function layMarks()
{
    scheduled = false;
    document.querySelectorAll(`.${markClass}`)
        .forEach((node) => node.classList.remove(markClass));
    const paths = ChangedPathsOf(KIND_CARD, state.selectedCardId);
    if (paths.length === NONE)
    {
        return;
    }
    MarkedFields(KIND_CARD, paths)
        .forEach((field) => mark(attributeSelector(fieldMarkAttribute, field)));
    effectIndexes(paths)
        .forEach((index) => mark(attributeSelector(effectMark.attribute, index)));
}

function schedule()
{
    if (!scheduled)
    {
        scheduled = true;
        requestAnimationFrame(layMarks);
    }
}

let installed = false;

/** Starts lighting changed fields. Safe to call once at start. */
export function InstallLiveMarks()
{
    if (installed)
    {
        return;
    }
    installed = true;
    SubscribeLiveChanges(schedule);
    new MutationObserver(schedule).observe(document.body, {
        childList: true,
        subtree: true,
    });
}
