// The label tree as flat entries: each with its region, its chain of parents and the text a
// reviewer copies. Pure, so tests and the layer share it.
import labels from '../config/labels.json' with { type: 'json' };

const PATH_JOIN = ' › ';
const NO_PARENT = null;

function partEntries(region)
{
    return region.parts.map((part) => ({
        ...part,
        region,
        isRegion: false,
    }));
}

const entries = labels.regions.flatMap((region) => [
    {
        code: region.code,
        name: region.name,
        selector: region.selector,
        region,
        isRegion: true,
    },
    ...partEntries(region),
]);
const byCode = new Map(entries.map((entry) => [entry.code, entry]));

/** Every region and part, regions first within their area. */
export function LabelEntries()
{
    return entries;
}

/** The entry of one code, or undefined. */
export function LabelEntry(code)
{
    return byCode.get(code);
}

function parentOf(entry)
{
    if (entry.isRegion)
    {
        return NO_PARENT;
    }
    return byCode.get(entry.parent) ?? byCode.get(entry.region.code);
}

/** The entries from the region down to this one. */
export function LabelChain(entry)
{
    const chain = [];
    for (let at = entry; at; at = parentOf(at))
    {
        chain.unshift(at);
    }
    return chain;
}

/** The chain with codes: "D Properties › D5 Card name". */
export function LabelPath(entry)
{
    return LabelChain(entry)
        .map((link) => `${link.code} ${link.name}`)
        .join(PATH_JOIN);
}

/** What a reviewer pastes into feedback: "[D6] Properties › Card name › Class". */
export function LabelReference(entry)
{
    const names = LabelChain(entry).map((link) => link.name).join(PATH_JOIN);
    return `[${entry.code}] ${names}`;
}
