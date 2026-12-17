// The workspace key table as data: parses each entry's keys (Ctrl+Shift+Z), matches a keydown
// event to an entry and finds entries bound twice. Pure: no DOM, so it can be tested alone.
import keyTable from '../config/keys.json' with { type: 'json' };

const {
    keySeparator,
    modifierNames,
    digitKey,
    scopes,
} = keyTable;
const NO_ARGUMENT = undefined;

function isFocusScope(binding)
{
    return binding.scope === scopes.code || binding.scope === scopes.explorer;
}

function digitOf(event)
{
    const code = event.code ?? '';
    if (!code.startsWith(digitKey.codePrefix))
    {
        return NaN;
    }
    const number = Number(code.slice(digitKey.codePrefix.length));
    return number >= digitKey.first && number <= digitKey.last
        ? number
        : NaN;
}

/** Splits an entry's keys into its modifiers and its key: { ctrl, shift, alt, key }. */
export function ParseKeys(keys)
{
    const words = keys.split(keySeparator).map((word) => word.trim().toLowerCase());
    const key = words.pop();
    return {
        ctrl: words.includes(modifierNames.ctrl),
        shift: words.includes(modifierNames.shift),
        alt: words.includes(modifierNames.alt),
        key,
    };
}

/** The table's entries with their keys parsed. */
export function KeyBindings(entries = keyTable.entries)
{
    return entries.map((entry) => ({
        ...entry,
        ...ParseKeys(entry.keys),
    }));
}

function keyMatches(binding, event)
{
    if (binding.key === digitKey.name)
    {
        return !Number.isNaN(digitOf(event));
    }
    return event.key.toLowerCase() === binding.key;
}

/** True when the event presses exactly the binding's modifiers and key. */
export function EventMatches(binding, event)
{
    const ctrl = Boolean(event.ctrlKey || event.metaKey);
    return binding.ctrl === ctrl
        && binding.shift === Boolean(event.shiftKey)
        && binding.alt === Boolean(event.altKey)
        && keyMatches(binding, event);
}

function argumentOf(binding, event)
{
    return binding.key === digitKey.name
        ? digitOf(event)
        : NO_ARGUMENT;
}

function isAvailable(binding, isTyping, place)
{
    if (binding.scope === scopes.outsideText)
    {
        return !isTyping;
    }
    if (binding.scope === scopes.code)
    {
        return place.inCode;
    }
    if (binding.scope === scopes.explorer)
    {
        return place.inExplorer && !isTyping;
    }
    return true;
}

/**
 * Every binding the event may run, as { binding, argument }, a code or explorer scope one first
 * while the focus is in that view. A scope that leaves text fields alone is skipped while typing.
 */
export function FindBindings(bindings, event, isTyping, inCode = false, inExplorer = false)
{
    const place = {
        inCode,
        inExplorer,
    };
    return bindings
        .filter((item) => EventMatches(item, event) && isAvailable(item, isTyping, place))
        .sort((first, second) => Number(isFocusScope(second)) - Number(isFocusScope(first)))
        .map((binding) => ({
            binding,
            argument: argumentOf(binding, event),
        }));
}

/** The first binding the event runs (see FindBindings), or null. */
export function FindBinding(bindings, event, isTyping, inCode = false, inExplorer = false)
{
    return FindBindings(bindings, event, isTyping, inCode, inExplorer)[0] ?? null;
}

function normalizedKeys(binding)
{
    return [
        binding.scope,
        binding.ctrl,
        binding.shift,
        binding.alt,
        binding.key,
    ].join(keySeparator);
}

/** The keys that more than one entry binds in the same scope, as entry key strings. */
export function DuplicateKeys(bindings)
{
    const seen = new Map();
    const duplicates = [];
    bindings.forEach((binding) =>
    {
        const id = normalizedKeys(binding);
        if (seen.has(id))
        {
            duplicates.push(`${binding.scope}: ${binding.keys}`);
        }
        seen.set(id, binding);
    });
    return duplicates;
}
