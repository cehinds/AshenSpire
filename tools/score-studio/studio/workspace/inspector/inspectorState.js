// What the inspector remembers: the view it shows, the lock, the Card basics fields shown and
// each section's settings. Only the last two persist; the card itself stays in Studio's state.
import { GetLayoutName } from '../panels/panelsStore.js';
import gallery from '../config/galleryConfig.js';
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
    pin: null,
    pending: null,
    openEffectKey: null,
    prefs: new Map(),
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

function preferenceKey(workspace)
{
    return workspace == null
        ? inspector.storageKey
        : inspector.storageKey + JSON.stringify([workspace]);
}

function preferences(workspace = GetLayoutName())
{
    const key = preferenceKey(workspace);
    if (!ui.prefs.has(key))
    {
        const stored = ReadStoredJson(key, ReadStoredJson(inspector.storageKey, {}));
        const defaults = defaultPrefs();
        ui.prefs.set(key, {
            parts: storedParts(stored, defaults),
            sections: {
                ...defaults.sections,
                ...stored.sections,
            },
        });
    }
    return ui.prefs.get(key);
}

function savePreferences(workspace = GetLayoutName())
{
    const key = preferenceKey(workspace);
    const value = preferences(workspace);
    WriteStoredJson(key, value);
    return JSON.stringify(ReadStoredJson(key, null)) === JSON.stringify(value);
}

/** Commits a complete field layout once, before the Inspector redraws its groups. */
export function SaveFieldLayout(workspace, rows, columns, width)
{
    const prefs = preferences(workspace);
    const id = inspector.ids.basics;
    prefs.parts[id] = ValidParts(id, rows.filter(row => !row.hidden).map(row => row.id));
    prefs.sections[id] = { ...prefs.sections[id], columns };
    if (width !== undefined)
    {
        prefs.sections[id].labelWidth = String(width);
    }
    return savePreferences(workspace);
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

/** The entity all inspector tools currently edit, using gallery kind ids. */
export function InspectorTarget()
{
    if (ShowsRecord())
    {
        return InspectedRecord();
    }
    const item = InspectedKind() === GalleryKind.Items;
    const id = item ? InspectedItem()?.key : InspectedCard()?.id;
    return id ? { kind: item ? gallery.kinds.item : gallery.kinds.card, id } : null;
}

/** Clears a stale pin when the target disappears or another editor changes it. */
export function InspectorPin()
{
    if (ui.pin && !matches(ui.pin, InspectorTarget()))
    {
        SetInspectorPin(null);
    }
    return ui.pin;
}

function matches(left, right)
{
    return left.kind === right?.kind && left.id === right?.id;
}

/** Replaces the lock and clears deferred navigation, leaving redraw to the caller. */
export function SetInspectorPin(target)
{
    ui.pin = target ? { kind: target.kind, id: target.id } : null;
    ui.pending = null;
}

/** A locked inspector must keep editing the active entity while browsing the gallery. */
export function DeferBrowse(entry)
{
    if (!InspectorPin())
    {
        return false;
    }
    ui.pending = matches(ui.pin, entry) ? null : { kind: entry.kind, id: entry.id };
    return true;
}

/** Routes an explicit edit through the real object selector before applying lock policy. */
export function SelectForEdit(entry, select, retarget)
{
    const pin = InspectorPin();
    const changed = Boolean(pin && !matches(pin, entry));
    SetInspectorPin(null);
    select(entry);
    if (pin && (!changed || retarget) && matches(entry, InspectorTarget()))
    {
        SetInspectorPin(entry);
    }
    return { wasLocked: Boolean(pin), changed };
}

/** The last gallery selection made while locked, if any. */
export function PendingSelection()
{
    return InspectorPin() ? ui.pending : null;
}

/** The card the inspector shows and edits. */
export function InspectedCard()
{
    return state.cards.find((card) => card.id === state.selectedCardId);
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
