// File > Import / export: the Studio bundle, one JSON file holding the cards, equipment, custom
// classes, decks and loadouts. Import merges it into what the Studio holds as one undo step.
import { currentStudioBundle, parseStudioBundle } from './customDecks.js';
import { downloadJsonFile } from './studioToolsModal.js';
import { ListLoadouts, MergeLoadouts } from './loadoutStore.js';
import { MigrateDecksIntoStore } from './studio/deckItemMigrationApply.js';
import { StudioText } from './studioText.js';

const BUNDLE_FILE_NAME = 'ashenspire-studio-bundle.json';
const FILE_ACCEPT = '.json,application/json';
const FILE_INPUT_TYPE = 'file';
const INPUT_TAG = 'input';
const CHANGE_EVENT = 'change';
const TEXT = 'toolsDialogs.toolsModal';
const FIRST_FILE = 0;
const NOT_FOUND = -1;

function say(key, tokens)
{
    return StudioText(`${TEXT}.${key}`, tokens);
}

function isNamed(row, key)
{
    return Boolean(row) && typeof row === 'object' && Boolean(row[key]);
}

// A row with the same key replaces the held one in place; a new row goes to the front or back.
function mergeRows(held, rows, key, add)
{
    const incoming = rows.filter(row => isNamed(row, key));
    for (const row of incoming)
    {
        const at = held.findIndex(other => other[key] === row[key]);
        if (at !== NOT_FOUND)
        {
            held[at] = row;
            continue;
        }
        add(held, row);
    }
    return incoming.length;
}

const putFirst = (held, row) => held.unshift(row);
const putLast = (held, row) => held.push(row);

export function InitStudioBundleUi(ctx)
{
    const {
        state,
        pushHistory,
        saveDraft,
        syncAllViews,
        toast,
        normalizeStudioCard,
        studioCardOverrides,
        afterImport,
    } = ctx;

    function mergeCards(cards)
    {
        const count = mergeRows(
            state.cards,
            (cards ?? []).map(card => (
                isNamed(card, 'id')
                    ? normalizeStudioCard({ ...card, _edited: true })
                    : card
            )),
            'id',
            putFirst,
        );
        studioCardOverrides.clear();
        return count;
    }

    function mergeItems(items)
    {
        return mergeRows(
            state.items,
            (items ?? []).map(item => (
                isNamed(item, 'key')
                    ? {
                        ...structuredClone(item),
                        _edited: true,
                    }
                    : item
            )),
            'key',
            putFirst,
        );
    }

    function applyBundle(rawText)
    {
        const bundle = parseStudioBundle(rawText);
        pushHistory();
        const cardCount = Array.isArray(bundle.cards)
            ? mergeCards(bundle.cards)
            : 0;
        const itemCount = Array.isArray(bundle.items)
            ? mergeItems(bundle.items)
            : 0;
        mergeRows(state.customClasses, bundle.customClasses, 'id', putLast);
        // Bundle loadouts land before its decks, so a deck's old itemKeys never duplicate them.
        MergeLoadouts(bundle.loadouts);
        mergeRows(
            state.customDecks,
            MigrateDecksIntoStore(bundle.customDecks.filter(deck => deck?.id)),
            'id',
            putLast,
        );
        syncAllViews();
        afterImport();
        saveDraft({ autoName: false });
        toast(say(
            'loadedJson',
            {
                cards: cardCount,
                items: itemCount,
                decks: bundle.customDecks.length,
                classes: bundle.customClasses.length,
            },
        ));
    }

    function importText(rawText)
    {
        try
        {
            applyBundle(rawText);
        }
        catch (error)
        {
            toast(say('invalidJson', { message: error.message }));
        }
    }

    async function readChosenFile(input)
    {
        const file = input.files?.[FIRST_FILE];
        if (file)
        {
            importText(await file.text());
        }
    }

    return {
        /** Merges a bundle given as text; a text that is not a bundle is refused with a toast. */
        ImportText: importText,

        /** Asks for a bundle file and merges it in. */
        Import()
        {
            const input = document.createElement(INPUT_TAG);
            input.type = FILE_INPUT_TYPE;
            input.accept = FILE_ACCEPT;
            input.addEventListener(CHANGE_EVENT, () => readChosenFile(input));
            input.click();
        },

        /** Downloads everything the Studio holds as one bundle file. */
        Export()
        {
            downloadJsonFile(
                BUNDLE_FILE_NAME,
                currentStudioBundle(state, ListLoadouts(), say('fullBundleName')),
            );
            toast(say('exportedFullBundle'));
        },
    };
}
