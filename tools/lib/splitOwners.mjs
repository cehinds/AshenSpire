// tools/lib/splitOwners.mjs — keeps a mechanic's committed owner when its reader only moved into
// a split part. Toggle: splitOwners in tools/lib/mechanics-delegates.json.
import { SplitSourceOf } from './splitFrom.mjs';

/**
 * The legacy owner a regenerated manifest records.
 * @param {{ file: string, symbol?: string } | null} found The reader the scan found.
 * @param {{ file?: string } | undefined} committed The committed manifest's legacy owner.
 * @param {{ keep: boolean, splitFrom?: object }} settings Whether to keep, and the split parts.
 * @returns {{ file: string, symbol?: string } | null}
 */
export function SplitOwner(
    found,
    committed,
    settings,
)
{
    if (!settings.keep || !found || !committed?.file)
    {
        return found;
    }
    const movedOut = found.file !== committed.file;
    const fromCommitted = SplitSourceOf(found.file, settings.splitFrom) === committed.file;
    return movedOut && fromCommitted
        ? committed
        : found;
}
