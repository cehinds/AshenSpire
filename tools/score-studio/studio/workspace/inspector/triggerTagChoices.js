// The tags a trigger's tag filter can name: every active tag Studio's registries know, every
// active custom tag in the live Master Tags list, and every enabled stance tag.
import { ActiveCustomTags } from '../../../../../src/model/customTags.js';
import { ActiveTagLabel, IsTagActiveInStudio } from '../../activeTags.js';
import { ShippedStanceTags, StanceTagEntries } from '../../stanceTags.js';
import { studioRegistries } from '../../studioCore.js';

function entry(id, label)
{
    return {
        value: id,
        label: label || id,
        hint: id,
    };
}

/** { value, label } per active tag, sorted by id, each id once. */
export function TagChoices()
{
    const stances = new Map(StanceTagEntries().map((row) => [row.tag, row]));
    const shippedStances = ShippedStanceTags();
    const isOffered = (id) =>
    {
        if (!IsTagActiveInStudio(id))
        {
            return false;
        }
        const stanceRow = stances.get(id);
        if (stanceRow)
        {
            return stanceRow.enabled !== false;
        }
        return !shippedStances.has(id);
    };
    const registered = (studioRegistries.tags || [])
        .filter((tag) => isOffered(tag.id))
        .map((tag) => entry(tag.id, stances.get(tag.id)?.label || ActiveTagLabel(tag.id, tag.label)));
    const known = new Set(registered.map((choice) => choice.value));
    const custom = (ActiveCustomTags().tags || [])
        .filter((tag) => tag.id && !known.has(tag.id) && isOffered(tag.id))
        .map((tag) => entry(tag.id, tag.name));
    custom.forEach((choice) => known.add(choice.value));
    const stanceTags = [...stances.values()]
        .filter((row) => row.enabled && row.tag && !known.has(row.tag) && IsTagActiveInStudio(row.tag))
        .map((row) => entry(row.tag, row.label));
    return [...registered, ...custom, ...stanceTags]
        .sort((first, second) => first.value.localeCompare(second.value));
}
