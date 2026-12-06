// What the inspector remembers: the view it shows, the lock, the Card basics fields shown and
// each section's settings. Only the last two persist; the card itself stays in Studio's state.
import inspector from '../config/inspector.json' with { type: 'json' };
import { SaveInspectedKind } from './inspectedKindMemory.js';
import { DefaultParts, PartSectionIds, ValidParts } from './sectionParts.js';
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { state } from '../../studioState.js';
import { FindGalleryEntity, GalleryKind } from '../../../workingContext.js';

const { views, sections } = inspector;
const listeners = new Set();
const ui = {
    kind: GalleryKind.Cards,
    record: null,
    view: views.default,
    lockedCardId: null,
    openEffectKey: null,
    prefs: null,
};

function defaultPrefs()
{
    return {
        parts: Object.fromEntries(
            PartSectionIds().map((id) => [id, DefaultParts(id)]),
        ),
        sections: structuredClone(
            Object.fromEntries(
                Object.entries(sections).map(([id, section]) => [id, section.defaults]),
            ),
        ),
    };
}

// The Card basics fields were stored as "shown" before every section had parts.
function storedParts(stored, defaults)
{
    const parts = { ...defaults.parts };
    const basicsId = inspector.ids.basics;
    if (Array.isArray(stored.shown))
    {
        parts[basicsId] = stored.shown;
    }
    for (const [id, list] of Object.entries(stored.parts ?? {}))
    {
        if (Array.isArray(list) && PartSectionIds().includes(id))
        {
            parts[id] = ValidParts(id, list);
        }
    }
    return parts;
}

function preferences()
{
    if (!ui.prefs)
    {
        const stored = ReadStoredJson(inspector.storageKey, {});
        const defaults = defaultPrefs();
        ui.prefs = {
            parts: storedParts(stored, defaults),
            sections: {
                ...defaults.sections,
                ...stored.sections,
            },
        };
    }
    return ui.prefs;
}

function savePreferences()
{
    WriteStoredJson(inspector.storageKey, preferences());
}

/** Runs the listener after any change of the inspector's own state; returns its remover. */
export function OnInspectorChange(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Tells every listener the inspector's state changed. */
export function NotifyInspectorChange()
{
    [...listeners].forEach((listener) => listener());
}

/** The view the header shows: properties or one of the Studio views. */
export function CurrentView()
{
    return ui.view;
}

/** Shows a view of the card; the inspector redraws. */
export function SetCurrentView(viewId)
{
    ui.view = viewId;
    NotifyInspectorChange();
}

/** The id of the card Properties is locked on, or null. */
export function LockedCardId()
{
    return ui.lockedCardId;
}

/** Locks Properties on a card, or frees it with null. */
export function SetLockedCardId(cardId)
{
    ui.lockedCardId = cardId;
    NotifyInspectorChange();
}

/** The card the inspector shows: the locked card while it exists, else the selected one. */
export function InspectedCard()
{
    const locked = state.cards.find((card) => card.id === ui.lockedCardId);
    return locked ?? state.cards.find((card) => card.id === state.selectedCardId);
}

/** What the inspector shows: GalleryKind.Cards or GalleryKind.Items (the last one touched). */
export function InspectedKind()
{
    return ui.kind;
}

/** True while the inspector shows a record that is neither a card nor gear. */
export function ShowsRecord()
{
    return ui.kind === inspector.record.inspectedKind;
}

/** The { kind, id } of the record the inspector shows, or null when it shows a card or gear. */
export function InspectedRecord()
{
    return ShowsRecord()
        ? ui.record
        : null;
}

/** Shows a record in Properties; the inspector redraws. */
export function ShowInspectedRecord(kind, id)
{
    ui.record = {
        kind,
        id,
    };
    ui.view = views.default;
    ShowInspectedKind(inspector.record.inspectedKind);
    NotifyInspectorChange();
}

/** Sets what the inspector shows without a redraw; true when it was another kind. */
export function ShowInspectedKind(kind)
{
    const changed = ui.kind !== kind;
    ui.kind = kind;
    if (changed)
    {
        SaveInspectedKind(kind);
    }
    return changed;
}

/** The equipment the inspector shows: the selected gear item, or undefined. */
export function InspectedItem()
{
    return FindGalleryEntity(state, GalleryKind.Items, state.selectedItemKey);
}

/** The key of the effect row unfolded, or null; it is not kept past the page. */
export function OpenEffectKey()
{
    return ui.openEffectKey;
}

/** Unfolds the effect row with this key, or folds it when it is the open one. */
export function ToggleOpenEffect(key)
{
    ui.openEffectKey = ui.openEffectKey === key
        ? null
        : key;
    NotifyInspectorChange();
}

/** The parts a section shows, in order. */
export function ShownParts(sectionId)
{
    return [...preferences().parts[sectionId]];
}

/** Replaces the parts a section shows. */
export function SetShownParts(sectionId, ids)
{
    preferences().parts[sectionId] = ValidParts(sectionId, ids);
    savePreferences();
    NotifyInspectorChange();
}

/** Brings the section's default parts back. */
export function ResetShownParts(sectionId)
{
    SetShownParts(sectionId, DefaultParts(sectionId));
}

/** The Card basics field ids shown, in order. */
export function ShownFieldIds()
{
    return ShownParts(inspector.ids.basics);
}

/** Replaces the Card basics fields shown. */
export function SetShownFieldIds(ids)
{
    SetShownParts(inspector.ids.basics, ids);
}

/** A section's settings as one object of text values. */
export function SectionSettings(sectionId)
{
    return {
        ...sections[sectionId]?.defaults,
        ...preferences().sections[sectionId],
    };
}

/** Replaces a section's settings. */
export function SetSectionSettings(sectionId, values)
{
    preferences().sections[sectionId] = { ...values };
    savePreferences();
    NotifyInspectorChange();
}
