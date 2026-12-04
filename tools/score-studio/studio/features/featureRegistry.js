// The features that are on, from features.json with the module flags, the person's choices and
// any features registered at runtime applied. The dock, the Properties pane and the menus ask
// here and hear when the list changes. No DOM.
import featureTable from './features.json' with { type: 'json' };
import { ResolveFeatures } from './features.js';

const state = {
    entries: [],
    modules: [],
    disabled: [],
    listeners: [],
    persist: null,
};

function reset(modules, disabled)
{
    state.entries = structuredClone(featureTable.features);
    state.modules = modules;
    state.disabled = disabled;
}

function notify()
{
    state.listeners.forEach((listener) => listener());
}

reset([], []);

/** Starts from features.json: the module flags (studioModules.json) and the ids switched off. */
export function InitFeatures({ modules = [], disabled = [] } = {})
{
    reset(modules, disabled);
}

/** The features that are on now, in order. */
export function ResolvedFeatures()
{
    return ResolveFeatures({
        features: state.entries,
        modules: state.modules,
        disabled: state.disabled,
    });
}

/** Every feature known, on or off, in order. */
export function KnownFeatures()
{
    return [...state.entries];
}

/** The ids switched off in Settings. */
export function DisabledFeatureIds()
{
    return [...state.disabled];
}

/** Adds a feature, or replaces the one with the same id in its place. */
export function RegisterFeature(entry)
{
    const index = state.entries.findIndex((known) => known.id === entry.id);
    if (index < 0)
    {
        state.entries.push(structuredClone(entry));
    }
    else
    {
        state.entries[index] = structuredClone(entry);
    }
    notify();
}

/** Removes a feature; returns false when there was none. */
export function UnregisterFeature(id)
{
    const index = state.entries.findIndex((known) => known.id === id);
    if (index < 0)
    {
        return false;
    }
    state.entries.splice(index, 1);
    notify();
    return true;
}

/** Switches a feature on or off the way Settings does. */
export function SetFeatureEnabled(id, isOn)
{
    const rest = state.disabled.filter((disabledId) => disabledId !== id);
    state.disabled = isOn
        ? rest
        : [...rest, id];
    state.persist?.([...state.disabled]);
    notify();
}

/** Gives the function that keeps the ids switched off; null stops keeping them. */
export function SetFeaturePersistence(write)
{
    state.persist = write;
}

/** Calls the listener after every change; returns the function that stops it. */
export function OnFeaturesChanged(listener)
{
    state.listeners.push(listener);
    return () =>
    {
        state.listeners = state.listeners.filter((known) => known !== listener);
    };
}
