// What the Solution Explorer reads from Studio: the files its Save writes (as registered) and the
// cards, equipment, decks and loadouts it holds, in the shape the explorer model takes.
import { RegisteredStudioSaveFiles } from '../../../studioSave.js';
import { isAddedCard } from '../../../cardSelection.js';
import { state } from '../../studioState.js';
import { OpenTabs } from '../code/codeState.js';
import { DeployPaneState } from '../deploy/deployState.js';
import { StudioEntrySource } from '../gallery/galleryStudioSource.js';
import { ExplorerFiles } from './explorerModel.js';

function isChanged(card)
{
    return Boolean(card._edited) || isAddedCard(card);
}

function cardRow(card)
{
    return {
        id: card.id,
        name: card.name,
        changed: isChanged(card),
    };
}

function itemRow(item)
{
    return {
        key: item.key,
        name: item.name,
        changed: Boolean(item._edited),
    };
}

function saveFileRow(saveFile)
{
    return {
        name: saveFile.name,
        path: saveFile.path,
    };
}

/** The records the explorer lists, taken from Studio now. */
export function ExplorerSource()
{
    const entries = StudioEntrySource();
    return {
        saveFiles: RegisteredStudioSaveFiles().map(saveFileRow),
        cards: entries.cards.map(cardRow),
        items: entries.items.map(itemRow),
        decks: entries.decks,
        loadouts: entries.loadouts,
    };
}

/** Every file the explorer lists now. */
export function CurrentExplorerFiles()
{
    return ExplorerFiles(ExplorerSource());
}

/** What the work is on now, for the Active filter and Sync: tabs, selection and open lists. */
export function ExplorerActiveContext()
{
    const openIds = [...DeployPaneState().openIds];
    return {
        tabPaths: OpenTabs().map((tab) => tab.path),
        selected: {
            card: state.selectedCardId,
            item: state.selectedItemKey,
        },
        openLists: {
            deck: openIds,
            loadout: openIds,
        },
    };
}
