// What a kind file says about how the Code view follows it: the Studio field that holds its
// selection and where the record sits in its JSON document. Pure over the registry.
import { Kinds, KindOf } from './kindRegistry.js';

const NO_PATH = [];

/** The Studio state field that holds the kind's selected record id, or undefined. */
export function SelectionFieldOf(kindId)
{
    return KindOf(kindId)?.code?.selectionState;
}

/** The JSON path of the record inside its document; [] when it is the whole document. */
export function RecordPathOf(kindId)
{
    return KindOf(kindId)?.code?.recordPath ?? NO_PATH;
}

/** The kind the gallery of that name lists (the inspector's cards or items), or undefined. */
export function KindOfGallery(galleryKind, kinds = Kinds())
{
    return kinds.find((kind) => kind.tile.gallery === galleryKind);
}
