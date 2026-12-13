// One command index for the visible shortcuts, settings explorer and project tools.
// Each launch resolves against the live command state, never the last drawn menu.
import catalog from '../../../workshop/catalog.json' with { type: 'json' };
import { OnExtensionChange } from '../systems/registry.js';
import { OnFavoritesChange } from '../menus/toolFinder.js';
import { InspectorTarget } from '../inspector/inspectorState.js';
import { WorkspaceToast } from '../kit/toast.js';
import { PreviewFilteredEntry, RevealGalleryEntry } from '../gallery/galleryGrid.js';
import {
    LayoutMenu,
    PhoneNavigation,
    ShortcutMenu,
    WorkspaceTabs,
} from './shell.js';
import config from './desk.json' with { type: 'json' };
import finder from '../menus/toolFinder.json' with { type: 'json' };
import { LoadContentConfig } from '../../../contentEditor/contentConfig.js';
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { DomTag, KeyName } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Documents } from '../documents/host.js';
import { CustomModal, IsModalOpen, Modal } from '../kit/modal.js';
import { RevealPane } from '../hosted/revealPane.js';
import { RevealRulesPane } from '../menus/rulesPaneReveal.js';
import { ShowGameRulesSection } from '../../gameRulesHost.js';
import { EntriesSourceRows } from '../gallery/galleryFilterState.js';
import { ApplyWindowLayout } from '../menus/layoutActions.js';
import { BuiltInLayouts, SavedLayoutEntry } from '../panels/panelsLayoutsModel.js';
import { GetFoldedKeys, GetLayoutName, GetPanels } from '../panels/panelsStore.js';
import { EditEntry } from '../gallery/galleryActions.js';
import { StudioUi } from '../../studioState.js';
import { ObjectTool, DeskSettings, FilterTools, Groups, Remember, Shortcuts, SourceTool } from './model.js';

const { words, classes, attrs } = config;
let host;
let sources;
let loading;
let before;

function settings()
{
    return DeskSettings(ReadStoredJson(config.storage, {}), ReadStoredJson(finder.storageKey, {})?.pins);
}

function save(value)
{
    const { mode, hidden, recent } = value;
    WriteStoredJson(config.storage, { mode, hidden, recent });
}

function action(text, style, click)
{
    const button = El(DomTag.Button, style, text);
    button.onclick = click;
    return button;
}

function index(objects = false)
{
    const rows = new Map(host.build().map(row => [row.key, row]));
    for (const section of sources ?? [])
    {
        const row = SourceTool(section);
        rows.set(row.key, { ...rows.get(row.key), ...row });
    }
    rows.delete(config.barKey);
    for (const template of catalog.templates)
    {
        const key = config.templatesPrefix + template.id;
        const row = {
            key, template, label: template.name, name: words.template,
            group: template.kind, fields: template.description, run: () => host.create(template.id),
        };
        rows.set(key, row);
    }
    if (objects && StudioUi.projectSession)
    {
        for (const entry of EntriesSourceRows())
        {
            const row = ObjectTool(StudioUi.projectSession.Id, entry);
            rows.set(row.key, row);
        }
    }
    return rows;
}

function load()
{
    loading ??= LoadContentConfig().then(data =>
    {
        sources = data.sections;
    }).catch(error =>
    {
        loading = null;
        throw error;
    });
    return loading;
}

function reason(row)
{
    return row?.unavailable || (!row?.run && !row?.object && !row?.section && (row?.stateTip || words.unavailable));
}

async function run(key)
{
    try
    {
        const row = index(key.startsWith(config.objectPrefix)).get(key);
        if (!row || reason(row))
        {
            throw new Error(row ? reason(row) : words.missing);
        }
        if (row.object)
        {
            const { id, kind } = row.object;
            index().get(config.browsePrefix + kind)?.run?.();
            EditEntry(row.object);
            if (PreviewFilteredEntry(row.object))
            {
                WorkspaceToast(words.outside, null);
            }
            requestAnimationFrame(() =>
            {
                RevealGalleryEntry(kind, id);
                if (matchMedia(config.phone).matches)
                {
                    document.querySelector(config.inspector)?.scrollIntoView(config.phoneScroll);
                }
            });
        }
        else if (row.section)
        {
            RevealRulesPane();
            if (!await ShowGameRulesSection(row.section))
            {
                throw new Error(words.missing);
            }
            requestAnimationFrame(() => document.querySelector(config.focusSection)?.scrollIntoView(config.scroll));
        }
        else if (Object.hasOwn(config.openPanes, key))
        {
            const pane = config.openPanes[key];
            if (key === config.rules)
            {
                RevealRulesPane();
            }
            else
            {
                RevealPane(pane);
            }
        }
        else
        {
            await row.run();
        }
        const value = settings();
        save({ ...value, recent: Remember(value, key) });
    }
    catch (error)
    {
        await Modal({ title: words.error, text: error.message });
    }
}

function arrange(layout)
{
    const target = InspectorTarget();
    ApplyWindowLayout(layout);
    if (target)
    {
        requestAnimationFrame(() => RevealGalleryEntry(target.kind, target.id));
    }
}

function layoutButtons(value)
{
    const id = config.layoutIds[value.mode];
    const layout = id && BuiltInLayouts().find(entry => entry.id === id);
    const buttons = [];
    if (layout)
    {
        const apply = action(words.arrange, classes.arrange, () =>
        {
            before ??= SavedLayoutEntry(GetLayoutName(), GetPanels(), [...GetFoldedKeys()]);
            arrange(layout);
            RefreshDesk();
        });
        apply.title = [words.arrangeTip, layout.name, layout.note].join(config.join);
        buttons.push(apply);
    }
    if (before)
    {
        const restore = action(words.restore, classes.revert, () =>
        {
            arrange(before);
            before = null;
            RefreshDesk();
        });
        restore.title = words.restoreTip;
        buttons.push(restore);
    }
    return buttons;
}

export function RefreshDesk()
{
    if (!host)
    {
        return;
    }
    const value = settings();
    const mode = El(DomTag.Select, classes.mode);
    mode.title = words.modeHelp;
    mode.setAttribute(attrs.label, words.mode);
    const sets = [...config.sets, { id: config.pinned, label: words.pins }];
    for (const set of sets)
    {
        mode.add(new Option(set.label, set.id, false, set.id === value.mode));
    }
    mode.onchange = () =>
    {
        save({ ...settings(), mode: mode.value });
        RefreshDesk();
        const select = host.bar.querySelector(DomTag.Select);
        const selected = host.bar.querySelector(config.shell.selectors.activeMode);
        const focus = select.offsetWidth
            ? select
            : selected;
        focus?.focus();
    };
    const links = El(DomTag.Div, classes.list);
    const rows = index(Shortcuts(value).some(id => id.startsWith(config.objectPrefix)));
    for (const id of Shortcuts(value))
    {
        const row = rows.get(id);
        if (row && id !== config.healthKey)
        {
            const button = action(config.titles[id] ?? row.label, classes.link, () => run(id));
            button.dataset.tool = id;
            button.title = row.label;
            links.append(button);
        }
    }
    if (!links.childElementCount)
    {
        links.append(action(words.pin, classes.link, () => OpenWorkspace()));
    }
    links.append(...layoutButtons(value));
    const fold = action(value.hidden ? words.show : words.hide, classes.collapse, () =>
    {
        save({ ...settings(), hidden: !value.hidden });
        RefreshDesk();
        host.bar.lastElementChild.focus();
    });
    fold.title = value.hidden ? words.more : words.less;
    fold.setAttribute(attrs.label, fold.title);
    const browse = action(words.open, classes.start, () => OpenWorkspace());
    browse.title = [words.search, config.shell.words.searchHint].join(config.join);
    const health = action(words.health, classes.link, () => run(config.healthKey));
    health.title = config.health;
    const tabs = WorkspaceTabs(mode, sets);
    mode.hidden = links.hidden = tabs.hidden = value.hidden;
    host.bar.replaceChildren(
        host.navigation,
        browse,
        mode,
        tabs,
        links,
        ShortcutMenu(links, value.hidden, host),
        LayoutMenu(),
        health,
        fold,
    );
}

function updatePins(view, pins, returnKey)
{
    const previous = ReadStoredJson(finder.storageKey, {});
    WriteStoredJson(finder.storageKey, { ...previous, pins });
    RefreshDesk();
    redraw(view);
    view.pinButtons.get(returnKey)?.focus();
}

function result(view, row)
{
    const key = row.key;
    const line = El(DomTag.Div, classes.row);
    const button = action(config.titles[key] ?? row.label, classes.open, () =>
    {
        view.choice = key;
        view.confirm.click();
    });
    button.dataset.tool = key;
    button.disabled = Boolean(reason(row));
    const hint = reason(row) || row.source || [row.name, row.group].join(config.divider);
    button.append(El(DomTag.Span, classes.desc, hint));
    button.title = hint;
    const pins = view.value.pins;
    const position = pins.indexOf(key);
    const starred = pins.includes(key);
    const pin = action(starred ? words.star : words.emptyStar, classes.star, () =>
    {
        updatePins(view, starred ? pins.filter(id => id !== key) : [...pins, key], key);
    });
    pin.title = [starred ? words.unpin : words.pin, row.label].join(config.space);
    pin.setAttribute(attrs.label, pin.title);
    pin.setAttribute(attrs.pressed, starred);
    view.pinButtons.set(key, pin);
    line.append(button);
    if (view.group === config.pinned)
    {
        for (const step of [-1, 1])
        {
            const shift = action(step < 0 ? words.earlier : words.later, classes.star, () =>
            {
                const next = [...pins];
                next.splice(position, 1);
                next.splice(position + step, 0, key);
                updatePins(view, next, key);
            });
            shift.title = step < 0 ? words.up : words.down;
            shift.setAttribute(attrs.label, shift.title);
            shift.disabled = !pins[position + step];
            line.append(shift);
        }
    }
    line.append(pin);
    view.list.append(line);
}

function redraw(view)
{
    view.value = settings();
    view.pinButtons.clear();
    view.list.replaceChildren();
    view.filter.hidden = view.group !== config.sections;
    const matches = FilterTools(view.rows, view.value, view.group, view.search.value, view.filter.value);
    for (const row of matches.slice(0, view.limit))
    {
        result(view, row);
    }
    if (matches.length > view.limit)
    {
        view.list.append(action(words.moreResults, config.moreClass, () =>
        {
            const current = view.limit;
            view.limit += config.limit;
            redraw(view);
            view.list.children[current]?.firstElementChild.focus();
        }));
    }
    if (!matches.length)
    {
        const empty = view.group === config.pinned ? words.emptyPins
            : view.group === config.recent ? words.emptyRecent : words.noMatches;
        view.list.append(El(DomTag.Paragraph, classes.desc, empty));
    }
    for (const button of view.rail.children)
    {
        button.setAttribute(attrs.pressed, button.dataset.scope === view.group);
    }
    view.custom.hidden = view.group !== config.pinned || !view.value.pins.length;
}

function categories(view)
{
    const groups = new Set([...view.rows.values()].map(row => row.category).filter(Boolean));
    view.filter.replaceChildren(new Option(words.allSources, ''));
    for (const group of groups)
    {
        view.filter.add(new Option(group, group));
    }
}

async function hydrate(view)
{
    view.status.textContent = words.pending;
    try
    {
        await load();
        if (view.list.isConnected)
        {
            view.rows = index(true);
            categories(view);
            redraw(view);
            view.status.textContent = '';
            RefreshDesk();
        }
    }
    catch (error)
    {
        view.status.textContent = [words.failed, error.message].join(config.join);
        view.status.append(action(words.retry, classes.link, () => hydrate(view)));
    }
}

function fill(box)
{
    box.classList.add(classes.panel);
    const rail = El(DomTag.Div, classes.rail);
    const search = El(DomTag.Input, classes.search);
    search.placeholder = words.search;
    search.setAttribute(attrs.label, words.search);
    const list = El(DomTag.Div, classes.results);
    const status = El(DomTag.Div, classes.notice);
    status.setAttribute(attrs.live, attrs.polite);
    const body = El(DomTag.Div, classes.body);
    const custom = action(words.custom, classes.link, () =>
    {
        save({ ...settings(), mode: config.pinned, hidden: false });
        RefreshDesk();
        view.confirm.click();
    });
    const filter = El(DomTag.Select, config.filterClass);
    filter.setAttribute(attrs.label, words.groupPicker);
    const view = {
        rail, search, list, status, custom, filter,
        group: config.all, rows: index(true), pinButtons: new Map(), limit: config.limit,
    };
    categories(view);
    filter.onchange = () =>
    {
        view.limit = config.limit;
        redraw(view);
        list.scrollTop = 0;
    };
    for (const group of Groups())
    {
        const tab = action(group.label, classes.group, () =>
        {
            view.limit = config.limit;
            view.group = group.id;
            search.value = '';
            redraw(view);
            list.scrollTop = 0;
        });
        tab.dataset.scope = group.id;
        rail.append(tab);
    }
    search.oninput = () =>
    {
        view.limit = config.limit;
        redraw(view);
        list.scrollTop = 0;
    };
    search.onkeydown = event =>
    {
        if (event.key === KeyName.Enter || event.key === KeyName.ArrowDown)
        {
            event.preventDefault();
            const first = list.querySelector(config.first);
            if (event.key === KeyName.Enter)
            {
                first?.click();
            }
            else
            {
                first?.focus();
            }
        }
    };
    body.append(rail, list);
    box.append(search, filter, status, body);
    redraw(view);
    return {
        feedback: custom,
        read: () => view.choice,
        focus(confirm)
        {
            view.confirm = confirm;
            search.focus();
            if (!sources)
            {
                hydrate(view);
            }
        },
    };
}

export async function OpenWorkspace()
{
    if (!host || IsModalOpen())
    {
        return;
    }
    const key = await CustomModal({
        title: config.title,
        text: words.hint,
        confirm: words.close,
        cancelLabel: '',
        fill,
    });
    if (key)
    {
        await run(key);
    }
}

export function InstallDesk(frame, build, create)
{
    const bar = El(DomTag.Div, classes.bar);
    host?.unsubscribe();
    const release = [
        OnFavoritesChange(RefreshDesk),
        OnExtensionChange(RefreshDesk),
        PhoneNavigation(frame, run),
    ];
    host = {
        bar, build, create,
        navigation: Documents(frame).workspaceBar,
        unsubscribe()
        {
            this.resize?.disconnect();
            release.forEach(off => off());
            bar.remove();
        },
    };
    frame.querySelector(config.root).append(bar);
    bar.setAttribute(attrs.label, words.modeHelp);
    RefreshDesk();
    if (settings().pins.some(key => key.startsWith(config.sourcePrefix) || key.startsWith(config.objectPrefix)))
    {
        load().then(RefreshDesk).catch(() => {});
    }
}
