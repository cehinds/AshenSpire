// The fields of the part panel: for the text rules that govern the selected parts, one field per
// setting, written to every one of those rules, and shown as "mixed" where the rules differ.
import { ValueAtPath } from './valuePath.js';

const FIRST = 0;
const NONE = -1;

function sameValue(first, second)
{
    return JSON.stringify(first ?? null) === JSON.stringify(second ?? null);
}

/**
 * The value the selected rules share for one setting.
 * @param {*[]} values Each rule's own value for it.
 * @returns {{mixed: boolean, value: *}} mixed when two differ; the value otherwise.
 */
export function SharedValue(values)
{
    const first = values[FIRST];
    const mixed = values.some((value) => !sameValue(value, first));

    return {
        mixed,
        value: mixed
            ? undefined
            : first,
    };
}

/**
 * The rule index that governs each part, and the distinct indexes in part order.
 * @param {object[]} entries Selected parts ({ partId }).
 * @param {function} indexOf (entry) => governing rule index, or -1 when only global applies.
 * @returns {{perPart: number[], rules: number[], ungoverned: string[]}}
 */
export function GoverningRules(entries, indexOf)
{
    const perPart = entries.map((entry) => indexOf(entry));
    const rules = [...new Set(perPart.filter((index) => index > NONE))];
    const ungoverned = entries
        .filter((entry, place) => perPart[place] === NONE)
        .map((entry) => entry.partId);

    return {
        perPart,
        rules,
        ungoverned,
    };
}

function writePaths(plan, path)
{
    const { rulesPath, indexes, pathJoin } = plan;

    return indexes.map((index) => [rulesPath, index, path].join(pathJoin));
}

/**
 * The panel's fields from the rule row's own field definitions.
 * @param {object} plan { ruleFields, groups, rulesPath, indexes, rules, words, pathJoin }.
 * @returns {object[]} Fields (and one heading per group) for the section; none when no rule.
 */
export function PanelFields(plan)
{
    const { ruleFields, groups, rulesPath, indexes, rules, words, pathJoin } = plan;
    if (!indexes.length)
    {
        return [];
    }

    return groups.flatMap((group) =>
    {
        const fields = group.paths
            .map((path) => ruleFields.find((field) => field.path === path))
            .filter(Boolean)
            .map((field) =>
            {
                const [first, ...others] = writePaths(plan, field.path);
                const shared = SharedValue(indexes.map((index) =>
                {
                    return ValueAtPath(rules[index], field.path);
                }));

                return {
                    ...field,
                    path: first,
                    alsoWrites: others,
                    mixed: shared.mixed,
                    placeholder: shared.mixed
                        ? words.mixed
                        : undefined,
                    emptyText: shared.mixed
                        ? words.mixed
                        : field.emptyText,
                };
            });

        return fields.length
            ? [
                {
                    path: [group.id, words.headingSuffix].join(pathJoin),
                    label: group.label,
                    type: words.headingType,
                },
                ...fields,
            ]
            : [];
    });
}

/**
 * What each card view does with the selected parts: show, hide or inherit the default.
 * @param {object[]} views The card views ({ id, label, parts }).
 * @param {string[]} viewPartIds The card-view part id of each selected part.
 * @param {object} words { inherit, mixed }: the inherit state and the mixed marker.
 * @returns {{viewId: string, label: string, state: string}[]} One row per view; the state is the
 *   shared one, or words.mixed where the parts differ.
 */
export function VisibilityRows(views, viewPartIds, words)
{
    return views.map((view) =>
    {
        const shared = SharedValue(viewPartIds.map((id) => view.parts?.[id] ?? words.inherit));

        return {
            viewId: view.id,
            label: view.label,
            state: shared.mixed
                ? words.mixed
                : shared.value,
        };
    });
}

/**
 * The views after one view's state is set for the selected parts; inherit removes the key.
 * @param {object[]} views The card views.
 * @param {string} viewId The view to change.
 * @param {string[]} viewPartIds The card-view part ids to set.
 * @param {string} state show, hide or inherit.
 * @param {string} inherit The inherit state.
 * @returns {object[]} A changed copy; the input is left alone.
 */
export function SetVisibility(views, viewId, viewPartIds, state, inherit)
{
    return views.map((view) =>
    {
        if (view.id !== viewId)
        {
            return view;
        }
        const parts = { ...view.parts };
        for (const id of viewPartIds)
        {
            if (state === inherit)
            {
                delete parts[id];
            }
            else
            {
                parts[id] = state;
            }
        }

        return {
            ...view,
            parts,
        };
    });
}

/**
 * The fields of a part that is a box: a section's own fields picked by path, in the groups the
 * config names, each group under a heading.
 * @param {object[]} sectionFields The section's fields.
 * @param {object[]} groups { id, label, paths } each.
 * @param {object} words { headingSuffix, headingType }.
 * @param {string} pathJoin What joins a heading's path parts.
 * @returns {object[]} Headings and fields; a group with none of its fields adds nothing.
 */
export function BoxFields(sectionFields, groups, words, pathJoin)
{
    return groups.flatMap((group) =>
    {
        const picked = group.paths
            .map((path) => sectionFields.find((field) => field.path === path))
            .filter(Boolean);

        return picked.length
            ? [
                {
                    path: [group.id, words.headingSuffix].join(pathJoin),
                    label: group.label,
                    type: words.headingType,
                },
                ...picked,
            ]
            : [];
    });
}
