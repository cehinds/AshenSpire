// Row B's code tools strip, drawn as the mockup draws it so the row keeps its positions. Studio
// has no code editor, so every button is disabled with the not-wired tip and runs nothing.
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowB.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { MakeComponent } from '../kit/components.js';
import { El } from '../kit/el.js';

const { codeTools } = rowB;
const { classes } = codeTools;
const { tags } = kit;
const TIP_SECTION = 'workspaceRowB.codeTools';
const ARIA_LABEL = 'aria-label';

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
    const tip = StudioText(`${TIP_SECTION}.${tool.id}`);
    button.disabled = true;
    button.title = `${tip} · ${StudioText(kit.textKeys.notWired)}`;
    button.setAttribute(ARIA_LABEL, tip);
    return button;
}

function buildCaret()
{
    const caret = El(tags.button, classes.caret, codeTools.caretGlyph);
    caret.title = StudioText(`${TIP_SECTION}.recentPlaces`);
    caret.disabled = true;
    return caret;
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

/** The strip: the mockup's buttons, separators and carets, all disabled. */
export function BuildCodeTools()
{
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
    return bar;
}
