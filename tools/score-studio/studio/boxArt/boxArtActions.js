// What the box art tile actions do to the Studio: set, clear and the Use art for menu. Every
// change is one undo step, drawn again everywhere and saved with the deck or loadout it is on.
import boxArtConfig from './boxArt.json' with { type: 'json' };
import { state } from '../studioState.js';
import { PushHistory } from '../history.js';
import { Toast } from '../toast.js';
import { StudioText } from '../../studioText.js';
import { ShowMenu } from '../workspace/kit/menu.js';
import { RecordsOf, UpdateRecord } from '../workspace/kinds/kindRecords.js';
import {
    GetLoadout,
    ListLoadouts,
    RunWithoutUndoPoint,
    UpsertLoadout,
} from '../../loadoutStore.js';
import {
    afterStateChange,
    nameOf,
    recordOf,
    undoToast,
} from '../tileActionShared.js';
import {
    BoxArtFromCard,
    BoxArtOf,
    WithBoxArtOrCleared,
} from './boxArtModel.js';
import {
    ArtTargets,
    DecksWithBoxArt,
    LoadoutWithBoxArt,
    UseArtForEntries,
} from './boxArtRecords.js';

const kinds = boxArtConfig.recordKinds;
const textPath = boxArtConfig.textPath;
const cardKind = boxArtConfig.cardKind;

function say(key, tokens)
{
    return StudioText(`${textPath}.${key}`, tokens);
}

/** The decks, then the loadouts, that can take art, as { kind, id, name }. */
export function CurrentArtTargets()
{
    return ArtTargets(
        state.customDecks || [],
        ListLoadouts(),
        RecordsOf(kinds.class),
    );
}

function writeRecord(kind, id, boxArt)
{
    if (kind === kinds.deck)
    {
        state.customDecks = DecksWithBoxArt(state.customDecks, id, boxArt);
        afterStateChange();
        return;
    }
    if (kind === kinds.class)
    {
        UpdateRecord(kind, id, record => WithBoxArtOrCleared(record, boxArt));
        afterStateChange();
        return;
    }
    RunWithoutUndoPoint(() =>
    {
        UpsertLoadout(LoadoutWithBoxArt(GetLoadout(id), boxArt));
    });
}

/** Sets (or, with null, clears) a deck's or loadout's art as one undo step. */
export function SetBoxArt({ kind, id }, boxArt)
{
    if (!recordOf(kind, id))
    {
        return false;
    }
    PushHistory();
    writeRecord(kind, id, boxArt);
    const messageKey = boxArt
        ? 'toast.set'
        : 'toast.cleared';
    undoToast(say(messageKey, { name: nameOf(kind, id) }));
    return true;
}

/** Clears the art of a tile's record; says so when it had none. */
export function ClearBoxArt({ kind, id })
{
    if (!BoxArtOf(recordOf(kind, id)))
    {
        Toast(say('toast.noArt', { name: nameOf(kind, id) }));
        return false;
    }
    return SetBoxArt({ kind, id }, null);
}

/** Opens the list of decks and loadouts a card's art can be used for, under the tile. */
export function OpenUseArtForMenu({ id, tile })
{
    const heads = Object.fromEntries(
        Object.entries(boxArtConfig.menuHeadKeys)
            .filter(([kind]) => kind in kinds)
            .map(([kind, key]) => [kind, say(key)]),
    );
    const entries = UseArtForEntries(
        id,
        CurrentArtTargets(),
        SetBoxArt,
        heads,
    );
    ShowMenu(
        tile,
        entries.length
            ? entries
            : [{ head: say('menu.noTargets') }],
    );
}

/** A card dropped on the art part of a deck or loadout tile: the card becomes its art. */
export function SetBoxArtFromDrop({ ids, targetKind, targetId })
{
    const target = {
        kind: targetKind,
        id: targetId,
    };
    const wasSet = SetBoxArt(
        target,
        BoxArtFromCard(ids[0]),
    );
    if (wasSet && ids.length > 1)
    {
        Toast(say('toast.oneCard', { name: nameOf(cardKind, ids[0]) }));
    }
    return wasSet;
}
