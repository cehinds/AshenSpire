// The New mechanic dialog's model: its first values, the keyword a mechanic gets, and the file
// that holds a base. No DOM, so a node test loads it.
import mechanicCreate from '../config/mechanicCreate.json' with { type: 'json' };

const NO_TEXT = '';
const FIRST = 0;

/** The dialog's first values: the usual base (else the first), the typed id, no description. */
export function MechanicDefaults(typedText, baseIds)
{
    const base = baseIds.includes(mechanicCreate.defaultBase)
        ? mechanicCreate.defaultBase
        : baseIds[FIRST] ?? NO_TEXT;
    return {
        [mechanicCreate.baseRowKey]: base,
        [mechanicCreate.idRowKey]: String(typedText ?? NO_TEXT).trim(),
        [mechanicCreate.whyRowKey]: NO_TEXT,
    };
}

/** The scoring entry a new mechanic's keyword starts with. */
export function KeywordScoringEntry()
{
    return structuredClone(mechanicCreate.keywordEntry);
}

/** One row of the keywords file: its name from the id's words, a blank description left out. */
export function KeywordRow(id, name, why)
{
    const keys = mechanicCreate.keywordRowKeys;
    const row = {
        [keys.id]: id,
        [keys.name]: name,
    };
    const text = String(why ?? NO_TEXT).trim();
    if (text)
    {
        row[keys.tooltip] = text;
    }
    return row;
}

/** The path of the file whose root holds `id`, from a Map of path to file root; else null. */
export function FileHolding(roots, id)
{
    const holder = [...roots].find(([, root]) => Object.hasOwn(root, id));
    return holder
        ? holder[FIRST]
        : null;
}
