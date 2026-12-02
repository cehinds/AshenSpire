import libraryUi from './cardArtLibraryUi.json' with { type: 'json' };
import { layeredCardArtCatalog } from '../../../src/content/layeredCardArt.generated.js';
import { StatusTreatmentAssets } from '../../../src/ui/cardStatusSymbols.js';

function optionsFor(entries, display)
{
    return Object.entries(entries).map(([id, asset]) => ({
        id,
        label: asset[display] || id,
    })).sort((left, right) => left.label.localeCompare(right.label));
}

export function CardArtOptionGroups(config = {}, { cutoutIds, selected, presets = true } = {})
{
    const cutouts = {
        ...layeredCardArtCatalog.assets,
        ...StatusTreatmentAssets,
        ...config.artLibraryCutouts,
    };
    const library = config.artLibrary || {};
    const groups = [];
    if (presets)
    {
        for (const [kind, label] of Object.entries(libraryUi.groups))
        {
            const entries = Object.entries(library).filter(([, art]) => art.kind === kind);
            groups.push({ label, options: optionsFor(Object.fromEntries(entries), 'label') });
        }
    }
    const ids = cutoutIds || Object.keys(cutouts);
    const allowed = new Set([...ids].filter((id) => !Object.hasOwn(library, id)));
    if (selected && !Object.hasOwn(library, selected))
    {
        allowed.add(selected);
    }
    const entries = [...allowed].map((id) => [id, cutouts[id] || {}]);
    groups.push({
        label: libraryUi.cutouts,
        options: optionsFor(Object.fromEntries(entries), 'name'),
    });
    return groups;
}

export function FillCardArtOptions(select, groups, current, emptyLabel)
{
    const blank = new Option(emptyLabel, '', false, !current);
    select.append(blank);
    for (const group of groups.filter((entry) => entry.options.length))
    {
        const element = document.createElement('optgroup');
        element.label = group.label;
        for (const { id, label } of group.options)
        {
            const option = new Option(label, id, false, id === current);
            option.title = id;
            // The global layer editor serializes the options into its existing row template.
            option.defaultSelected = id === current;
            element.append(option);
        }
        select.append(element);
    }
    return select;
}
