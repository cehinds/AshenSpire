// What clicking a label shows: the part's code and name, where it sits, its state now, the
// options the mockup lists for it, and a button that copies the reference.
import debug from '../config/debug.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { WorkspaceToast } from '../kit/toast.js';
import {
    LabelPath,
    LabelReference,
} from './labelModel.js';

const { overlay } = debug;
const TEXT_ROOT = 'workspaceDebug';
const STATE_JOIN = ' · ';
const COPY_ICON = '⧉';
const NO_ACTION = () => undefined;

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function shorten(text, limit)
{
    return text.length > limit
        ? `${text.slice(0, limit)}${overlay.ellipsis}`
        : text;
}

function valueWords(node)
{
    const text = node.textContent?.trim();
    const value = node.value;
    return [
        text && words('state.text', { text: shorten(text, overlay.stateMaxChars) }),
        value && words('state.value', { value: shorten(String(value), overlay.stateMaxChars) }),
    ].filter(Boolean);
}

function checkedWords(node)
{
    if (typeof node.checked !== 'boolean')
    {
        return [];
    }
    return [
        node.checked
            ? words('state.checked')
            : words('state.unchecked'),
    ];
}

/** The part's state as words: shown, enabled, checked, its text and value. */
export function StateText(node)
{
    if (!node?.isConnected)
    {
        return words('state.none');
    }
    const parts = [
        words('state.shown'),
        node.disabled
            ? words('state.disabled')
            : words('state.enabled'),
        ...checkedWords(node),
        ...valueWords(node),
    ];
    return parts.join(STATE_JOIN);
}

async function copyReference(entry)
{
    const reference = LabelReference(entry);
    try
    {
        await navigator.clipboard.writeText(reference);
        WorkspaceToast(words('popover.copied', { reference }), null);
    }
    catch
    {
        WorkspaceToast(words('popover.copyFailed', { reference }), null);
    }
}

function infoRow(text)
{
    return {
        label: shorten(text, overlay.textMaxChars),
        run: NO_ACTION,
    };
}

function optionRows(entry)
{
    if (!entry.options)
    {
        return [];
    }
    return [
        { head: words('popover.options') },
        ...entry.options.map((option) => infoRow(words('popover.option', {
            code: `${entry.code}${option.id}`,
            text: option.text,
        }))),
    ];
}

/** The rows of the popover of one label; node is the part's element, or null. */
export function PopoverRows(entry, node)
{
    return [
        { head: `${entry.code} · ${entry.name}` },
        infoRow(words('popover.path', { path: LabelPath(entry) })),
        infoRow(words('popover.state', { state: StateText(node) })),
        ...optionRows(entry),
        '-',
        {
            icon: COPY_ICON,
            label: words('popover.copy'),
            run: () => copyReference(entry),
        },
    ];
}
