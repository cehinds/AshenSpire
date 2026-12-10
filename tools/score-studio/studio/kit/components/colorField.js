// A color control on one line: [name (#hex)][swatch]. The box is a searchable dropdown of named
// colors that also takes a typed hex; the swatch opens the native color picker.
import config from './colorField.json' with { type: 'json' };
import { CreateSearchableDropdown } from '../searchableDropdown.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../dom.js';

const {
    namedColors: NAMED_COLORS,
    patterns: PATTERNS,
    format: FORMAT,
    classes: CLASSES,
} = config;
const HEX_PATTERN = new RegExp(PATTERNS.hex, PATTERNS.flags);
const HEX_DIGITS_GROUP = 1;

function expandedDigits(digits)
{
    if (digits.length !== PATTERNS.shortHexLength)
    {
        return digits;
    }
    return [...digits].map(digit => digit.repeat(PATTERNS.digitRepeat)).join(FORMAT.empty);
}

/** The color a text names: { hex, name } from #rgb, #rrggbb, rgb, rrggbb or a color name. */
export function NormalizeColor(text)
{
    const typed = String(text ?? FORMAT.empty).trim().toLowerCase();
    const named = NAMED_COLORS.find(entry => entry.name === typed);
    const match = named
        ? null
        : HEX_PATTERN.exec(typed);
    if (!named && !match)
    {
        return null;
    }
    const hex = named
        ? named.hex
        : FORMAT.hashPrefix + expandedDigits(match[HEX_DIGITS_GROUP].toLowerCase());
    const known = NAMED_COLORS.find(entry => entry.hex === hex);
    return {
        hex,
        name: known?.name ?? null,
    };
}

/** The named colors whose name or hex contains the query (all of them for an empty query). */
export function ColorItems(query)
{
    const needle = String(query ?? FORMAT.empty).trim().toLowerCase();
    return NAMED_COLORS.filter(entry => (
        entry.name.includes(needle) || entry.hex.includes(needle)
    ));
}

/** What the box shows for a hex: "name (#hex)" for a named color, else the hex alone. */
export function ColorDisplayText(hex)
{
    const known = NormalizeColor(hex);
    if (!known)
    {
        return FORMAT.empty;
    }
    return known.name
        ? known.name + FORMAT.open + known.hex + FORMAT.close
        : known.hex;
}

function dropdownItem(entry)
{
    return {
        id: entry.hex,
        label: entry.name,
        meta: entry.hex,
        swatch: entry.hex,
    };
}

function createColorItem(text)
{
    const color = NormalizeColor(text);
    if (!color)
    {
        return null;
    }
    return {
        id: color.hex,
        label: color.hex,
        swatch: color.hex,
    };
}

function buildNode(doc, tag, className)
{
    const node = doc.createElement(tag);
    node.className = className;
    return node;
}

function closeOnOutsidePress(doc, node, picker)
{
    const onPress = (event) =>
    {
        if (!node.isConnected)
        {
            doc.removeEventListener(DomEvent.PointerDown, onPress);
            return;
        }
        picker.closeIfOutside(event.target);
    };
    doc.addEventListener(DomEvent.PointerDown, onPress);
}

function buildParts(doc, texts)
{
    const swatch = buildNode(doc, DomTag.Button, CLASSES.swatch);
    const nativePicker = buildNode(doc, DomTag.Input, CLASSES.picker);
    swatch.type = InputType.button;
    swatch.title = texts.swatchTip;
    nativePicker.type = InputType.color;
    nativePicker.tabIndex = -1;
    nativePicker.setAttribute(DomAttr.ariaHidden, FORMAT.ariaOn);
    return {
        swatch,
        nativePicker,
    };
}

function bindTypedEntry(input, state)
{
    input.addEventListener(DomEvent.Input, () => input.classList.remove(CLASSES.invalid));
    input.addEventListener(DomEvent.Change, () =>
    {
        if (input.value === ColorDisplayText(state.current()))
        {
            return;
        }
        if (!NormalizeColor(input.value))
        {
            input.classList.add(CLASSES.invalid);
            return;
        }
        state.commit(input.value);
    });
}

/**
 * Builds the color field node. `texts` gives placeholder, swatchTip, emptyText and
 * formatCreate; onChange(hex) runs for a new valid color from any of the three ways to set it.
 */
export function CreateColorField({
    doc,
    value,
    onChange,
    texts,
})
{
    const node = buildNode(doc, DomTag.Div, CLASSES.field);
    const { swatch, nativePicker } = buildParts(doc, texts);
    let current = NormalizeColor(value)?.hex ?? FORMAT.empty;
    const picker = CreateSearchableDropdown({
        doc,
        items: ColorItems(FORMAT.empty).map(dropdownItem),
        texts: {
            searchPlaceholder: texts.placeholder,
            emptyText: texts.emptyText,
            formatCreate: texts.formatCreate,
        },
        config: config.dropdown,
        initialIds: current
            ? [current]
            : [],
        createItem: createColorItem,
        onSelectionChange: ([picked]) => state.commit(picked),
    });
    const state = {
        current: () => current,
        commit: (text) =>
        {
            const color = NormalizeColor(text);
            if (!color)
            {
                return;
            }
            swatch.style.backgroundColor = color.hex;
            nativePicker.value = color.hex;
            picker.input.value = ColorDisplayText(color.hex);
            picker.input.classList.remove(CLASSES.invalid);
            if (color.hex !== current)
            {
                current = color.hex;
                onChange(color.hex);
            }
        },
    };
    bindTypedEntry(picker.input, state);
    swatch.addEventListener(DomEvent.Click, () => nativePicker.showPicker());
    nativePicker.addEventListener(DomEvent.Change, () => state.commit(nativePicker.value));
    state.commit(current);
    node.append(picker.node, swatch, nativePicker);
    closeOnOutsidePress(doc, node, picker);
    return node;
}
