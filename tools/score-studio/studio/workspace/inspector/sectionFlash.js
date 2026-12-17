// The short "Applied" and "Undone" state of a section's tool button: it says what it did for a
// moment, fades, then the tools hide again when there is nothing left to apply or undo.
import tools from '../config/sectionTools.json' with { type: 'json' };
import { RedrawInspector } from './inspectorRedraw.js';

const { flash: config } = tools;
const flashes = new Map();

export const FlashAction = Object.freeze({
    Apply: 'apply',
    Undo: 'undo',
});

function flashKey(sectionId, cardId)
{
    return `${sectionId}|${cardId}`;
}

function nodesOf(key)
{
    return [...document.querySelectorAll(`[${config.dataAttribute}="${key}"]`)];
}

function fade(key)
{
    nodesOf(key).forEach((node) =>
    {
        node.style.transition = `${config.transitionProperty} ${config.fadeMs}ms`;
        node.style.opacity = config.fadeOpacity;
    });
}

function finish(key)
{
    flashes.delete(key);
    RedrawInspector();
}

/** The action the section's tools are flashing for this card, or undefined. */
export function FlashOf(sectionId, cardId)
{
    return flashes.get(flashKey(sectionId, cardId))?.action;
}

/** The attribute value that lets the fade find this section's flashing buttons. */
export function FlashMark(sectionId, cardId)
{
    return flashKey(sectionId, cardId);
}

/** Starts the flash: it holds for holdMs, fades for fadeMs, then the inspector redraws. */
export function StartFlash(sectionId, cardId, action)
{
    const key = flashKey(sectionId, cardId);
    const own = flashes.get(key);
    if (own)
    {
        clearTimeout(own.holdTimer);
        clearTimeout(own.fadeTimer);
    }
    const entry = { action };
    entry.holdTimer = setTimeout(() =>
    {
        fade(key);
        entry.fadeTimer = setTimeout(() => finish(key), config.fadeMs);
    }, config.holdMs);
    flashes.set(key, entry);
    RedrawInspector();
}

/** Flashes a button's pressed look for pressedMs (the code button while the view opens). */
export function PressFor(button)
{
    button.classList.add(config.pressedClass);
    setTimeout(() => button.classList.remove(config.pressedClass), config.pressedMs);
}
