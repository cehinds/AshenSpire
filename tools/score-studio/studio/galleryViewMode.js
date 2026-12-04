// The gallery view toggle: compact mockup tiles, or full card faces. One mode for every gallery,
// kept as a class on the body so the CSS can show either look without redrawing a tile.
import viewConfig from './galleryViewMode.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';

const BUTTON_TAG = 'button';
const BUTTON_TYPE = 'button';
const CLASS_SEPARATOR = ' ';
const TITLE_ATTRIBUTE = 'title';
const ARIA_LABEL = 'aria-label';
const { modes, order } = viewConfig;
const buttons = new Set();
let currentMode = viewConfig.default;

function bodyClass(mode)
{
    return `${viewConfig.bodyClassPrefix}${mode}`;
}

function nextMode()
{
    const at = order.indexOf(currentMode);
    return order[(at + 1) % order.length];
}

function syncButton(button)
{
    const upcoming = nextMode();
    button.textContent = modes[currentMode].glyph;
    const title = StudioText(modes[upcoming].titleKey);
    button.setAttribute(TITLE_ATTRIBUTE, title);
    button.setAttribute(ARIA_LABEL, title);
}

function applyMode()
{
    for (const mode of order)
    {
        document.body.classList.toggle(bodyClass(mode), mode === currentMode);
    }
    buttons.forEach(syncButton);
}

/** The mode the galleries show now: "compact" or "faces". */
export function GalleryViewMode()
{
    return currentMode;
}

/** A toolbar button that switches between the two looks. */
export function BuildViewToggle()
{
    const button = document.createElement(BUTTON_TAG);
    button.type = BUTTON_TYPE;
    button.classList.add(...viewConfig.buttonClass.split(CLASS_SEPARATOR));
    button.addEventListener(DomEvent.Click, () =>
    {
        currentMode = nextMode();
        applyMode();
    });
    buttons.add(button);
    applyMode();
    return button;
}
