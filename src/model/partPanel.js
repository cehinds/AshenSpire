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
