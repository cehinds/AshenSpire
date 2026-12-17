// Worked-out values a section's list templates may name, beside the entry's own fields.
// A section names providers in `listValues`; each returns { token: value } for one entry.
import { TestSwitchCounts } from './testSwitchCounts.js';

// { parent }: the template the entry extends, or nothing for a base.
function TemplateParent(entry)
{
    return { parent: entry.Read()?.extends ?? '' };
}

const PROVIDERS = {
    testSwitches: TestSwitchCounts,
    templateParent: TemplateParent,
};

// True when `name` is a known list value provider.
export function IsListValueProvider(name)
{
    return Object.hasOwn(PROVIDERS, name);
}

// The values list templates fill from: the entry as shown, plus each named provider's.
export function ListTemplateValues(names, entry)
{
    const own = entry.View();
    if (!names?.length)
    {
        return own;
    }
    const worked = names.map((name) => PROVIDERS[name](entry));
    return Object.assign({}, own, ...worked);
}
