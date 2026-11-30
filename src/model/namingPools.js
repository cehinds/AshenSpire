// Naming word pools: a naming table entry is one word or a list of words (a pool).
// A name picks one word per pool from a seed, so a card keeps its name until its seed changes.
// Pure and dependency-free (bundled into the simulator).

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const UNSIGNED_SHIFT = 0;
const SEED_SEPARATOR = '|';
const FIRST_WORD_INDEX = 0;

function isWord(value)
{
    return typeof value === 'string' && value.trim() !== '';
}

// FNV-1a over the seed text: the same seed always gives the same index.
function seedHash(text)
{
    let hash = FNV_OFFSET_BASIS;
    for (let index = 0; index < text.length; index += 1)
    {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, FNV_PRIME);
    }
    return hash >>> UNSIGNED_SHIFT;
}

/** The words a naming table entry holds: one word is a one-word pool; anything else is empty. */
export function NamingPool(entry)
{
    if (isWord(entry))
    {
        return [entry];
    }
    if (!Array.isArray(entry))
    {
        return [];
    }
    return entry.filter(isWord);
}

/**
 * One word from an entry's pool. An empty seed picks the first word, so a caller without a seed
 * names exactly as before pools; `key` keeps two pools on one seed from moving together.
 */
export function PickNamingWord(
    entry,
    seed,
    key,
)
{
    const pool = NamingPool(entry);
    if (!pool.length)
    {
        return null;
    }
    const seedText = seed === undefined || seed === null
        ? ''
        : String(seed);
    if (seedText === '' || pool.length === 1)
    {
        return pool[FIRST_WORD_INDEX];
    }
    const index = seedHash(`${seedText}${SEED_SEPARATOR}${key ?? ''}`) % pool.length;
    return pool[index];
}

/** A picker bound to one seed: pick(table, key) reads table[key] as a pool. */
export function NamingWordPicker(seed)
{
    return (table, key) =>
        PickNamingWord(
            table?.[key],
            seed,
            key,
        );
}

/** The seed for a card's name: its id, plus the reroll count once rerolled. */
export function NamingSeed(id, roll)
{
    const baseSeed = id ?? '';
    if (!roll)
    {
        return baseSeed;
    }
    return `${baseSeed}${SEED_SEPARATOR}${roll}`;
}
