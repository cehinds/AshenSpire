// The stances a card can take as tags, read from the approved stance list the game plays
// (stances.triangle.stances). A disabled entry offers no tag and no Card Type.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { studioRegistries } from './studioCore.js';
import { StudioText } from '../studioText.js';

const STANCES_MODULE = 'stances';
const TRIANGLE_KEY = 'triangle';
const DISABLED = false;
const NO_STANCES = Object.freeze([]);
const LIST_KEY = 'stances';
const StanceTagText = Object.freeze({
    label: 'editorDock.addFeature.stanceTag',
});

const isOff = entry => entry.enabled === DISABLED;

/** The approved stance list the game plays, or [] when the game plays no list. */
export function ApprovedStanceList(registries = studioRegistries)
{
    const settings = registries?.gameProfile?.modules?.[STANCES_MODULE];
    const triangle = settings?.[TRIANGLE_KEY];
    return triangle?.[LIST_KEY] ?? NO_STANCES;
}

// The card tag an entry gives: its first related tag with the stance tag prefix.
function stanceTagOf(entry)
{
    const prefix = editTable.stanceTags.tagPrefix;
    return (entry.relatedTags || []).find(tag => tag.startsWith(prefix)) || null;
}

/** Each entry that gives a card tag: { tag, label, enabled }, in list order. */
export function StanceTagEntries(list = ApprovedStanceList())
{
    return list
        .map(entry => ({
            tag: stanceTagOf(entry),
            label: StudioText(
                StanceTagText.label,
                {
                    name: entry.name || entry.id,
                    id: stanceTagOf(entry),
                },
            ),
            enabled: !isOff(entry),
        }))
        .filter(row => row.tag);
}

/** The Card Types the picker shows: every kind, minus the stance kinds whose entry is off. */
export function AvailableCardKinds(kinds, list = ApprovedStanceList())
{
    const stanceOfKind = editTable.stanceTags.kindStances;
    const enabled = new Set(list.filter(entry => !isOff(entry)).map(entry => entry.id));
    return kinds.filter(kind => !Object.hasOwn(stanceOfKind, kind)
        || enabled.has(stanceOfKind[kind]));
}

/** Hides the Card Type options for stances the list turns off; the card's own type stays. */
export function ApplyCardKindOptions(select, currentKind, list = ApprovedStanceList())
{
    const options = [...select.options];
    const shown = new Set(AvailableCardKinds(options.map(option => option.value), list));
    for (const option of options)
    {
        option.hidden = !shown.has(option.value) && option.value !== currentKind;
    }
}
