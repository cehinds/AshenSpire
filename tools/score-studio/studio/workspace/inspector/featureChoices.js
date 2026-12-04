// What + Add offers in the Effects and Tags sections: Studio's own Add feature list, narrowed
// to the kinds the section takes, with the features used most recently first.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { state, StudioUi } from '../../studioState.js';

const RECENT_HINT = 'workspaceInspector.header.recentHint';
const { value: VALUE_AT, label: LABEL_AT } = inspector.addList.entry;

/** What the choices read from Studio: its Add feature groups and its recent features. */
export const DefaultChoiceDeps = Object.freeze({
    groupsOf: () => StudioUi.addFeatureGroups || {},
    recentOf: () => state.recentFeatures || [],
});

/**
 * The Add feature entries whose value starts with one of the prefixes, as { value, label,
 * hint }: recent ones first (hint says so), then the rest in Studio's order.
 */
export function FeatureChoices(prefixes, deps = DefaultChoiceDeps)
{
    const wanted = (entry) => prefixes.some((prefix) => entry[VALUE_AT].startsWith(prefix));
    const entries = Object.values(deps.groupsOf()).flat().filter(wanted);
    const known = new Set(entries.map((entry) => entry[VALUE_AT]));
    const recent = deps.recentOf().filter((value) => known.has(value));
    const ordered = [
        ...recent.map((value) => entries.find((entry) => entry[VALUE_AT] === value)),
        ...entries.filter((entry) => !recent.includes(entry[VALUE_AT])),
    ];
    return ordered.map((entry) => (
        {
            value: entry[VALUE_AT],
            label: entry[LABEL_AT],
            hint: recent.includes(entry[VALUE_AT])
                ? StudioText(RECENT_HINT)
                : '',
        }
    ));
}
