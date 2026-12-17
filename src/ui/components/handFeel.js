// The hand's feel settings (balance.handFeel): scale, lift and ease of the hovered and selected
// card. They are written as variables on each hand strip, so a changed setting shows at once
// without laying the fan out again, and Studio can pin a card in the hover or selected look.
import { balance } from '../../content/balance.js';
import { studioDebugProtocol as protocol } from '../../content/generated/studioDebugProtocol.js';

const HAND_SELECTOR = '.hand';
const CARD_SELECTOR = ':scope > .card';
const NO_CARDS = 0;
const LAST_OFFSET = 1;

let pinMode = null;
let pinIndex = null;
let installed = false;

function feelVariables(feel)
{
    const names = feel.css;
    return [
        [names.hoverScale, feel.hoverScale],
        [names.selectedScale, feel.selectedScale],
        [names.extraLift, feel.extraLiftCardHeights],
        [names.transformMs, String(feel.transformMs) + names.msUnit],
        [names.hoverZ, feel.hoverZ],
        [names.selectedZ, feel.selectedZ],
    ];
}

function applyPin(handEl, feel)
{
    const { attribute, off, firstCard } = feel.pin;
    const cards = [...handEl.querySelectorAll(CARD_SELECTOR)];
    cards.forEach((card) => card.removeAttribute(attribute));
    const mode = pinMode ?? off;
    if (mode === off || cards.length === NO_CARDS)
    {
        return;
    }
    const wanted = pinIndex ?? firstCard;
    const index = Math.min(wanted, cards.length - LAST_OFFSET);
    cards[index].setAttribute(attribute, mode);
}

/** Writes the hand feel settings, and the pinned card, onto one hand strip. */
export function ApplyHandFeel(handEl)
{
    const feel = balance.handFeel;
    feelVariables(feel).forEach(([name, value]) => handEl.style.setProperty(name, String(value)));
    applyPin(handEl, feel);
}

/** Studio's Pin a hand card: a mode (off, hover or selected) and the card's place in the hand. */
export function SetHandPin(mode, index)
{
    pinMode = mode;
    pinIndex = index;
    document.querySelectorAll(HAND_SELECTOR).forEach(ApplyHandFeel);
}

/** Follows a changed setting while the page lives; later calls do nothing. */
export function InstallHandFeel()
{
    if (installed)
    {
        return;
    }
    installed = true;
    globalThis.addEventListener(protocol.liveConfig.refreshEvent, () =>
    {
        document.querySelectorAll(HAND_SELECTOR).forEach(ApplyHandFeel);
    });
}
