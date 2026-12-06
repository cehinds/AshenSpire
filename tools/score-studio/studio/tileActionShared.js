// Helpers every tile action shares: words, the undo toast, record names and lookups, and the
// refresh after a state change.
import handlerConfig from './tileActionHandlers.json' with { type: 'json' };
import { state } from './studioState.js';
import { StudioText } from '../studioText.js';
import { UndoLast } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { Toast } from './toast.js';
import { GetLoadout } from '../loadoutStore.js';
import { FindRecord } from './workspace/kinds/kindRecords.js';

const {
    kinds,
    file,
    text,
} = handlerConfig;

export function say(key, tokens)
{
    return StudioText(key, tokens);
}

export function undoToast(message)
{
    Toast(
        message,
        {
            actionLabel: say(text.undo),
            onAction: UndoLast,
        },
    );
}

export function nameOf(kind, id)
{
    return recordOf(kind, id)?.name || id;
}

export function partWords(path, parts, tokens = {})
{
    return Object.fromEntries(parts.map(part => [
        part,
        StudioText([...path, part].join(handlerConfig.pathJoiner), tokens),
    ]));
}

export function jsonFileName(id)
{
    return `${id}${file.extension}`;
}

// A kind with no finder of its own is found through the kind registry's source.
export function recordOf(kind, id)
{
    const finders = {
        [kinds.card]: () => state.cards.find(card => card.id === id),
        [kinds.item]: () => state.items.find(item => item.key === id),
        [kinds.deck]: () => (state.customDecks || []).find(deck => deck.id === id),
        [kinds.loadout]: () => GetLoadout(id),
    };
    return (finders[kind] ?? (() => FindRecord(kind, id)))();
}

export function afterStateChange()
{
    SaveDraft({ autoName: false });
    SyncAllViews();
}
