// The parts of a joined section's key as the New row asks for them: a part is a name, or an entry
// { name, source } whose value is a record of another section (then it is picked, not typed).
import joinConfig from './joinConfig.json' with { type: 'json' };

const TEXT_TYPE = joinConfig.types.text;

/** The name of a key part, whether it is written as text or as an entry. */
export function KeyPartName(part)
{
    return typeof part === TEXT_TYPE
        ? part
        : part.name;
}

/** Every part as an entry { name, source?, defaultFrom? }, in order. */
export function KeyPartEntries(parts = [])
{
    return parts.map((part) => (typeof part === TEXT_TYPE
        ? { name: part }
        : part));
}
