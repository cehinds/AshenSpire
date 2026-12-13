import config from './config.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag, InputType, KeyName } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Field } from '../authorControls.js';

const {
    classes,
    formula: words,
    aria,
    symbols,
} = config;

/**
 * Enlarge the existing editor in place so that undo, cursor and draft validation stay live.
 * @param {string} label Accessible name of the source input.
 * @param {HTMLTextAreaElement} source Original formula editor.
 * @returns {HTMLElement} Expandable, labelled formula control.
 */
export function FormulaField(label, source)
{
    const row = El(DomTag.Div, classes.toggle);
    const button = El(DomTag.Button, classes.button);
    button.type = InputType.button;
    source.setAttribute(aria.shortcut, words.shortcut);
    function setExpanded(expanded)
    {
        const action = expanded
            ? words.collapse
            : words.expand;
        source.classList.toggle(classes.expanded, expanded);
        button.textContent = expanded
            ? words.less
            : words.more;
        button.title = [action, words.shortcut].join(symbols.label);
        button.setAttribute(DomAttr.ariaLabel, action);
        button.setAttribute(aria.expanded, String(expanded));
    }
    const toggle = () =>
    {
        setExpanded(!source.classList.contains(classes.expanded));
        source.focus();
    };
    button.onclick = toggle;
    source.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.altKey && event.key === KeyName.Enter)
        {
            event.preventDefault();
            event.stopPropagation();
            toggle();
        }
    });
    setExpanded(false);
    row.append(Field(label, source), button);
    return row;
}
