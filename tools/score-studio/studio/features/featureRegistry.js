// The features that are on, read from features.json with the module flags and the person's
// choices applied. The dock, the Properties pane and the menus all ask here. No DOM.
import featureTable from './features.json' with { type: 'json' };
import { ResolveFeatures } from './features.js';

const state = {
    modules: [],
    disabled: [],
};

/** Sets the module flags (from studioModules.json) and the ids switched off in Settings. */
export function InitFeatures({ modules = [], disabled = [] } = {})
{
    state.modules = modules;
    state.disabled = disabled;
}

/** The features that are on now, in order. */
export function ResolvedFeatures()
{
    return ResolveFeatures({
        features: featureTable.features,
        modules: state.modules,
        disabled: state.disabled,
    });
}
