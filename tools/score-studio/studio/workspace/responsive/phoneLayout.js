// The workspace page's phone layout: the mockup's stacked docks, made to work inside the Studio
// page. The rules are data in config/responsive.json; this only writes them as a media block.
import { ObserveLayout } from '../../kit/coalescedRender.js';
import responsive from '../config/responsive.json' with { type: 'json' };

const RULE_SEPARATOR = '\n';
const DECLARATION_END = ';';
const BLOCK_END = '}';
const { chrome } = responsive;

function paintChromeHeight(frame, body)
{
    const rowsAbove = frame.clientTop + body.offsetTop;
    const height = `${rowsAbove}${chrome.unit}`;
    document.documentElement.style.setProperty(chrome.cssVar, height);
}

// The rows above the docks wrap with the width, so their height is measured, not configured.
function watchChromeHeight()
{
    const frame = document.querySelector(chrome.frameSelector);
    const body = document.querySelector(chrome.bodySelector);
    if (!frame || !body)
    {
        return;
    }
    paintChromeHeight(frame, body);
    ObserveLayout(frame, () => paintChromeHeight(frame, body));
}

function declarationBlock(declarations)
{
    return declarations
        .map((declaration) => `${declaration}${DECLARATION_END}`)
        .join(' ');
}

function ruleText(rule)
{
    return `  ${rule.selector} { ${declarationBlock(rule.declarations)} }`;
}

/** The media query that is true on a phone, as matchMedia and the rules' media block read it. */
export function PhoneMediaQuery()
{
    return `(max-width: ${responsive.phoneMaxWidthPx}px)`;
}

/** The CSS the phone layout adds: one media block holding every rule of the config. */
export function PhoneLayoutCss()
{
    const rules = responsive.rules.map(ruleText);
    const query = `@media ${PhoneMediaQuery()} {`;
    return [query, ...rules, BLOCK_END].join(RULE_SEPARATOR);
}

/** Adds the phone layout's style element to the page head, once. */
export function InstallPhoneLayout()
{
    if (document.getElementById(responsive.styleId))
    {
        return;
    }
    const style = document.createElement('style');
    style.id = responsive.styleId;
    style.textContent = PhoneLayoutCss();
    document.head.append(style);
    watchChromeHeight();
}
