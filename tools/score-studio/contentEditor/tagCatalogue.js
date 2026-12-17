// The one list of tags every tag dropdown reads: the active tags the pickers offer (or every
// tag, with inactive ones, for the Master tags search), each with its domain, and the known id
// prefixes that split an id into parents. A tag made or edited shows in every dropdown at once.
import tagsConfig from './customTags.json' with { type: 'json' };
import { MasterTagCatalog } from '../studio/activeTags.js';
import { TagChoices } from '../studio/workspace/inspector/triggerTagChoices.js';

const TRAILING_MARK = /[:.-]$/;
const NO_PREFIX = '';

/** The known prefixes without their closing mark ("custom:" gives "custom"). */
export function KnownPrefixes()
{
    return tagsConfig.idPrefixes
        .map((entry) => entry.value.replace(TRAILING_MARK, NO_PREFIX))
        .filter(Boolean);
}

function domainMap()
{
    return new Map(MasterTagCatalog().map((entry) => [entry.id, entry.domain]));
}

/** Every tag a picker may offer: { value, label, hint, domain }. */
export function TagCatalogue({ includeInactive = false } = {})
{
    const domains = domainMap();
    if (includeInactive)
    {
        return MasterTagCatalog().map((entry) => ({
            value: entry.id,
            label: entry.name || entry.id,
            hint: entry.id,
            domain: entry.domain,
        }));
    }
    return TagChoices().map((choice) => ({
        value: choice.value,
        label: choice.label || choice.value,
        hint: choice.value,
        domain: domains.get(choice.value),
    }));
}
