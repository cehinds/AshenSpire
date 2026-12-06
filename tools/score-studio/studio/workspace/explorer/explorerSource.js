// What the Solution Explorer reads from Studio: the files its Save writes (as registered) and the
// cards, equipment, decks and loadouts it holds, in the shape the explorer model takes.
import { RegisteredStudioSaveFiles } from '../../../studioSave.js';
import { LoadoutsChanged } from '../../../loadoutStore.js';
import { StudioSaveFileNames } from '../../../studioSaveFiles.js';
import { isAddedCard } from '../../../cardSelection.js';
import { state, StudioUi } from '../../studioState.js';
import { IsDirty, OpenTabs } from '../code/codeState.js';
import {
    ChangedSourcePaths,
    IsSourceChanged,
    KeepSourceText,
    SourceTextOf,
} from '../nav/sourceFiles.js';
import explorer from '../config/explorerConfig.js';
import { DeployPaneState } from '../deploy/deployState.js';
import { StudioEntrySource } from '../gallery/galleryStudioSource.js';
import { KindIds, KindOf } from '../kinds/kindRegistry.js';
import { RecordsOf } from '../kinds/kindRecords.js';
import { ChildrenOf, IsLinked, Rules } from '../kinds/hierarchy.js';
import { NestingOf } from './explorerHierarchy.js';
import actions from '../config/explorerActions.json' with { type: 'json' };
import { ExplorerFiles } from './explorerModel.js';

let latestKind = null;

/** Remembers which kind of record the gallery selected last, by the gallery's kind name. */
export function NoteSelectedKind(galleryKind)
{
    latestKind = actions.galleryKinds[galleryKind] ?? latestKind;
}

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

// Studio tracks unsaved decks and loadouts as a whole, so every list shows as changed together.
function decksChanged()
{
    const session = StudioUi.projectSession;
    return session
        ? session.HasUnsavedDecks()
        : Boolean(StudioUi.studioSaveUi?.hasUnsavedFile(StudioSaveFileNames.Decks));
}

function saveFileRow(saveFile)
{
    return {
        name: saveFile.name,
        path: saveFile.path,
    };
}

function idOf(kind, record)
{
    return record[KindOf(kind).source.idField];
}

// The rules the explorer draws: the nested ones that say how today's records are linked.
function nestedRules()
{
    return Rules.filter(rule => rule.nested && IsLinked(rule));
}

function nestingOf()
{
    const recordsByKind = Object.fromEntries(KindIds().map(kind => [kind, RecordsOf(kind)]));
    return NestingOf(
        nestedRules(),
        recordsByKind,
        idOf,
        ChildrenOf,
    );
}

function sourceFileRows()
{
    const paths = new Set(ChangedSourcePaths());
    for (const tab of OpenTabs())
    {
        if (tab.kind === explorer.kinds.source)
        {
            paths.add(tab.path);
        }
    }
    for (const [path, text] of Object.entries(state.gameContent || {}))
    {
        if (SourceTextOf(path) === undefined && typeof text === typeof '')
        {
            KeepSourceText(path, text, {
                baseline: state.gameContentBases?.[path] ?? text,
                changed: true,
            });
        }
        paths.add(path);
    }
    return [...paths].map((path) => ({
        path,
        changed: IsSourceChanged(path) || IsDirty(path) || Boolean(state.gameContent?.[path]),
    }));
}

function withDirtyFlags(files)
{
    return files.map((file) => (
        !file.changed && IsDirty(file.path)
            ? { ...file, changed: true }
            : file
    ));
}

/** The records the explorer lists, taken from Studio now. */
export function ExplorerSource()
{
    const entries = StudioEntrySource();
    return {
        saveFiles: RegisteredStudioSaveFiles().map(saveFileRow),
        sourceFiles: sourceFileRows(),
        cards: entries.cards.map(cardRow),
        items: entries.items.map(itemRow),
        decks: entries.decks,
        decksChanged: decksChanged(),
        loadoutsChanged: LoadoutsChanged(),
        loadouts: entries.loadouts,
        classes: entries.classes,
        characters: entries.characters,
        nesting: nestingOf(),
    };
}

/** Every file the explorer lists now. */
export function CurrentExplorerFiles()
{
    return withDirtyFlags(ExplorerFiles(ExplorerSource()));
}

/** What the work is on now, for the Active filter and Sync: tabs, selection and open lists. */
export function ExplorerActiveContext()
{
    const openIds = [...DeployPaneState().openIds];
    return {
        latestKind,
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
