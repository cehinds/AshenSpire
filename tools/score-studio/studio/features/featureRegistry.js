// The features that are on, from features.json with the module flags, the person's choices and
// any features registered at runtime applied. The dock, the Properties pane and the menus ask
// here and hear when the list changes. No DOM.
import featureTable from './features.json' with { type: 'json' };
import { ResolveFeatures } from './features.js';

const state = {
    entries: [],
    modules: [],
    disabled: [],
    enabled: [],
    listeners: [],
    persist: null,
};

function reset(modules, disabled, enabled)
{
    state.entries = structuredClone(featureTable.features);
    state.modules = modules;
    state.disabled = disabled;
    state.enabled = enabled;
}

function notify()
{
    state.listeners.forEach((listener) => listener());
}

reset([], [], []);

/**
 * Starts from features.json with the module flags (studioModules.json), the ids switched off in
 * Settings, and the ids switched on there that their entry has off.
 */
export function InitFeatures({ modules = [], disabled = [], enabled = [] } = {})
{
    reset(modules, disabled, enabled);
}

/** The features that are on now, in order. */
export function ResolvedFeatures()
{
    return ResolveFeatures({
        features: state.entries,
        modules: state.modules,
        disabled: state.disabled,
        enabled: state.enabled,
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

/** The ids switched on in Settings that their entry has off. */
export function EnabledFeatureIds()
{
    return [...state.enabled];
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

/**
 * Switches a feature on or off the way Settings does. A core feature cannot be switched off:
 * that returns false and changes nothing.
 */
export function SetFeatureEnabled(id, isOn)
{
    const entry = state.entries.find((known) => known.id === id);
    if (entry?.core && !isOn)
    {
        return false;
    }
    const withoutOff = state.disabled.filter((disabledId) => disabledId !== id);
    const withoutOn = state.enabled.filter((enabledId) => enabledId !== id);
    const needsOn = isOn && entry?.enabled === false;
    state.disabled = isOn
        ? withoutOff
        : [...withoutOff, id];
    state.enabled = needsOn
        ? [...withoutOn, id]
        : withoutOn;
    state.persist?.([...state.disabled], [...state.enabled]);
    notify();
    return true;
}

/** Gives the function that keeps the ids switched off and on; null stops keeping them. */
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
