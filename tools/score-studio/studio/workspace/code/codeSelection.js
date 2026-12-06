// What Studio has selected, as one { kind, ref }: the record the Inspector shows, or the card or
// equipment the gallery selected. Every kind answers from its kind file, so none is named here.
import { state } from '../../studioState.js';
import { InspectedKind, InspectedRecord } from '../inspector/inspectorState.js';
import { KindOfGallery, SelectionFieldOf } from '../kinds/kindCode.js';

function selectedByGallery()
{
    const kind = KindOfGallery(InspectedKind());
    const field = kind && SelectionFieldOf(kind.id);
    const ref = field && state[field];
    return ref
        ? {
            kind: kind.id,
            ref,
        }
        : null;
}

/** The selected record { kind, ref }, or null when nothing is selected. */
export function SelectedRecord()
{
    const inspected = InspectedRecord();
    return inspected
        ? {
            kind: inspected.kind,
            ref: inspected.id,
        }
        : selectedByGallery();
}
