// The Game rules form-row sizes a user has tuned (Options > Advanced > Form rows): a leaf store
// that overrides the values in contentEditorUi.json formKit.controlSizes and tells open forms.
const overrides = new Map();
const listeners = new Set();

function readPath(node, path)
{
    return path.reduce((current, key) => current?.[key], node);
}

function writePath(node, path, value)
{
    const parent = path.slice(0, -1).reduce((current, key) => current[key], node);
    parent[path.at(-1)] = value;
}

/** The tunable setting with this id, from the config's list. */
export function FindTunable(controlSizes, id)
{
    return controlSizes.tunables.list.find((tunable) => tunable.id === id);
}

/** True when the value is a number inside the tunable's range. */
export function IsValidTunableValue(controlSizes, id, value)
{
    const tunable = FindTunable(controlSizes, id);
    return Boolean(tunable)
        && Number.isFinite(value)
        && value >= tunable.min
        && value <= tunable.max;
}

/** The control sizes with the user's tuned values applied, as a copy. */
export function EffectiveControlSizes(controlSizes)
{
    const copy = structuredClone(controlSizes);
    for (const [id, value] of overrides)
    {
        const tunable = FindTunable(copy, id);
        if (tunable)
        {
            writePath(copy, tunable.path, value);
        }
    }
    return copy;
}

/** The value a tunable has now: the tuned one, else the config's. */
export function TunableValue(controlSizes, id)
{
    return readPath(EffectiveControlSizes(controlSizes), FindTunable(controlSizes, id).path);
}

/** Replaces all tuned values ({ id: number }) and tells the listeners, so forms re-lay. */
export function SetFormRowOverrides(values)
{
    overrides.clear();
    Object.entries(values ?? {}).forEach(([id, value]) => overrides.set(id, value));
    listeners.forEach((listener) => listener());
}

/** Calls the listener whenever the tuned values change; returns a function that stops it. */
export function OnFormRowsChanged(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

let advancedOpen = false;
const advancedListeners = new Set();

/** True when the Advanced group of a form is open: the layout's choice, then the user's. */
export function AdvancedOpen()
{
    return advancedOpen;
}

/** Sets whether Advanced groups start open (the layout file's value or the user's choice). */
export function SetAdvancedOpen(open)
{
    advancedOpen = Boolean(open);
    advancedListeners.forEach((listener) => listener(advancedOpen));
}

/** Calls the listener when the Advanced groups are opened or folded. */
export function OnAdvancedOpenChanged(listener)
{
    advancedListeners.add(listener);
    return () => advancedListeners.delete(listener);
}
