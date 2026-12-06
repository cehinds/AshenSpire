// Opens what an Errors row names: the deck, and the Deck rules input that fixes the break.
import hosted from '../config/hosted.json' with { type: 'json' };
import panelsRender from '../config/panelsRender.json' with { type: 'json' };
import { StudioUi } from '../../studioState.js';
import { DomEvent, KeyName } from '../../kit/dom.js';
import { RevealPane } from './revealPane.js';

const { openProblem } = hosted.terminal;
const NO_TRIES = 0;
const TAB_STOP = 0;
const OPEN_KEYS = Object.freeze([
    KeyName.Enter,
    KeyName.Space,
]);

// The Inspector draws the Deck lists view a moment after it is asked for, so the focus waits.
function focusWhenDrawn(fieldId, triesLeft)
{
    if (StudioUi.deckListPanelUi?.focusRule(fieldId) || triesLeft <= NO_TRIES)
    {
        return;
    }
    requestAnimationFrame(() => focusWhenDrawn(fieldId, triesLeft - 1));
}

/** target is { deckId, fieldId }: selects the deck, shows its rules and focuses the field. */
export function OpenProblem(target)
{
    const panel = StudioUi.deckListPanelUi;
    if (!panel)
    {
        return;
    }
    panel.open(target.deckId);
    RevealPane(panelsRender.propsId);
    focusWhenDrawn(target.fieldId, openProblem.tries);
}

/** Makes an Errors row open its target on a click or Enter; a row with no target stays text. */
export function MakeProblemRowOpen(row, item)
{
    if (!item.target)
    {
        return;
    }
    row.setAttribute('role', openProblem.role);
    row.tabIndex = TAB_STOP;
    row.addEventListener(DomEvent.Click, () => OpenProblem(item.target));
    row.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (OPEN_KEYS.includes(event.key))
        {
            event.preventDefault();
            OpenProblem(item.target);
        }
    });
}
