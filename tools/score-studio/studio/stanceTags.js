// The stances a card can take as tags, read from the approved stance list the game plays
// (stances.triangle.stances). A disabled entry offers no tag and no Card Type.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { studioRegistries } from './studioCore.js';
import { StudioText } from '../studioText.js';
import { balance } from '../../../src/content/balance.js';

const CARD_TYPE_ROWS = balance.cardTypes.types;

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
    const stanceOfKind = Object.fromEntries(CARD_TYPE_ROWS.map(row => [
        row.id,
        row.stance,
    ]));
    const enabled = new Set(list.filter(entry => !isOff(entry)).map(entry => entry.id));
    return kinds.filter(kind => !stanceOfKind[kind] || enabled.has(stanceOfKind[kind]));
}

// The picker lists every configured Card Type, so a new row is a new choice.
function fillCardKindOptions(select)
{
    if (select.options.length === CARD_TYPE_ROWS.length)
    {
        return;
    }
    select.replaceChildren(...CARD_TYPE_ROWS.map(row => new Option(row.name, row.id)));
}

/** Hides the Card Type options for stances the list turns off; the card's own type stays. */
export function ApplyCardKindOptions(select, currentKind, list = ApprovedStanceList())
{
    fillCardKindOptions(select);
    const options = [...select.options];
    const shown = new Set(AvailableCardKinds(options.map(option => option.value), list));
    for (const option of options)
    {
        option.hidden = !shown.has(option.value) && option.value !== currentKind;
    }
}
