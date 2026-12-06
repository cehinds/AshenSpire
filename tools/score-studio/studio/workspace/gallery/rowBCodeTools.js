// Row B's code tools strip: renders visible Code tool buttons and syncs enabled/active states
// through the host passed in by Row B (kept DOM-only so pure tests import it without Studio state).
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowBConfig.js';
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { MakeComponent } from '../kit/components.js';
import { El } from '../kit/el.js';

const { codeTools } = rowB;
const { classes, attributes } = codeTools;
const { tags } = kit;
const rendered = new Map();
let activeHost = null;
let stopSubscription = null;

function buildButton(tool)
{
    const button = tool.component
        ? MakeComponent(tool.component)
        : El(tags.button, classes.button, tool.icon);
    if (tool.danger)
    {
        button.classList.add(classes.danger);
    }
    button.classList.add(classes.tool);
    button.dataset[attributes.toolId] = tool.id;
    const tip = StudioText(`${codeTools.textPrefix}${tool.id}`);
    button.title = tip;
    button.setAttribute(attributes.ariaLabel, tip);
    button.addEventListener(rowB.events.mouseDown, (event) => event.preventDefault());
    button.addEventListener(DomEvent.Click, () => activeHost?.run?.(tool.id));
    rendered.set(tool.id, { button, tool });
    return button;
}

function buildCaret()
{
    const caret = El(tags.button, classes.caret, codeTools.caretGlyph);
    caret.title = StudioText(codeTools.recentPlacesKey);
    caret.disabled = true;
    return caret;
}

/** Updates enabled, active (.on) and aria-pressed state on every rendered Code toolbar button. */
export function PaintCodeTools()
{
    for (const [id, entry] of rendered.entries())
    {
        const state = activeHost?.state?.(id) ?? { enabled: false, active: false };
        entry.button.disabled = !state.enabled;
        entry.button.classList.toggle(classes.on, Boolean(state.active));
        if (entry.tool.toggle)
        {
            entry.button.setAttribute(attributes.ariaPressed, String(Boolean(state.active)));
        }
    }
}

/** The tools to draw: hidden ones skipped, and no separator first, last or doubled. */
export function VisibleCodeTools(tools)
{
    const shown = tools.filter(tool => !tool.hidden);
    return shown.filter((tool, index) =>
    {
        const previous = shown[index - 1];
        const lonely = !previous || previous.separator || index === shown.length - 1;
        return !(tool.separator && lonely);
    });
}

/** The strip: wired Code tools and separators, synced via `host` ({ run, state, subscribe }). */
export function BuildCodeTools(host = null)
{
    rendered.clear();
    stopSubscription?.();
    stopSubscription = null;
    activeHost = host;
    const bar = El(tags.span, classes.bar);
    for (const tool of VisibleCodeTools(codeTools.tools))
    {
        if (tool.separator)
        {
            bar.append(El(tags.span, classes.separator));
            continue;
        }
        bar.append(buildButton(tool));
        if (tool.split)
        {
            bar.append(buildCaret());
        }
    }
    stopSubscription = activeHost?.subscribe?.(PaintCodeTools) ?? null;
    PaintCodeTools();
    return bar;
}
