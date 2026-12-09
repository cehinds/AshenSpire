// The Deploy & Lists pane's content, from the workspace mockup: the deploy split button, search
// and Filter, one dense row per deck or loadout, and the summary under the list.
import paneConfig from './deployPane.json' with { type: 'json' };
import manifestConfig from './deployManifest.json' with { type: 'json' };
import tileConfig from './kit/tileActions.json' with { type: 'json' };
import { LoadDeployConfig } from './deployClient.js';
import {
    IsDeployed,
    MoveDeployed,
    SetDeployMode,
    SetMergeStrategy,
} from './deployManifest.js';
import {
    CurrentDeploy,
    OnDeployManifestChanged,
    UpdateDeploy,
} from './deployManifestStore.js';
import {
    DeployStatus,
    OnDeployStatusChanged,
} from './deployStatus.js';
import {
    DeployText,
    DeployPluralText,
    Words,
} from './deployText.js';
import {
    DeployAndPlay,
    ExportList,
    PromoteDeployedLists,
    ResetDeploy,
    SaveList,
    SaveListAs,
    ToggleDeploy,
} from './deployPaneActions.js';
import { RenderListRow } from './deployPaneRows.js';
import { DeployHead } from './deployPaneHead.js';
import { DeployFilter } from './deployPaneFilter.js';
import {
    OnRunTargetChanged,
    RunTargetLabel,
} from './deployRunTarget.js';
import {
    FindDeployList,
    ListDeployLists,
    OnLoadoutListsChanged,
    RemoveDeployEntry,
    RenameDeployList,
    TargetPath,
} from './deployListsSource.js';
import { Render } from '../dialogKit.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';

const {
    classes: Classes,
} = paneConfig;
const PaneWords = Words.pane;
const FooterWords = PaneWords.footer;
const StrategyKey = manifestConfig.stateKeys.mergeStrategy;
const NOT_FOUND = -1;

function rowKey(list)
{
    return [
        list.kind,
        list.id,
    ].join(paneConfig.idSeparator);
}

function matchesSearch(list, search)
{
    return !search || list.name.toLowerCase().includes(search.trim().toLowerCase());
}

export class DeployPane
{
    constructor()
    {
        this.search = '';
        this.openKeys = new Set();
        this.renamingKey = null;
        this.routeTable = null;
        this.handlers = this.#buildHandlers();
        this.filter = new DeployFilter(() => this.Refresh());
        this.head = new DeployHead({
            onDeploy: DeployAndPlay,
            onReset: ResetDeploy,
            onPromote: () => PromoteDeployedLists(this.routeTable),
            onStrategy: strategy => UpdateDeploy(deploy => SetMergeStrategy(deploy, strategy)),
        });
        this.#build();
        OnDeployManifestChanged(() => this.Refresh());
        OnDeployStatusChanged(() => this.#syncSummary());
        OnLoadoutListsChanged(() => this.Refresh());
        OnRunTargetChanged(() => this.#syncSummary());
        LoadDeployConfig().then((table) =>
        {
            this.routeTable = table;
            this.Refresh();
        });
    }

    get Element()
    {
        return this.root;
    }

    /** Draws the rows again from the Studio's lists and the local deploy. */
    Refresh()
    {
        if (IsWorkspaceOn())
        {
            return;
        }
        const rows = this.#rows();
        this.listElement.replaceChildren(...(rows.length
            ? rows
            : [this.#renderEmpty()]));
        this.#syncSummary();
    }

    /** Shows every list, unfolds the row and scrolls it into view (a tile's Edit). */
    RevealRow(kind, id)
    {
        this.search = '';
        this.searchInput.value = '';
        this.filter.ShowAll();
        this.openKeys.add(rowKey({
            kind,
            id,
        }));
        this.Refresh();
        const rowOfList = [...this.listElement.children]
            .find(row => row.dataset[tileConfig.attributes.id] === id);
        rowOfList?.scrollIntoView({ block: paneConfig.scrollBlock });
    }

    /** Focuses the search, for Configure Deploy Lists…. */
    FocusFirstControl()
    {
        this.searchInput.focus();
    }

    #build()
    {
        this.searchInput = Render({
            tag: DomTag.Input,
            type: InputType.search,
            className: Classes.control,
            placeholder: DeployText(PaneWords.searchPlaceholder),
        });
        this.searchInput.setAttribute(DomAttr.ariaLabel, DeployText(PaneWords.searchLabel));
        this.searchInput.addEventListener(DomEvent.Input, () =>
        {
            this.search = this.searchInput.value;
            this.Refresh();
        });
        this.listElement = Render({
            tag: DomTag.Div,
            className: Classes.list,
        });
        this.summaryElement = Render({
            tag: DomTag.Div,
            className: Classes.summary,
        });
        this.root = Render(
            {
                tag: DomTag.Div,
                className: Classes.root,
            },
            [
                this.head.Element,
                Render(
                    {
                        tag: DomTag.Div,
                        className: Classes.tools,
                    },
                    [
                        this.searchInput,
                        this.filter.Element,
                    ],
                ),
                this.listElement,
                Render(
                    {
                        tag: DomTag.Div,
                        className: Classes.footer,
                    },
                    [this.summaryElement],
                ),
            ],
        );
    }

    #renderEmpty()
    {
        return Render({
            tag: DomTag.Paragraph,
            className: Classes.empty,
            textContent: DeployText(this.#emptyWords()),
        });
    }

    #emptyWords()
    {
        const emptyWords = PaneWords.empty;
        if (this.filter.OnlyDeployed && !CurrentDeploy().lists.length)
        {
            return emptyWords.onlyDeployed;
        }
        return this.#allLists().length
            ? emptyWords.filtered
            : emptyWords.none;
    }

    #modeOptions()
    {
        const modes = this.routeTable?.deployModes || Object.keys(PaneWords.modes);
        return modes.map(mode => ({
            value: mode,
            label: PaneWords.modes[mode]
                ? DeployText(PaneWords.modes[mode])
                : mode,
            tip: PaneWords.modeTips[mode]
                ? DeployText(PaneWords.modeTips[mode])
                : '',
        }));
    }

    // Deployed lists first, in deploy order (last wins), then the rest by kind.
    #allLists()
    {
        const deployed = CurrentDeploy().lists
            .map(entry => FindDeployList(entry.kind, entry.id))
            .filter(Boolean);
        const deployedIds = new Set(deployed.map(list => list.id));
        const others = paneConfig.kindOrder
            .flatMap(kind => ListDeployLists(kind))
            .filter(list => !deployedIds.has(list.id));
        return [
            ...deployed,
            ...others,
        ];
    }

    #rows()
    {
        const deploy = CurrentDeploy();
        const modes = this.#modeOptions();
        const deployedIds = deploy.lists.map(entry => entry.id);
        const modeById = new Map(deploy.lists.map(entry => [
            entry.id,
            entry.deployMode,
        ]));
        return this.#allLists()
            .filter(list => matchesSearch(list, this.search))
            .filter(list => this.filter.Allows(list, IsDeployed(deploy, list.id)))
            .map((list) =>
            {
                const deployedIndex = deployedIds.indexOf(list.id);
                return RenderListRow(
                    list,
                    {
                        isOpen: this.openKeys.has(rowKey(list)),
                        isRenaming: this.renamingKey === rowKey(list),
                        isDeployed: deployedIndex !== NOT_FOUND,
                        deployMode: modeById.get(list.id) ?? list.deployMode,
                        canMoveUp: deployedIndex > 0,
                        canMoveDown: deployedIndex !== NOT_FOUND
                            && deployedIndex < deployedIds.length - 1,
                        modes,
                        search: this.search,
                        targetPath: TargetPath(list.kind, this.routeTable),
                    },
                    this.handlers,
                );
            });
    }

    #buildHandlers()
    {
        return {
            onToggleOpen: list => this.#toggleOpen(list),
            onRename: list => this.#startRename(list),
            onCommitRename: (list, name) => this.#commitRename(list, name),
            onCancelRename: () => this.#cancelRename(),
            onRemoveEntry: (list, entry) => RemoveDeployEntry(list.kind, list.id, entry),
            onSave: list => SaveList(list, this.routeTable),
            onSaveAs: list => this.#saveAs(list),
            onExport: list => ExportList(list),
            onToggleDeploy: list => ToggleDeploy(list),
            onMode: (list, mode) => UpdateDeploy(deploy => SetDeployMode(deploy, list.id, mode)),
            onMove: (list, step) => this.#move(list, step),
        };
    }

    #toggleOpen(list)
    {
        const key = rowKey(list);
        if (this.openKeys.has(key))
        {
            this.openKeys.delete(key);
        }
        else
        {
            this.openKeys.add(key);
        }
        this.Refresh();
    }

    #startRename(list)
    {
        this.renamingKey = rowKey(list);
        this.Refresh();
    }

    #cancelRename()
    {
        this.renamingKey = null;
        this.Refresh();
    }

    #commitRename(list, name)
    {
        if (this.renamingKey !== rowKey(list))
        {
            return;
        }
        this.renamingKey = null;
        if (name && name !== list.name)
        {
            RenameDeployList(list.kind, list.id, name);
        }
        this.Refresh();
    }

    async #saveAs(list)
    {
        const copy = await SaveListAs(list);
        if (copy)
        {
            this.openKeys.add(rowKey(copy));
        }
        this.Refresh();
    }

    #move(list, step)
    {
        const ids = CurrentDeploy().lists.map(entry => entry.id);
        const from = ids.indexOf(list.id);
        UpdateDeploy(deploy => MoveDeployed(deploy, from, from + step));
    }

    #syncSummary()
    {
        const deploy = CurrentDeploy();
        const strategies = this.routeTable?.mergeStrategies
            || Object.keys(FooterWords.strategies);
        const strategy = deploy[StrategyKey];
        const count = deploy.lists.length;
        this.head.Sync({
            count,
            strategy,
            strategies,
            unavailable: DeployStatus().unavailable,
        });
        this.summaryElement.textContent = DeployPluralText(
            FooterWords.summary,
            count,
            {
                strategy: FooterWords.strategies[strategy]
                    ? DeployText(FooterWords.strategies[strategy])
                    : strategy,
                target: RunTargetLabel(),
            },
        );
    }
}
