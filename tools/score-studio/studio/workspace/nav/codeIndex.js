// The code index (docs/score-studio/code-index.json, written by tools/code-index.mjs) and what a
// record asks of it. Studio code names no kind, op or event: the kind files say which paths of a
// record are looked up.
import codeIndex from '../../../../../docs/score-studio/code-index.json' with { type: 'json' };
import { KindOf } from '../kinds/kindRegistry.js';
import { AllPlaces, CodeLinks, CodePlaces } from './navData.js';

/** The index groups of a record: [{ index, key, places }], for what the code index knows of it. */
export function RecordCodeGroups(kindId, record)
{
    const kind = KindOf(kindId);
    return CodePlaces(CodeLinks(kind, record), codeIndex);
}

/** Every code place of a record, once: [{ role, file, line, symbol? }]. */
export function RecordCodePlaces(kindId, record)
{
    return AllPlaces(RecordCodeGroups(kindId, record));
}
