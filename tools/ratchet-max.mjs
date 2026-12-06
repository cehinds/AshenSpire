// The shared rule of a shrink-only baseline: a register run may lower a max, never raise one.
// A value above its max (or a new one above the unlisted max) is refused unless allowRaise is set.

// The next max for one value, and whether a raise was refused.
export function RatchetMax(previous, found, allowRaise)
{
    const raised = found > previous;
    const refused = raised && !allowRaise;
    return {
        next: refused
            ? previous
            : found,
        refused,
    };
}

const GLOB_ANY = '\u0000';

function globRegex(pattern)
{
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    const source = escaped
        .replace(/\*\*/g, GLOB_ANY)
        .replace(/\*/g, '[^/]*')
        .replace(new RegExp(GLOB_ANY, 'g'), '.*');
    return new RegExp(`^${source}$`);
}

// True when a repo-relative path matches an exclude glob (`**` any depth, `*` within a folder).
// Generated outputs are excluded: their literals mirror authored JSON, so editing the JSON would
// otherwise trip the ratchet.
export function IsExcluded(path, patterns = [])
{
    return patterns.some((pattern) => globRegex(pattern).test(path));
}
