// The tags a trigger's tag filter can name: every tag Studio's registries know, by id.
import { studioRegistries } from '../../studioCore.js';

/** { value, label } per registered tag, sorted by id. */
export function TagChoices()
{
    return (studioRegistries.tags || [])
        .map((tag) => (
            {
                value: tag.id,
                label: tag.label || tag.id,
                hint: tag.id,
            }
        ))
        .sort((first, second) => first.value.localeCompare(second.value));
}
