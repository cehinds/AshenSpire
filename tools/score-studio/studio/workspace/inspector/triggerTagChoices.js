// The tags a trigger's tag filter can name: every tag Studio's registries know and every custom
// tag in the live custom-tag list, by id.
import { ActiveCustomTags } from '../../../../../src/model/customTags.js';
import { studioRegistries } from '../../studioCore.js';

function entry(id, label)
{
    return {
        value: id,
        label: label || id,
        hint: id,
    };
}

/** { value, label } per tag, sorted by id, each id once. */
export function TagChoices()
{
    const registered = (studioRegistries.tags || []).map((tag) => entry(tag.id, tag.label));
    const known = new Set(registered.map((choice) => choice.value));
    const custom = (ActiveCustomTags().tags || [])
        .filter((tag) => tag.id && !known.has(tag.id))
        .map((tag) => entry(tag.id, tag.name));
    return [...registered, ...custom]
        .sort((first, second) => first.value.localeCompare(second.value));
}
