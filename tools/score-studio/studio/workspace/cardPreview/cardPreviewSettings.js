// What the Card preview remembers between draws: the zoom, the compare and stress switches, and
// the cards picked by hand. The pane and its toolbar read them; neither owns them.
import config from '../config/cardPreview.json' with { type: 'json' };
import { CardPreviewZoom } from '../settings/layoutDefaults.js';
import { ZoomOption } from './cardPreviewFit.js';

const { zoom, stress, compare } = config;
const pickedIds = [];
let zoomId = null;

function storage()
{
    return globalThis.localStorage;
}

/** The cards picked by hand, in the order picked. */
export function PickedCardIds()
{
    return pickedIds;
}

/** Adds a card to the picked ones. */
export function PickCard(id)
{
    pickedIds.push(id);
}

/** Drops a card from the picked ones. */
export function UnpickCard(id)
{
    const at = pickedIds.indexOf(id);
    if (at >= 0)
    {
        pickedIds.splice(at, 1);
    }
}

/** The zoom option now chosen: the last choice wins, else the default layout's. */
export function CurrentZoomId()
{
    zoomId ??= storage()?.getItem(zoom.storageKey) ?? CardPreviewZoom();
    return ZoomOption(zoomId).id;
}

/** Keeps a zoom choice for the pane and the browser. */
export function ChooseZoom(id)
{
    zoomId = id;
    storage()?.setItem(zoom.storageKey, id);
}

/** True while the stress cards are shown. */
export function StressIsOn()
{
    return storage()?.getItem(stress.storageKey) === stress.on;
}

/** True while the saved and draft faces are shown side by side. */
export function CompareIsOn()
{
    return storage()?.getItem(compare.storageKey) === compare.on;
}

/** Sets the stress switch. */
export function SetStress(on)
{
    storage()?.setItem(
        stress.storageKey,
        on
            ? stress.on
            : String(),
    );
}

/** Sets the compare switch. */
export function SetCompare(on)
{
    storage()?.setItem(
        compare.storageKey,
        on
            ? compare.on
            : String(),
    );
}
