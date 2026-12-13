import config from './config.json' with { type: 'json' };
import { DomEvent, KeyName } from '../../kit/dom.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { OpenMenuAnchor } from '../kit/menu.js';

const installed = new WeakSet();
const { picker } = config;

function eligible(select)
{
    return select.matches?.(picker.filter) && select.options.length >= picker.min
        && !select.matches(picker.skip);
}

function choices(select)
{
    return Array.from(select.options)
        .filter(option => !option.closest(picker.skip))
        .map(option => ({
            value: option.index,
            label: option.label,
            group: option.parentElement === select
                ? ''
                : option.parentElement.label,
            hint: option.value === option.label
                ? ''
                : option.value,
            tip: option.title,
        }));
}

function showPicker(select)
{
    const options = choices(select);
    if (!options.length)
    {
        return;
    }
    function choose(index)
    {
        const option = select.options[index];
        if (!select.isConnected || !option || option.closest(picker.skip))
        {
            return;
        }
        if (select.selectedIndex !== index)
        {
            select.selectedIndex = index;
            select.dispatchEvent(new Event(DomEvent.Input, { bubbles: true }));
            select.dispatchEvent(new Event(DomEvent.Change, { bubbles: true }));
        }
    }
    ValuePicker(
        select,
        options,
        select.selectedIndex,
        choose,
        { placeholder: picker.placeholder },
    );
}

function open(event)
{
    const keyboard = event.type === DomEvent.KeyDown;
    if (event.defaultPrevented || !eligible(event.target))
    {
        return;
    }
    if (
        keyboard
            ? !event.altKey || event.key !== KeyName.ArrowDown
            : event.button !== 0
    )
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    showPicker(event.target);
}

/**
 * Add filtering to long dropdowns without replacing the original value or change handlers.
 * @param {HTMLElement} frame Active Studio workspace.
 */
export function InstallQuickControls(frame)
{
    if (!frame?.addEventListener || installed.has(frame))
    {
        return;
    }
    installed.add(frame);
    frame.addEventListener(
        DomEvent.MouseDown,
        open,
        true,
    );
    frame.addEventListener(
        DomEvent.KeyDown,
        open,
        true,
    );
    frame.addEventListener(DomEvent.Click, event =>
    {
        if (eligible(event.target) && OpenMenuAnchor() === event.target)
        {
            event.stopPropagation();
            event.preventDefault();
        }
    });
}
