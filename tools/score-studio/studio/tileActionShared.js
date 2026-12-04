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
    const found = {
        [kinds.card]: () => state.cards.find(card => card.id === id),
        [kinds.item]: () => state.items.find(item => item.key === id),
        [kinds.deck]: () => (state.customDecks || []).find(deck => deck.id === id),
        [kinds.loadout]: () => GetLoadout(id),
    }[kind]();
    return found?.name || id;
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

export function recordOf(kind, id)
{
    return {
        [kinds.card]: () => state.cards.find(card => card.id === id),
        [kinds.item]: () => state.items.find(item => item.key === id),
        [kinds.deck]: () => (state.customDecks || []).find(deck => deck.id === id),
        [kinds.loadout]: () => GetLoadout(id),
    }[kind]();
}

export function afterStateChange()
{
    SaveDraft({ autoName: false });
    SyncAllViews();
}
