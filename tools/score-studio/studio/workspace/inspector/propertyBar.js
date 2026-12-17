import config from './propertyBar.json' with { type: 'json' };
import design from './inspectorDesigner.json' with { type: 'json' };
import gallery from '../config/galleryConfig.js';
import { OnGallerySelectionChanged } from '../../gallerySelection.js';
import { DomAttr, DomEvent, DomTag, KeyName } from '../../kit/dom.js';
import { El, Pixels } from '../kit/el.js';
import { Button, Feedback, Input } from '../authorControls.js';
import { BatchLabel, EditSelection } from './batchCards.js';
import { CardScoreSnapshot } from './fieldContribution.js';
import { UpdateScoreSummary } from './fieldWeightChip.js';
import { AddCategories } from './propertyCategories.js';
import { InspectedCard, InspectorPin, InspectorTarget } from './inspectorState.js';

const {
    classes,
    words,
    selectors,
    space,
} = config;
let selectionBar;
let sizes;

// The stack scrolls as one, so its sticky controls and keyboard reveal area need the
// actual height after wrapping, zooming or changing the interface density.
function measure(body, bar)
{
    sizes?.disconnect();
    const head = body.parentElement?.querySelector(selectors.head);
    if (!head || !globalThis.ResizeObserver)
    {
        return;
    }
    const { offset } = config;
    let observed;
    sizes = new ResizeObserver(() =>
    {
        const stack = body.closest(selectors.scroll);
        if (!stack)
        {
            return;
        }
        if (observed !== stack)
        {
            observed = stack;
            sizes.observe(stack);
        }
        const top = head.offsetHeight;
        const tools = top + bar.offsetHeight;
        const total = tools + (body.querySelector(selectors.designer)?.offsetHeight ?? 0);
        stack.style.setProperty(offset.head, Pixels(top));
        stack.style.setProperty(offset.tools, Pixels(tools));
        stack.style.setProperty(offset.content, Pixels(total));
        stack.classList.toggle(offset.short, stack.clientHeight < total + offset.minSpace);
    });
    sizes.observe(head);
    sizes.observe(bar);
}

function selectedButtons()
{
    if (!selectionBar?.isConnected)
    {
        return;
    }
    selectionBar.replaceChildren();
    for (const kind of Object.keys(config.kindNames))
    {
        const text = BatchLabel(kind);
        if (text)
        {
            selectionBar.append(Button(
                text,
                () => EditSelection(kind),
                design.classes.button,
            ));
        }
    }
}

function clear(body)
{
    for (const node of body.querySelectorAll(selectors.hidden))
    {
        node.classList.remove(
            classes.hidden,
            classes.match,
            classes.open,
        );
    }
}

function matches(node, query)
{
    const controls = [...node.querySelectorAll(selectors.fields)];
    const labels = controls.flatMap(
        child => [
            child.getAttribute(DomAttr.ariaLabel),
            child.title,
            child.value,
        ],
    );
    const text = [node.textContent, ...labels].join(space).toLowerCase();
    return text.includes(query);
}

function filterSection(section, query)
{
    const holder = section.querySelector(selectors.children);
    if (!holder)
    {
        return;
    }
    let heading;
    let all;
    for (const node of holder.children)
    {
        if (node.matches(selectors.label))
        {
            heading = node;
            all = matches(heading, query);
            heading.classList.add(
                all
                    ? classes.match
                    : classes.hidden,
            );
            continue;
        }
        const show = all || matches(node, query);
        node.classList.add(
            show
                ? classes.open
                : classes.hidden,
        );
        if (show)
        {
            heading?.classList.remove(classes.hidden);
            node.classList.toggle(classes.match, !all);
        }
    }
    section.classList.toggle(classes.hidden, !section.querySelector(selectors.active));
}

function filter(
    body,
    search,
    status,
)
{
    clear(body);
    const query = search.value.trim().toLowerCase();
    if (!query)
    {
        status.textContent = '';
        return;
    }
    for (const section of body.querySelectorAll(selectors.section))
    {
        filterSection(section, query);
    }
    for (const section of body.querySelectorAll(selectors.character))
    {
        section.classList.add(
            matches(section, query)
                ? classes.match
                : classes.hidden,
        );
    }
    const count = body.querySelectorAll(selectors.active).length;
    status.textContent = count
        ? String(count)
        : words.empty;
}

function jump(body)
{
    const first = body.querySelector(selectors.active);
    if (first)
    {
        const target = first.matches(selectors.label)
            ? first
            : first.querySelector(selectors.jump) ?? first;
        target.scrollIntoView(config.scroll);
        target.focus();
    }
}

function searchBox(body, bar)
{
    const search = Input('', config.search);
    const status = Feedback();
    status.className = classes.stat;
    search.classList.add(classes.filter);
    search.placeholder = words.find;
    search.title = words.searchHelp;
    search.setAttribute(DomAttr.ariaLabel, words.find);
    search.addEventListener(DomEvent.Input, () =>
        filter(
            body,
            search,
            status,
        ));
    search.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.key === KeyName.Escape && search.value)
        {
            event.preventDefault();
            event.stopPropagation();
            search.value = '';
            search.dispatchEvent(new Event(DomEvent.Input));
        }
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            event.stopPropagation();
            jump(body);
        }
    });
    bar.append(search, status);
    return search;
}

function summary(
    body,
    bar,
    reveal,
)
{
    const card = InspectedCard();
    if (!card || InspectorTarget()?.kind !== gallery.kinds.card)
    {
        return;
    }
    const button = Button(
        '',
        () =>
        {
            clear(body);
            bar.querySelector(config.selectors.search).value = '';
            bar.querySelector(config.selectors.status).textContent = '';
            const label = body.querySelector(selectors.score);
            reveal(label);
            if (label?.matches(selectors.expand))
            {
                label.click();
            }
            label?.scrollIntoView(config.scroll);
            label?.focus();
        },
        [design.classes.button, classes.summary].join(space),
    );
    button.title = words.showParts;
    button.disabled = !body.querySelector(selectors.score);
    bar.append(button);
    UpdateScoreSummary(body, CardScoreSnapshot(card));
}

function revealButton(bar)
{
    const target = InspectorTarget();
    if (!target)
    {
        return;
    }
    const button = Button(
        config.reveal,
        async () =>
        {
            const { RevealCurrent } = await import('../gallery/galleryGrid.js');
            RevealCurrent(target);
        },
        [design.classes.button, classes.reveal].join(space),
    );
    button.title = [words.reveal, target.id].join(config.separator);
    button.setAttribute(DomAttr.ariaLabel, words.reveal);
    bar.append(button);
}

/**
 * Search the mounted Inspector without changing saved section order or fold preferences.
 * @param {HTMLElement} body Inspector content.
 * @param {HTMLElement} bar Inspector toolbar.
 * @param {string} workspace Layout name.
 */
export function AddPropertyTools(
    body,
    bar,
    workspace,
)
{
    revealButton(bar);
    measure(body, bar);
    const toolbar = El(DomTag.Div, classes.toolbar);
    if (InspectorPin())
    {
        toolbar.append(El(
            DomTag.Strong,
            classes.label,
            words.pinned,
        ));
    }
    const search = searchBox(body, toolbar);
    bar.append(toolbar);
    const reveal = AddCategories(
        body,
        bar,
        workspace,
        search,
    );
    summary(
        body,
        toolbar,
        reveal,
    );
    if (!selectionBar)
    {
        OnGallerySelectionChanged(selectedButtons);
    }
    selectionBar = El(DomTag.Div, classes.selection);
    bar.append(selectionBar);
    selectedButtons();
}
