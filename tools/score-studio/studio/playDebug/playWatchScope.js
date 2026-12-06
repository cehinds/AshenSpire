// The browser key a debugger value is kept under: the key plus this Studio's own scope, so a
// Studio served from its own folder keeps its own rules, pins and replays.
import draftConfig from '../draft.json' with { type: 'json' };
import { DraftScope } from '../draftScope.js';

const NO_PATH = '';

/** `baseKey` with this Studio's scope added. */
export function ScopedKey(baseKey)
{
    const pagePath = globalThis.location?.pathname ?? NO_PATH;
    return `${baseKey}${DraftScope(pagePath, draftConfig.entryPath)}`;
}
