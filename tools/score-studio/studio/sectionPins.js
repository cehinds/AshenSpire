// A pin on each Properties section head. A pinned section stays open when sections are collapsed.
import pinTable from './sectionPins.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from './studioEnv.js';
import { DomEvent } from './kit/dom.js';

const PRESSED_ATTRIBUTE = 'aria-pressed';

function storedPins()
{
    return ReadStoredJson(pinTable.storage, {});
}

/** True when this section is pinned open. */
export function IsSectionPinned(section)
{
    return storedPins()[section.dataset.section] === true;
}

function pinIcon()
{
    const icon = document.createElementNS(pinTable.svgNamespace, 'svg');
    icon.setAttribute('viewBox', pinTable.svgViewBox);
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(pinTable.svgNamespace, 'path');
    path.setAttribute('d', pinTable.svgPath);
    icon.append(path);
    return icon;
}

function showPinned(section, button, pinned)
{
    button.setAttribute(PRESSED_ATTRIBUTE, String(pinned));
    section.toggleAttribute(pinTable.pinnedAttribute, pinned);
    if (pinned)
    {
        section.open = true;
    }
}

function togglePin(section, button)
{
    const pins = storedPins();
    const pinned = !(pins[section.dataset.section] === true);
    pins[section.dataset.section] = pinned;
    WriteStoredJson(pinTable.storage, pins);
    showPinned(section, button, pinned);
}

function pinButton(section)
{
    const button = document.createElement('button');
    button.type = 'button';
    button.className = pinTable.buttonClass;
    button.title = StudioText(pinTable.tipKey);
    button.append(pinIcon());
    button.addEventListener(DomEvent.Click, event =>
    {
        event.preventDefault();
        event.stopPropagation();
        togglePin(section, button);
    });
    showPinned(section, button, IsSectionPinned(section));
    return button;
}

/** Adds a pin to the end of every Properties section head. */
export function WireSectionPins()
{
    document.querySelectorAll(pinTable.summarySelector).forEach(summary =>
    {
        summary.append(pinButton(summary.parentElement));
    });
}
