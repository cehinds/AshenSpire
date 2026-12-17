// Category filters operate on the mounted groups. Their saved order, folds and visibility
// still belong to the dock and the user's layout.
import config from './propertyBar.json' with { type: 'json' };
import layout from '../config/propertyLayout.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag, KeyName } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button } from '../authorControls.js';
import { NameOf, SectionGroups } from '../panels/panelsSectionsDom.js';
import { CurrentDesign } from './designerModes.js';
import { InspectorTarget } from './inspectorState.js';

const {
    classes,
    selectors,
    words,
    categories,
    all,
} = config;
const remembered = new Map();
let previous;

function categoryFor(
    target,
    design,
    section,
    label,
)
{
    const id = label.dataset[layout.attributes.sectionId] ?? section.dataset.node;
    const scope = label.dataset[layout.attributes.sectionId]
        ? layout.scopes.studio
        : layout.scopes.primary;
    const saved = design?.groups?.[scope]?.find(row => row.id === id)?.category;
    const defaults = config.defaults[target?.kind];
    const category = categories.find(({ value }) =>
        saved
            ? value === saved
            : defaults?.[value]?.includes(id)
    );
    return category ?? { value: id, label: NameOf(label) };
}

function collect(body, target)
{
    const design = CurrentDesign();
    const groups = [];
    for (const section of body.querySelectorAll(selectors.section))
    {
        const rows = section.querySelector(selectors.children);
        if (!rows)
        {
            continue;
        }
        for (const { label, items } of SectionGroups(rows))
        {
            if (!label.hidden)
            {
                const category = categoryFor(
                    target,
                    design,
                    section,
                    label,
                );
                groups.push({
                    section,
                    category,
                    nodes: [label, ...items],
                });
            }
        }
    }
    return groups;
}

function available(groups)
{
    const choices = new Map(groups.map(group => [group.category.value, group.category]));
    const order = new Set([...categories.map(row => row.value), ...choices.keys()]);
    return [all, ...[...order].map(id => choices.get(id)).filter(Boolean)];
}

function display(
    body,
    groups,
    value,
)
{
    body.classList.toggle(classes.focused, Boolean(value));
    for (const node of body.querySelectorAll(selectors.outside))
    {
        node.classList.remove(classes.outside);
    }
    if (!value)
    {
        return;
    }
    const visible = new Set();
    for (const group of groups)
    {
        if (value === group.category.value)
        {
            visible.add(group.section);
        }
        else
        {
            group.nodes.forEach(node => node.classList.add(classes.outside));
        }
    }
    for (const { section } of groups)
    {
        section.classList.toggle(classes.outside, !visible.has(section));
    }
}

function navigate(event, buttons)
{
    const index = buttons.indexOf(event.target);
    const count = buttons.length;
    const next = {
        [KeyName.ArrowLeft]: (index + count - 1) % count,
        [KeyName.ArrowRight]: (index + 1) % count,
        [KeyName.Home]: 0,
        [KeyName.End]: count - 1,
    }[event.key];
    if (next === undefined || event.ctrlKey || event.altKey || event.metaKey)
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    buttons[next].click();
    buttons[next].focus();
}

function toolbar(
    bar,
    options,
    choose,
)
{
    const row = El(DomTag.Div, classes.categories);
    row.setAttribute(DomAttr.role, config.group);
    row.setAttribute(DomAttr.ariaLabel, words.categories);
    const buttons = options.map(option =>
    {
        const button = Button(
            option.label,
            () => choose(option.value),
            classes.category,
        );
        button.value = option.value;
        button.title = option.label;
        return button;
    });
    row.append(...buttons);
    row.addEventListener(DomEvent.KeyDown, event => navigate(event, buttons));
    if (options.length > config.small)
    {
        bar.append(row);
    }
    return buttons;
}

function mark(buttons, value)
{
    for (const button of buttons)
    {
        const active = button.value === value;
        button.setAttribute(DomAttr.ariaPressed, String(active));
        button.tabIndex = active
            ? 0
            : -1;
    }
}

function syncSearch({
    body,
    search,
    key,
    id,
    groups,
    buttons,
})
{
    const update = () =>
    {
        const selected = search.value.trim()
            ? all.value
            : remembered.get(key);
        display(
            body,
            groups,
            selected,
        );
        mark(buttons, selected);
        previous = {
            key,
            id,
            query: search.value,
        };
    };
    search.addEventListener(DomEvent.Input, () =>
    {
        update();
        const scroller = body.closest(selectors.scroll) ?? body;
        scroller.scrollTop = 0;
    });
    if (previous?.key === key && previous.id === id && previous.query)
    {
        search.value = previous.query;
        search.dispatchEvent(new Event(DomEvent.Input));
        return;
    }
    update();
}

/**
 * Keep one keyboard stop for the active category. Search temporarily looks across all groups.
 * @param {HTMLElement} body Mounted Inspector.
 * @param {HTMLElement} bar Inspector toolbar.
 * @param {string} workspace Layout name.
 * @param {HTMLInputElement} search Property search.
 * @returns {Function} Select the category containing a requested group.
 */
export function AddCategories(
    body,
    bar,
    workspace,
    search,
)
{
    const target = InspectorTarget();
    const key = JSON.stringify([workspace, target?.kind]);
    const groups = collect(body, target);
    const options = available(groups);
    const last = remembered.get(key);
    if (options.length <= config.small || !options.some(row => row.value === last))
    {
        remembered.set(key, all.value);
    }
    const buttons = toolbar(
        bar,
        options,
        choice =>
        {
            remembered.set(key, choice);
            search.value = '';
            search.dispatchEvent(new Event(DomEvent.Input));
        },
    );
    syncSearch({
        body,
        search,
        key,
        id: target?.id,
        groups,
        buttons,
    });
    return label =>
    {
        const group = groups.find(entry => entry.nodes.includes(label));
        buttons.find(button => button.value === group?.category.value)?.click();
    };
}
