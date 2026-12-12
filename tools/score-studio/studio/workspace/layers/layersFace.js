// Where the Layers panel meets the card face: which face is shown, which elements each part
// names on it, which selectable parts sit inside them, and which parts are locked.
import { gameBalance, PartSelectors } from '../../../engineAdapter.js';
import {
    PartsOnFace,
    FacePartById,
    SameFaceEntry,
    SelectedFaceParts,
    SetFacePartLockCheck,
} from '../../faceSelection.js';
import config from './layers.json' with { type: 'json' };

const ID_TOKEN = '{id}';
let lockedSelectors = [];

/** The face the panel lists: the Card preview's, else the selected card's tile in the Gallery. */
export function ShownFace(cardId)
{
    for (const template of config.faceSelectors)
    {
        const found = document.querySelector(template.replace(ID_TOKEN, cardId));
        if (found)
        {
            return found;
        }
    }
    return null;
}

/** The elements a card view part names on a face. */
export function PartElements(face, part)
{
    const { cardViews, illustratedCard } = gameBalance;
    const selectors = PartSelectors(part, illustratedCard.textRules.sections, cardViews.syntax);
    return selectors.flatMap((selector) => [...face.querySelectorAll(selector)]);
}

function entriesInside(face, elements)
{
    return PartsOnFace(face)
        .filter((item) => elements.some((element) => element.contains(item.element)));
}

/** A row per selectable part that sits inside a part's elements, below the part's own row. */
export function ChildRows(face, parentRow, elements)
{
    return entriesInside(face, elements)
        .filter((item) => !elements.includes(item.element))
        .map((item) => ({
            key: [parentRow.key, item.entry.partId, item.entry.markId].join(config.blank),
            partId: item.entry.partId,
            label: [FacePartById(item.entry.partId)?.label, item.entry.markId]
                .filter(Boolean)
                .join(config.markJoiner),
            parentKey: parentRow.key,
            type: parentRow.type,
            state: parentRow.state,
            locked: parentRow.locked,
            entries: [item.entry],
            elements: [item.element],
            isChild: true,
        }));
}

/** The parts under a row's element, as the card's own right-click lists them: { entry, element }. */
export function PartsUnder(face, element)
{
    return PartsOnFace(face)
        .filter((item) => item.element.contains(element) || item.element === element)
        .sort((left, right) => right.depth - left.depth);
}

/** The selectable entries that a part's own elements are. */
export function OwnEntries(face, elements)
{
    return PartsOnFace(face)
        .filter((item) => elements.includes(item.element))
        .map((item) => item.entry);
}

/** The selectable entries and elements of one part on a face, such as the Rules text box. */
export function PartOnFace(face, partId)
{
    const found = PartsOnFace(face).filter((item) => item.entry.partId === partId);

    return {
        elements: found.map((item) => item.element),
        entries: found.map((item) => item.entry),
    };
}

/** True when any of the row's entries is selected on the face. */
export function RowIsSelected(row)
{
    const selected = SelectedFaceParts();
    return (row.entries ?? [])
        .some((entry) => selected.some((chosen) => SameFaceEntry(chosen, entry)));
}

/** Tells the face which elements are locked; a locked part cannot be hovered or selected. */
export function UseLockedParts(rows)
{
    lockedSelectors = rows
        .filter((row) => row.locked && !row.isChild)
        .flatMap((row) => row.elements);
    SetFacePartLockCheck((element) => lockedSelectors
        .some((locked) => locked === element || locked.contains(element)));
}
