// Renders one content editor map field in the fake DOM and reads the drawn tree back as data.
import { CreateFieldRenderers } from '../../tools/score-studio/contentEditor/fieldRenderers.js';
import {
    FieldProblems,
    ProblemSlots,
} from '../../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import { UI_CONFIG } from './content-editor-config.mjs';
import { installDom } from './dom.mjs';

const SCOPE_KEY = 'map';
const ROOT_PATH = '';
const NO_LIST = '';
const DRAWN_ATTRIBUTES = [
    'class',
    'title',
    'type',
    'list',
    'aria-label',
    'hidden',
];

function drawnAttributes(element)
{
    const pairs = DRAWN_ATTRIBUTES
        .filter((name) => element.hasAttribute(name))
        .map((name) => [name, element.getAttribute(name)]);
    return Object.fromEntries(pairs);
}

// The drawn tree as plain data: tag, shown attributes, text, input value and children.
export function DrawnTree(element)
{
    const node = {
        tag: element.tagName.toLowerCase(),
        attributes: drawnAttributes(element),
    };
    if (element.textContent)
    {
        node.text = element.textContent;
    }
    if (element.value !== undefined)
    {
        node.value = String(element.value);
    }
    if (element.checked !== undefined)
    {
        node.checked = Boolean(element.checked);
    }
    node.children = element.children.map(DrawnTree);
    return node;
}

// A render context like ContentSection.FieldContext builds, recording every onChange value.
function mapContext(entryValue, changes, optionsOf)
{
    const problems = new FieldProblems();
    return {
        path: ROOT_PATH,
        onChange: (value) => changes.push(value),
        refresh: () =>
        {},
        listId: () => NO_LIST,
        options: optionsOf,
        entryValue: () => entryValue,
        root: () => undefined,
        kit: UI_CONFIG.formKit,
        problems: problems.Scope(SCOPE_KEY),
        slots: new ProblemSlots(UI_CONFIG.formKit),
    };
}

// Draws `field` for `value`; `run(control, changes)` acts on it inside the fake DOM.
export function WithMapControl(
    field,
    value,
    run,
    optionsOf = () => [],
)
{
    const restore = installDom();
    try
    {
        const renderers = CreateFieldRenderers(UI_CONFIG);
        const changes = [];
        const control = renderers[field.type].Control(
            field,
            value,
            mapContext(value, changes, optionsOf),
        );
        return run(control, changes);
    }
    finally
    {
        restore();
    }
}
