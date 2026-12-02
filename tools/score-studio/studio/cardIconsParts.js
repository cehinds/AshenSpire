// Small page parts for the Card icons view: elements, a settings row, and drag and drop.
import viewTable from './cardIconsView.json' with { type: 'json' };
import { StudioText } from '../studioText.js';

const { classes } = viewTable;
const DRAG_EFFECT = 'move';
const TEXT_MIME = 'text/plain';
const KIND_CHECKBOX = 'checkbox';
const KIND_NUMBER = 'number';
const KIND_SELECT = 'select';
const KIND_COLOR = 'color';
const INPUT_EVENT = 'input';
const CHANGE_EVENT = 'change';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const GLYPH_VIEW_BOX = '0 0 32 32';
const ENTER_KEY = 'Enter';

// The payload of the drag in flight; the drop targets read it, since the page is one document.
let dragged = null;

/** A new element with a class and any properties set on it. */
export function Make(tag, className = '', properties = {})
{
    const element = document.createElement(tag);
    if (className)
    {
        element.className = className;
    }
    return Object.assign(element, properties);
}

/** The word and hover tip a settings row shows, from the view's words. */
function settingText(spec)
{
    return {
        label: StudioText(`cardIcons.settings.${spec.id}`),
        tip: StudioText(`cardIcons.settings.${spec.id}Tip`),
    };
}

function numberInput(spec, value, onChange)
{
    const input = Make('input', classes.settingInput, {
        type: 'number',
        min: spec.min,
        max: spec.max,
        step: spec.step,
        value,
    });
    input.addEventListener(INPUT_EVENT, () =>
    {
        if (input.value !== '' && Number.isFinite(input.valueAsNumber))
        {
            onChange(input.valueAsNumber);
        }
    });
    return input;
}

function selectInput(spec, value, onChange)
{
    const input = Make('select', classes.settingInput);
    for (const option of spec.options)
    {
        input.append(Make('option', '', {
            value: option,
            textContent: option,
        }));
    }
    input.value = value;
    input.addEventListener(CHANGE_EVENT, () => onChange(input.value));
    return input;
}

function checkboxInput(spec, value, onChange)
{
    const input = Make('input', classes.settingInput, {
        type: KIND_CHECKBOX,
        checked: Boolean(value),
    });
    input.addEventListener(CHANGE_EVENT, () => onChange(input.checked));
    return input;
}

function colorInput(spec, value, onChange)
{
    const input = Make('input', classes.settingInput, {
        type: KIND_COLOR,
        value,
    });
    input.addEventListener(INPUT_EVENT, () => onChange(input.value));
    return input;
}

const InputBuilders = Object.freeze({
    [KIND_NUMBER]: numberInput,
    [KIND_SELECT]: selectInput,
    [KIND_CHECKBOX]: checkboxInput,
    [KIND_COLOR]: colorInput,
});

/** One dense settings row: its label on the left, its control right-aligned. */
export function SettingRow(spec, value, onChange)
{
    const text = settingText(spec);
    const row = Make('label', classes.setting, { title: text.tip });
    row.dataset[viewTable.data.setting] = spec.id;
    const caption = Make('span', classes.settingLabel, { textContent: text.label });
    row.append(caption, InputBuilders[spec.kind](spec, value, onChange));
    return row;
}

/** A section with a title line and a body to fill. */
export function Section(title, tip = '')
{
    const section = Make('section', classes.section);
    const heading = Make('h4', classes.sectionTitle, {
        textContent: title,
        title: tip,
    });
    section.append(heading);
    return section;
}

/** Makes the element draggable carrying the payload; `image` is what the pointer drags. */
export function MakeDraggable(element, payload, image = element)
{
    element.draggable = true;
    element.addEventListener('dragstart', event =>
    {
        dragged = payload;
        event.dataTransfer.effectAllowed = DRAG_EFFECT;
        event.dataTransfer.setData(TEXT_MIME, JSON.stringify(payload));
        event.dataTransfer.setDragImage?.(image, 0, 0);
        image.classList.add(classes.dragging);
    });
    element.addEventListener('dragend', () =>
    {
        dragged = null;
        image.classList.remove(classes.dragging);
    });
}

/** Makes the element take drops of one kind; onDrop gets the payload and the event. */
export function MakeDropTarget(element, kind, onDrop)
{
    element.addEventListener('dragover', event =>
    {
        if (dragged?.kind !== kind)
        {
            return;
        }
        event.preventDefault();
        element.classList.add(classes.dropTarget);
    });
    element.addEventListener('dragleave', () => element.classList.remove(classes.dropTarget));
    element.addEventListener('drop', event =>
    {
        element.classList.remove(classes.dropTarget);
        if (dragged?.kind !== kind)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        onDrop(dragged, event);
    });
}

/** A small SVG of an icon's shape, filled with the text color. */
export function GlyphElement(markup, className = classes.iconGlyph)
{
    const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
    svg.setAttribute('viewBox', GLYPH_VIEW_BOX);
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('fill-rule', 'evenodd');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', className);
    svg.innerHTML = markup;
    return svg;
}

/** A text box that runs onEnter(value) on Enter and clears itself, suggesting from a datalist. */
export function EntryBox(placeholder, listId, onEnter)
{
    const input = Make('input', classes.chipInput, {
        type: 'text',
        placeholder,
    });
    input.setAttribute('list', listId);
    input.addEventListener('keydown', event =>
    {
        if (event.key !== ENTER_KEY || !input.value.trim())
        {
            return;
        }
        event.preventDefault();
        onEnter(input.value.trim());
        input.value = '';
    });
    return input;
}

/** A datalist of option values. */
export function SuggestionList(id, values)
{
    const list = Make('datalist', '', { id });
    for (const value of values)
    {
        list.append(Make('option', '', { value }));
    }
    return list;
}
