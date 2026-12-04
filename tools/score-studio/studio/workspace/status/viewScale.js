// View > Zoom scales the whole Studio frame; View > Text size scales only text. The steps, the
// key map and the menu entries are the mockup's; the text size sheet reads the workspace's own
// stylesheets only, so the game's and the old Studio's CSS keep their sizes.
import kit from '../config/kit.json' with { type: 'json' };
import view from '../config/view.json' with { type: 'json' };
import workspace from '../config/workspace.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { ConfigureKit } from '../kit/kitHost.js';
import { CloseMenu } from '../kit/menu.js';

const { css, ids } = view;
const TEXT = 'workspaceStatus.view';
const FIRST = 0;
const NEXT = 1;
const RESET_DIRECTION = 0;
const NO_TIMER = null;
const NO_ICON = '';
const scale = {
    zoom: view.defaultScale,
    text: view.defaultScale,
    badgeTimer: NO_TIMER,
    afterApply: () => undefined,
};

/** The zoom or text value nearest a step, moved by direction steps and kept in range. */
export function StepIn(steps, value, direction)
{
    const nearest = steps.reduce(
        (best, step, index) => Math.abs(step - value) < Math.abs(steps[best] - value)
            ? index
            : best,
        FIRST,
    );
    return steps[Math.max(FIRST, Math.min(steps.length - NEXT, nearest + direction))];
}

/** A zoom value inside the allowed range. */
export function ClampZoom(value)
{
    return Math.min(view.maxZoom, Math.max(view.minZoom, value));
}

/** A fraction as a whole percent text, such as 1.25 as 125%. */
export function PercentLabel(value)
{
    return StudioText(`${TEXT}.percent`, { percent: Math.round(value * view.percentScale) });
}

/** The frame's zoom now. */
export function CurrentZoom()
{
    return scale.zoom;
}

/** The frame's text scale now. */
export function CurrentTextScale()
{
    return scale.text;
}

/** Lets the shell run its own fitting (the frame's height) after a zoom changes. */
export function ConfigureViewScale(changes)
{
    Object.assign(scale, changes);
}

function frameElement()
{
    return document.getElementById(workspace.frameId);
}

function pixelFontOf(rule)
{
    return rule.style?.fontSize?.match(new RegExp(css.pixelFontPattern));
}

function isWorkspaceSheet(sheet)
{
    const href = sheet.href ?? '';
    const ownerId = sheet.ownerNode?.id;
    return href.includes(css.sheetMarker) || css.extraSheetIds.includes(ownerId);
}

function rulesOf(sheet)
{
    try
    {
        return [...sheet.cssRules];
    }
    catch
    {
        return [];
    }
}

/** The text size CSS: every font size in the workspace's sheets as its size times the scale. */
export function TextScaleRules(sheets)
{
    const rules = [];
    for (const sheet of sheets.filter(isWorkspaceSheet))
    {
        for (const rule of rulesOf(sheet))
        {
            const size = pixelFontOf(rule);
            if (size && rule.selectorText)
            {
                rules.push(
                    `${rule.selectorText} { font-size: calc(${size[NEXT]}px * var(${css.variable}, 1)); }`,
                );
            }
        }
    }
    return rules;
}

/** Writes the text size sheet into the page's head from the workspace's stylesheets. */
export function BuildTextScaleCss()
{
    let style = document.getElementById(ids.textScaleCss);
    if (!style)
    {
        style = El(kit.tags.style);
        style.id = ids.textScaleCss;
    }
    document.head.append(style);
    const frameRule = `${css.frameSelector} { font-size: calc(${css.frameFontPx}px * var(${css.variable}, 1)); }`;
    style.textContent = [frameRule, ...TextScaleRules([...document.styleSheets])].join('\n');
}

/** Puts the zoom and the text scale on the frame. */
export function ApplyView()
{
    const frame = frameElement();
    if (!frame)
    {
        return;
    }
    frame.style.zoom = String(scale.zoom);
    frame.style.setProperty(css.variable, String(scale.text));
    scale.afterApply();
}

/** A short badge that names what changed, such as the new text size. */
export function ShowViewBadge(text)
{
    let badge = document.getElementById(ids.badge);
    if (!badge)
    {
        badge = El(kit.tags.div, view.classes.badge);
        badge.id = ids.badge;
        document.body.append(badge);
    }
    badge.textContent = text;
    badge.hidden = false;
    clearTimeout(scale.badgeTimer);
    scale.badgeTimer = setTimeout(() =>
    {
        badge.hidden = true;
    }, view.badgeMs);
}

/** Zooms the whole Studio to the value. */
export function SetZoom(value)
{
    scale.zoom = value;
    CloseMenu();
    ApplyView();
}

/** Scales every font in the workspace to the value. */
export function SetTextScale(value)
{
    scale.text = value;
    CloseMenu();
    ApplyView();
    ShowViewBadge(StudioText(`${TEXT}.textBadge`, { percent: Math.round(value * view.percentScale) }));
}

function stepZoom(direction)
{
    SetZoom(
        direction === RESET_DIRECTION
            ? view.defaultScale
            : StepIn(view.zoomSteps, scale.zoom, direction),
    );
}

function stepText(direction)
{
    SetTextScale(
        direction === RESET_DIRECTION
            ? view.defaultScale
            : StepIn(view.textSteps, scale.text, direction),
    );
}

function stepEntries(steps, current, setter)
{
    return steps.map(step => ({
        icon: current === step
            ? view.activeGlyph
            : NO_ICON,
        label: PercentLabel(step),
        run: () => setter(step),
    }));
}

function entry(icon, key, hintKey, run)
{
    return {
        icon,
        label: StudioText(`${TEXT}.${key}`),
        hint: StudioText(`${TEXT}.${hintKey}`),
        run,
    };
}

/** The View menu's zoom and text size entries. */
export function ViewMenuItems()
{
    return [
        { head: StudioText(`${TEXT}.zoomHead`) },
        entry('+', 'zoomIn', 'zoomInHint', () => stepZoom(NEXT)),
        entry('−', 'zoomOut', 'zoomOutHint', () => stepZoom(-NEXT)),
        entry('↺', 'zoomReset', 'zoomResetHint', () => stepZoom(RESET_DIRECTION)),
        ...stepEntries(view.zoomSteps, scale.zoom, SetZoom),
        { head: StudioText(`${TEXT}.textHead`) },
        entry('A+', 'textIn', 'textInHint', () => stepText(NEXT)),
        entry('A−', 'textOut', 'textOutHint', () => stepText(-NEXT)),
        entry('↺', 'textReset', 'textResetHint', () => stepText(RESET_DIRECTION)),
        ...stepEntries(view.textSteps, scale.text, SetTextScale),
    ];
}

function onViewKey(event)
{
    const known = event.code in view.keys;
    if (!(event.ctrlKey || event.metaKey) || !known)
    {
        return;
    }
    event.preventDefault();
    const direction = view.keys[event.code];
    if (event.shiftKey)
    {
        stepText(direction);
        return;
    }
    stepZoom(direction);
}

function onViewWheel(event)
{
    if (!(event.ctrlKey || event.metaKey))
    {
        return;
    }
    event.preventDefault();
    const direction = event.deltaY < FIRST
        ? NEXT
        : -NEXT;
    if (event.shiftKey)
    {
        stepText(direction);
        return;
    }
    stepZoom(direction);
}

/** Binds Ctrl+= / - / 0 (Shift for text) and Ctrl+wheel, and tells the kit the zoom. */
export function InstallViewScale()
{
    const frame = frameElement();
    if (!frame)
    {
        return false;
    }
    ConfigureKit({ zoomFactor: () => scale.zoom });
    document.addEventListener(DomEvent.KeyDown, onViewKey);
    frame.addEventListener(view.events.wheel, onViewWheel, { passive: false });
    BuildTextScaleCss();
    ApplyView();
    return true;
}
