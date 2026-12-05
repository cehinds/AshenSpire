// The label tree as the overlay, the popover and the picker read it: entries with codes, chains
// and the text a reviewer copies. Rebuilt from the registry and the saved mapping when either
// changes.
import { StudioText } from '../../../studioText.js';
import {
    AncestorNames,
    ChainOf,
    PathOf,
    ResolveLabels,
    VisibleKeys,
} from './labels/labelTree.js';
import {
    LabelRegistry,
    LabelStore,
} from './labels/labelRuntime.js';

const REFERENCE_KEY = 'workspaceDebug.labels.reference';
const ROOT_PATH_KEY = 'workspaceDebug.labels.rootPath';
let cached = null;
let cachedStamp = '';

/** The resolved tree now: entries, byKey, byCode and children. */
export function CurrentTree()
{
    const stamp = `${LabelRegistry.Version()}:${LabelStore.Version()}`;
    if (stamp !== cachedStamp)
    {
        cached = ResolveLabels(LabelRegistry.Records(), LabelStore.Mapping());
        cachedStamp = stamp;
    }
    return cached;
}

/** Every label, groups included. */
export function LabelEntries()
{
    return CurrentTree().entries;
}

/** The entry of one code, or undefined. */
export function LabelEntry(code)
{
    return CurrentTree().byCode.get(code);
}

/** The keys the layer choice draws now. */
export function DrawnKeys()
{
    return VisibleKeys(CurrentTree(), LabelStore.Choice());
}

/** The entries from the top level down to this one. */
export function LabelChain(entry)
{
    return ChainOf(CurrentTree(), entry.key);
}

/** The chain with codes: "D Properties › D5 Card name". */
export function LabelPath(entry)
{
    return PathOf(CurrentTree(), entry.key);
}

/** The most specific label whose element holds the target, or null. */
export function LabelAt(target)
{
    const holders = LabelEntries().filter((entry) => entry.node?.contains(target));
    if (holders.length === 0)
    {
        return null;
    }
    return holders.reduce((best, entry) => (best.node.contains(entry.node)
        ? entry
        : best));
}

/** What a reviewer pastes into feedback: "D6: Card name (Properties › Class)". */
export function LabelReference(entry)
{
    const above = AncestorNames(CurrentTree(), entry.key) || StudioText(ROOT_PATH_KEY);
    return StudioText(REFERENCE_KEY, {
        code: entry.code,
        name: entry.name,
        path: above,
    });
}
