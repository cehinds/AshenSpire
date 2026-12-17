// A saved draft holds a whole section as it was when it was saved, so a setting added since is
// missing from it. This fills what the draft lacks from the shipped section, keeping every value
// the draft has; lists are the draft's own.
function isPlain(value)
{
    return value instanceof Object && !Array.isArray(value);
}

/**
 * The draft with every key it lacks taken from the shipped value, at any depth.
 * @param {object} shipped The section the game ships.
 * @param {object} draft The section a draft holds.
 * @returns {object} A new object; neither argument is changed.
 */
export function FillMissing(shipped, draft)
{
    if (!isPlain(shipped) || !isPlain(draft))
    {
        return draft;
    }
    const merged = { ...draft };
    for (const [key, value] of Object.entries(shipped))
    {
        merged[key] = key in draft
            ? FillMissing(value, draft[key])
            : value;
    }

    return merged;
}
