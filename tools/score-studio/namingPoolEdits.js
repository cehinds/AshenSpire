// Score Studio's naming word pools: add, edit and remove the words a naming table entry picks from.
// One word is stored as a string and more as a list, so an untouched entry keeps its JSON.
// No DOM here, so node tests run it.
import { NamingPool } from '../../src/model/namingPools.js';

const SINGLE_WORD_COUNT = 1;
const WORD_SEPARATOR = /\s+/;
const WORD_GAP = ' ';

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cleanWord(word)
{
    return String(word ?? '').trim();
}

/** The JSON an entry stores for its words: one word as a string, more (or none) as a list. */
export function PoolEntry(words)
{
    const pool = words.map(cleanWord).filter(Boolean);
    return pool.length === SINGLE_WORD_COUNT
        ? pool[0]
        : pool;
}

/** The words a table's entry holds, as a list. */
export function PoolWords(table, key)
{
    return NamingPool(table?.[key]);
}

/** Adds a word to an entry's pool; a blank or repeated word changes nothing. True when added. */
export function AddPoolWord(
    table,
    key,
    word,
)
{
    const added = cleanWord(word);
    const words = PoolWords(table, key);
    if (!added || words.includes(added))
    {
        return false;
    }
    table[key] = PoolEntry([
        ...words,
        added,
    ]);
    return true;
}

/** Replaces the word at an index; a blank word removes it. Returns true when the pool changed. */
export function EditPoolWord(
    table,
    key,
    index,
    word,
)
{
    const words = PoolWords(table, key);
    const edited = cleanWord(word);
    if (index < 0 || index >= words.length || words[index] === edited)
    {
        return false;
    }
    if (edited && words.some((other, otherIndex) => otherIndex !== index && other === edited))
    {
        return false;
    }
    words[index] = edited;
    table[key] = PoolEntry(words);
    return true;
}

/** Removes the word at an index. Returns true when removed. */
export function RemovePoolWord(
    table,
    key,
    index,
)
{
    return EditPoolWord(
        table,
        key,
        index,
        '',
    );
}

/** Adds an empty row for a tag or object; an existing row stays. Returns true when added. */
export function AddPoolRow(table, key)
{
    const rowKey = cleanWord(key);
    if (!isPlainObject(table) || !rowKey || Object.hasOwn(table, rowKey))
    {
        return false;
    }
    table[rowKey] = [];
    return true;
}

/** Removes a row. Returns true when removed. */
export function RemovePoolRow(table, key)
{
    if (!isPlainObject(table) || !Object.hasOwn(table, key))
    {
        return false;
    }
    delete table[key];
    return true;
}

/** The table a [kind, table] path names inside a naming config, made when missing. */
export function PoolTable(naming, path)
{
    let node = naming;
    for (const step of path)
    {
        if (!isPlainObject(node[step]))
        {
            node[step] = {};
        }
        node = node[step];
    }
    return node;
}

/** Cards whose current name holds the word, for a chip's hover. */
export function CardsNamedWith(cards, word)
{
    const target = cleanWord(word);
    if (!target)
    {
        return [];
    }
    const padded = `${WORD_GAP}${target}${WORD_GAP}`;
    return (cards || []).filter((card) =>
    {
        const words = String(card?.name || '').split(WORD_SEPARATOR).join(WORD_GAP);
        return `${WORD_GAP}${words}${WORD_GAP}`.includes(padded);
    });
}

/** The naming config a loaded naming file carries, or null. */
export function NamingConfigOfFile(data)
{
    return isPlainObject(data?.naming)
        ? data.naming
        : null;
}
