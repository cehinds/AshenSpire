// The Deploy & Lists pane's content: Local Deploy, Decks and Loadouts tabs with a filter, the
// list rows, and the sticky footer (merge strategy, Reset, Promote…, Deploy & Play).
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
import { RenderListCard } from './deployPaneRows.js';
import {
    FindDeployList,
    ListDeployLists,
    OnLoadoutListsChanged,
    RemoveDeployEntry,
    RenameDeployList,
    TargetPath,
} from './deployListsSource.js';
import { ReadStoredJson, WriteStoredJson } from './studioEnv.js';
import { Render } from '../dialogKit.js';

const {
    attributes: Attribute,
    classes: Classes,
    events: Events,
    roles: Roles,
    storageKeys: StorageKey,
    tags: Tags,
    types: Types,
    values: Values,
} = paneConfig;
const PaneWords = Words.pane;
const FooterWords = PaneWords.footer;
const StrategyKey = manifestConfig.stateKeys.mergeStrategy;

function tabById(id)
{
    return paneConfig.tabs.find(tab => tab.id === id)
        || paneConfig.tabs.find(tab => tab.id === paneConfig.defaultTab);
}

function rowKey(list)
{
    return [
        list.kind,
        list.id,
    ].join(paneConfig.idSeparator);
}

function matchesSearch(list, search)
{
    return !search || list.name.toLowerCase().includes(search.toLowerCase());
}

export class DeployPane
{
    constructor()
    {
        this.tabId = tabById(ReadStoredJson(StorageKey.tab, null)).id;
        this.search = '';
        this.openKeys = new Set();
        this.renamingKey = null;
        this.routeTable = null;
        this.handlers = this.#buildHandlers();
        this.#build();
        OnDeployManifestChanged(() => this.Refresh());
        OnDeployStatusChanged(() => this.#syncFooter());
        OnLoadoutListsChanged(() => this.Refresh());
        LoadDeployConfig().then((table) =>
        {
            this.routeTable = table;
            this.#syncFooter();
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
        const rows = this.#rows();
        this.listElement.replaceChildren(...(rows.length
            ? rows
            : [this.#renderEmpty()]));
        this.#syncFooter();
    }

    /** Shows the list's tab, unfolds its row and scrolls it into view (a tile's Edit). */
    RevealRow(kind, id)
    {
        const tab = paneConfig.tabs.find(entry => entry.kind === kind);
        if (!tab)
        {
            return;
        }
        this.tabId = tab.id;
        WriteStoredJson(StorageKey.tab, tab.id);
        this.search = '';
        this.searchInput.value = '';
        this.openKeys.add(rowKey({
            kind,
            id,
        }));
        this.#markActiveTab();
        this.Refresh();
        const rowOfList = [...this.listElement.children]
            .find(row => row.dataset[tileConfig.attributes.id] === id);
        rowOfList?.scrollIntoView({ block: paneConfig.scrollBlock });
    }

    /** Focuses the filter, for Configure Deploy Lists…. */
    FocusFirstControl()
    {
        this.searchInput.focus();
    }

    #build()
    {
        this.tabButtons = paneConfig.tabs.map(tab => this.#renderTab(tab));
        this.searchInput = Render({
            tag: Tags.search,
            type: Types.search,
            className: Classes.search,
            placeholder: DeployText(PaneWords.searchPlaceholder),
        });
        this.searchInput.setAttribute(Attribute.ariaLabel, DeployText(PaneWords.searchLabel));
        this.searchInput.addEventListener(Events.input, () =>
        {
            this.search = this.searchInput.value;
            this.Refresh();
        });
        this.listElement = Render({
            tag: Tags.list,
            className: Classes.list,
        });
        this.root = Render(
            {
                tag: Tags.root,
                className: Classes.root,
            },
            [
                this.#renderTabsBar(),
                this.listElement,
                this.#renderFooter(),
            ],
        );
        this.#markActiveTab();
    }

    #renderTabsBar()
    {
        const tabs = Render(
            {
                tag: Tags.tabs,
                className: Classes.tabs,
            },
            this.tabButtons,
        );
        tabs.setAttribute(Attribute.role, Roles.tablist);
        tabs.setAttribute(Attribute.ariaLabel, DeployText(PaneWords.tabsLabel));
        return Render(
            {
                tag: Tags.block,
                className: Classes.tabsBar,
            },
            [
                tabs,
                this.searchInput,
            ],
        );
    }

    #renderTab(tab)
    {
        const button = Render({
            tag: Tags.tab,
            type: Types.button,
            className: Classes.tab,
            textContent: DeployText(PaneWords.tabs[tab.id]),
        });
        button.setAttribute(Attribute.role, Roles.tab);
        button.addEventListener(Events.click, () =>
        {
            this.tabId = tab.id;
            WriteStoredJson(StorageKey.tab, tab.id);
            this.#markActiveTab();
            this.Refresh();
        });
        return button;
    }

    #markActiveTab()
    {
        paneConfig.tabs.forEach((tab, index) =>
        {
            const isActive = tab.id === this.tabId;
            this.tabButtons[index].classList.toggle(Classes.tabActive, isActive);
            this.tabButtons[index].setAttribute(Attribute.ariaSelected, String(isActive));
        });
    }

    #renderEmpty()
    {
        const hasSearch = Boolean(this.search);
        return Render({
            tag: Tags.empty,
            className: Classes.empty,
            textContent: DeployText(hasSearch
                ? PaneWords.empty.filtered
                : PaneWords.empty[this.tabId]),
        });
    }

    #modeOptions()
    {
        const modes = this.routeTable?.deployModes || Object.keys(PaneWords.modes);
        return modes.map(mode => ({
            value: mode,
            label: PaneWords.modes[mode]
                ? DeployText(PaneWords.modes[mode])
                : mode,
        }));
    }

    #lists()
    {
        const kind = tabById(this.tabId).kind;
        const deploy = CurrentDeploy();
        if (kind)
        {
            return ListDeployLists(kind).map(list => ({
                list,
                deployMode: list.deployMode,
            }));
        }
        return deploy.lists
            .map(entry => ({
                list: FindDeployList(entry.kind, entry.id),
                deployMode: entry.deployMode,
            }))
            .filter(row => row.list);
    }

    #rows()
    {
        const deploy = CurrentDeploy();
        const isDeployTab = !tabById(this.tabId).kind;
        const modes = this.#modeOptions();
        return this.#lists()
            .filter(row => matchesSearch(row.list, this.search))
            .map(row => RenderListCard(
                row.list,
                {
                    isOpen: this.openKeys.has(rowKey(row.list)),
                    isRenaming: this.renamingKey === rowKey(row.list),
                    showMode: isDeployTab,
                    reorderable: isDeployTab,
                    acceptsDrops: !isDeployTab,
                    isDeployed: IsDeployed(deploy, row.list.id),
                    deployMode: row.deployMode,
                    modes,
                    targetPath: TargetPath(row.list.kind, this.routeTable),
                },
                this.handlers,
            ));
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
            onReorder: (fromId, toId) => this.#reorder(fromId, toId),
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

    #reorder(fromId, toId)
    {
        const ids = CurrentDeploy().lists.map(entry => entry.id);
        UpdateDeploy(deploy => MoveDeployed(deploy, ids.indexOf(fromId), ids.indexOf(toId)));
    }

    #renderFooter()
    {
        this.mergeSelect = Render({
            tag: Tags.select,
            className: Classes.mode,
            title: DeployText(FooterWords.mergeTip),
        });
        this.mergeSelect.addEventListener(
            Events.change,
            () => UpdateDeploy(deploy => SetMergeStrategy(deploy, this.mergeSelect.value)),
        );
        this.resetButton = this.#footerButton(FooterWords.reset, Classes.button, ResetDeploy);
        this.promoteButton = this.#footerButton(
            FooterWords.promote,
            Classes.button,
            () => PromoteDeployedLists(this.routeTable),
        );
        this.deployButton = this.#footerButton(
            FooterWords.deployPlay,
            Classes.primary,
            DeployAndPlay,
        );
        const label = Render(
            {
                tag: Tags.label,
                className: Classes.sub,
            },
            [
                Render({
                    tag: Tags.name,
                    textContent: DeployText(FooterWords.mergeLabel),
                }),
                this.mergeSelect,
            ],
        );
        return Render(
            {
                tag: Tags.footer,
                className: Classes.footer,
            },
            [
                label,
                Render(
                    {
                        tag: Tags.block,
                        className: Classes.footerRight,
                    },
                    [
                        this.resetButton,
                        this.promoteButton,
                        this.deployButton,
                    ],
                ),
            ],
        );
    }

    #footerButton(words, className, run)
    {
        const button = Render({
            tag: Tags.action,
            type: Types.button,
            className,
            textContent: DeployText(words),
        });
        button.addEventListener(Events.click, run);
        return button;
    }

    #syncFooter()
    {
        const strategies = this.routeTable?.mergeStrategies
            || Object.keys(FooterWords.strategies);
        if (this.mergeSelect.options.length !== strategies.length)
        {
            this.mergeSelect.replaceChildren(...strategies.map(strategy => Render({
                tag: Tags.option,
                value: strategy,
                textContent: FooterWords.strategies[strategy]
                    ? DeployText(FooterWords.strategies[strategy])
                    : strategy,
            })));
        }
        this.mergeSelect.value = CurrentDeploy()[StrategyKey];
        const unavailable = DeployStatus().unavailable;
        for (const button of [
            this.resetButton,
            this.promoteButton,
            this.deployButton,
        ])
        {
            button.disabled = unavailable;
            button.title = unavailable
                ? DeployText(PaneWords.unavailable)
                : '';
        }
        this.mergeSelect.disabled = unavailable;
    }
}
