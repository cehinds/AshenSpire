// Opens what an Errors row names: the deck, and the Deck rules input that fixes the break.
import hosted from '../config/hosted.json' with { type: 'json' };
import panelsRender from '../config/panelsRender.json' with { type: 'json' };
import { state, StudioUi } from '../../studioState.js';
import { CardJsonProblem, OpenCardJson } from '../../cardJsonDialog.js';
import dialog from '../../cardJsonDialog.json' with { type: 'json' };
import { SelectProperty } from '../health/selectProperty.js';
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

function openCard({ cardId, fieldId }, beforeOpen)
{
    const cards = state.cards.filter(card => card?.id === cardId);
    if (cards.length !== 1 || !CardJsonProblem({ [fieldId]: cards[0][fieldId] }))
    {
        return false;
    }
    beforeOpen();
    OpenCardJson(cardId);
    const area = StudioUi.cardJsonDialog.querySelector(dialog.dialog.selectors.text);
    SelectProperty(
        area,
        fieldId,
        dialog.jsonIndent,
    );
    return true;
}

/**
 * Reveal a live deck rule or an invalid card property.
 * @param {object} target Card or deck reference and its field.
 * @param {Function} [beforeOpen] Hide the diagnostics document before focusing the destination.
 * @returns {boolean} Whether a valid target was opened.
 */
export function OpenProblem(target, beforeOpen = () =>
{})
{
    if (target.cardId)
    {
        return openCard(target, beforeOpen);
    }
    const panel = StudioUi.deckListPanelUi;
    if (!panel || !state.customDecks?.some(deck => deck?.id === target.deckId))
    {
        return false;
    }
    beforeOpen();
    panel.open(target.deckId);
    RevealPane(panelsRender.propsId);
    if (target.fieldId)
    {
        focusWhenDrawn(target.fieldId, openProblem.tries);
    }
    return true;
}

/**
 * Bind keyboard and pointer navigation only for errors with a destination.
 * @param {HTMLElement} row Terminal row.
 * @param {object} problem Affected card or deck.
 */
export function MakeProblemRowOpen(row, problem)
{
    if (!problem.target)
    {
        return;
    }
    row.setAttribute('role', openProblem.role);
    row.tabIndex = TAB_STOP;
    row.addEventListener(DomEvent.Click, () => OpenProblem(problem.target));
    row.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (OPEN_KEYS.includes(event.key))
        {
            event.preventDefault();
            OpenProblem(problem.target);
        }
    });
}
