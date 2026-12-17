// Which fields of each Game rules section the open project shows. Only the hidden paths are kept
// (in the project's Game rules layout), so a project that never chose has every field.
import config from './fieldVisibility.json' with { type: 'json' };
import { HiddenFieldPaths } from '../studio/features/offFeatureFilter.js';

const NO_PATHS = [];

export class FieldVisibility
{
    /** `layout` is the host's layout object, or null when the editor keeps nothing. */
    constructor(layout)
    {
        this.layout = layout;
        this.local = {};
    }

    Map()
    {
        return this.layout?.GetHiddenFields
            ? this.layout.GetHiddenFields()
            : this.local;
    }

    /** The paths the section hides, as a Set. */
    Hidden(sectionId)
    {
        return new Set(this.Map()[sectionId] ?? NO_PATHS);
    }

    /** The paths the section hides, plus those a switched-off feature owns; none is saved. */
    EffectivelyHidden(sectionId)
    {
        return new Set([
            ...this.Hidden(sectionId),
            ...HiddenFieldPaths(sectionId),
        ]);
    }

    /** Hides exactly `paths` in the section; none restores the full set. */
    Save(sectionId, paths)
    {
        const next = { ...this.Map() };
        if (paths.length === 0)
        {
            delete next[sectionId];
        }
        else
        {
            next[sectionId] = [...paths];
        }
        if (this.layout?.SetHiddenFields)
        {
            this.layout.SetHiddenFields(next);
            return;
        }
        this.local = next;
    }
}

export const HIDDEN_FIELDS_KEY = config.layoutKey;
