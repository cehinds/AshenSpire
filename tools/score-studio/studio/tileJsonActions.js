// Tile actions that copy or export a record as JSON.
import handlerConfig from './tileActionHandlers.json' with { type: 'json' };
import { state } from './studioState.js';
import { Toast } from './toast.js';
import { SelectStudioCard } from './cardGallery.js';
import { RunPaneAction } from './paneActionHandlers.js';
import { buildStudioBundle } from '../customDecks.js';
import { BundleCards } from './boxArt/boxArtRecords.js';
import { downloadJsonFile } from '../studioToolsModal.js';
import {
    jsonFileName,
    nameOf,
    recordOf,
    say,
} from './tileActionShared.js';

const {
    paneActions,
    kinds,
    file,
    text,
} = handlerConfig;

/** A deck, loadout or class as a Studio bundle, the shape File > Import reads back. */
export function ListBundle(kind, id)
{
    const record = recordOf(kind, id);
    if (kind === kinds.deck)
    {
        return buildStudioBundle({
            name: record.name,
            cards: BundleCards(record, state.cards, record.cardIds),
            customDecks: [record],
        });
    }
    if (kind === kinds.class)
    {
        return buildStudioBundle({
            name: record.name,
            cards: ArtCardsOrNone(record),
            customClasses: [record],
        });
    }
    const itemKeys = new Set(record.itemKeys);
    return buildStudioBundle({
        name: record.name,
        cards: ArtCardsOrNone(record),
        items: state.items.filter(item => itemKeys.has(item.key)),
        loadouts: [record],
    });
}

/** A loadout bundles no cards unless its art comes from one. */
function ArtCardsOrNone(record)
{
    const cards = BundleCards(record, state.cards);
    return cards.length
        ? cards
        : null;
}

export function copyJsonAction({ kind, id })
{
    if (kind === kinds.card)
    {
        SelectStudioCard(id);
        RunPaneAction(paneActions.copyJson, {});
        return;
    }
    const data = kind === kinds.item
        ? recordOf(kind, id)
        : ListBundle(kind, id);
    const json = JSON.stringify(
        data,
        null,
        file.indent,
    );
    navigator.clipboard?.writeText(json).then(
        () => Toast(say(text.jsonCopied, { name: nameOf(kind, id) })),
    );
}

export function exportJsonAction({ kind, id })
{
    if (kind === kinds.card)
    {
        SelectStudioCard(id);
        RunPaneAction(paneActions.exportJson, {});
        return;
    }
    const data = kind === kinds.item
        ? {
            name: nameOf(kind, id),
            items: [recordOf(kind, id)],
        }
        : ListBundle(kind, id);
    downloadJsonFile(jsonFileName(id), data);
}
