// Codebase navigation helper for Character Inspector sections (kept separate from UI helpers
// to avoid circular imports between gallery modules and codeDocuments.js).
import config from './characterConfig.json' with { type: 'json' };
import { AnchorModes } from '../../../../../tools/code-index/resolveLine.js';
import { OpenRecordJson, OpenSourceAt } from '../nav/navCode.js';

const { kindId, strings } = config;

function normalizeAnchor(anchor)
{
    if (!anchor)
    {
        return null;
    }
    if (typeof anchor === typeof strings.empty)
    {
        return {
            mode: AnchorModes.symbol,
            name: anchor,
        };
    }
    return anchor.mode
        ? anchor
        : null;
}

/** Opens a repo source file at an anchor in the Code tab, falling back to the character JSON. */
export async function OpenCodeLocation(place, fallbackCharacterId = strings.empty)
{
    if (place?.file)
    {
        const result = await OpenSourceAt({
            file: place.file,
            anchor: normalizeAnchor(place.anchor),
        });
        if (result?.opened)
        {
            return true;
        }
    }
    if (fallbackCharacterId)
    {
        return OpenRecordJson(kindId, fallbackCharacterId);
    }
    return false;
}
