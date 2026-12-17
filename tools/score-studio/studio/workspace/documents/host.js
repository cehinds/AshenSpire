// Mounted editors share a tab strip. Selection changes visibility, never the editor DOM.
import navigation from './navigation.json' with { type: 'json' };
import config from './documents.json' with { type: 'json' };
import { El, Pixels } from '../kit/el.js';
import { KitFrame } from '../kit/kitHost.js';
import { Appearance, Choices, Control, ReadPreferences } from './controls.js';
import { DocumentOrder, Preferences } from './model.js';

const {
    attributes,
    bounds,
    classes,
    events,
    keys,
    props,
    selectors,
    symbols,
    types,
    words,
} = config;
const hosts = new WeakMap();

function drag(
    handle,
    root,
    frame,
)
{
    let origin;
    handle.onpointerdown = event =>
    {
        const box = root.getBoundingClientRect();
        origin = { offsetX: event.clientX - box.left, offsetY: event.clientY - box.top };
        handle.setPointerCapture(event.pointerId);
    };
    handle.onpointermove = event =>
    {
        if (!handle.hasPointerCapture(event.pointerId))
        {
            return;
        }
        const area = frame.getBoundingClientRect();
        const zoom = area.width / frame.offsetWidth || 1;
        const offsetX = (event.clientX - origin.offsetX - area.left) / zoom;
        const offsetY = (event.clientY - origin.offsetY - area.top) / zoom;
        root.style.left = Pixels(
            Math.max(0, Math.min(offsetX, frame.clientWidth - root.offsetWidth)),
        );
        root.style.top = Pixels(
            Math.max(0, Math.min(offsetY, frame.clientHeight - root.offsetHeight)),
        );
    };
}

class DocumentHost
{
    order = new DocumentOrder();
    entries = new Map();
    root = El(types.section, classes.root);
    bar = El(types.div, classes.bar);
    tabs = El(types.div, classes.tabs);
    stage = El(types.div, classes.stage);
    settings = ReadPreferences();
    home = Control(
        words.hide,
        () => this.Hide(),
        words.home,
    );
    back = Control(
        words.previous,
        () => this.Navigate(-1),
        words.left,
    );
    next = Control(
        words.next,
        () => this.Navigate(1),
        words.right,
    );
    flip = Control(words.swap, () => this.Select(this.order.peer));
    workspaceBar = El(types.div, navigation.bar);
    workspaceBack = Control(
        navigation.undo,
        () => this.Navigate(-1),
        words.left,
    );
    workspaceNext = Control(
        navigation.redo,
        () => this.Navigate(1),
        words.right,
    );
    reopen = Control(
        words.expand,
        () => this.Show(),
        navigation.open,
    );
    tools = El(types.div, classes.side);
    close = Control(
        words.close,
        () => this.entries.get(this.ActiveKey())?.cancel(),
        words.closeIcon,
    );
    ratio = El(types.input, classes.grip);

    constructor(frame)
    {
        this.frame = frame;
        this.root.setAttribute(attributes.label, words.title);
        this.tabs.setAttribute(attributes.label, words.tabs);
        this.root.hidden = true;
        this.ConfigureHistory();
        const move = El(
            types.div,
            classes.move,
            words.grip,
        );
        move.title = words.move;
        drag(
            move,
            this.root,
            frame,
        );
        this.ConfigureToolbar();
        this.bar.append(
            move,
            this.home,
            this.back,
            this.next,
            this.tabs,
            this.tools,
            this.compare,
            this.ratio,
            this.flip,
            this.mode,
            this.close,
        );
        this.root.append(this.bar, this.stage);
        this.root.addEventListener(events.keydown, event => this.Key(event));
        this.Apply();
    }

    ConfigureHistory()
    {
        this.workspaceBar.hidden = true;
        this.reopen.classList.add(classes.home);
        this.workspaceBar.setAttribute(attributes.role, navigation.role);
        this.workspaceBar.setAttribute(attributes.label, navigation.history);
        this.workspaceBar.append(
            this.workspaceBack,
            this.reopen,
            this.workspaceNext,
        );
    }

    DrawComparison(choices, peer)
    {
        const select = Choices(
            words.side,
            choices,
            peer ?? config.single,
            id =>
            {
                this.order.Compare(id);
                this.Draw();
            },
        );
        select.title = words.split;
        this.compare.replaceChildren(select);
        this.stage.classList.toggle(classes.split, Boolean(peer));
    }

    ConfigureToolbar()
    {
        this.mode = Choices(
            words.position,
            config.modes,
            this.settings.placement,
            placement => this.Change({ placement }),
        );
        this.ratio.type = types.range;
        this.ratio.min = bounds.ratioMin;
        this.ratio.max = bounds.ratioMax;
        this.ratio.setAttribute(attributes.label, words.size);
        this.ratio.title = words.size;
        this.ratio.oninput = () => this.Change({ ratio: this.ratio.valueAsNumber });
        this.compare = El(types.div, classes.side);
    }

    Tools(actions)
    {
        if (this.frame.ownerDocument?.defaultView && !this.loading)
        {
            this.loading = import('./navigation.js').then(module =>
            {
                this.navigation = module.InstallNavigation(this);
            });
        }
        const labels = { [config.single]: words.plus };
        for (const key of config.menuActions)
        {
            const tool = actions[key]?.({ action: key });
            if (tool?.label)
            {
                labels[key] = tool.label;
            }
        }
        const select = Choices(
            words.newDoc,
            labels,
            config.single,
            id =>
            {
                select.value = config.single;
                actions[id]?.({ action: id })?.run();
            },
        );
        select.classList.add(classes.button);
        this.tools.replaceChildren(select);
    }

    ActiveKey()
    {
        return this.order.active;
    }

    Change(patch)
    {
        const prefs = Preferences({ ...this.settings, ...patch });
        if (prefs.placement !== this.settings.placement)
        {
            this.root.removeAttribute(config.style);
        }
        this.settings = prefs;
        Appearance(
            this.frame,
            prefs,
            true,
        );
        this.Apply();
    }

    Apply()
    {
        this.mode.value = this.settings.placement;
        this.ratio.value = this.settings.ratio;
        this.root.setAttribute(props.mode, this.settings.placement);
        this.root.style.setProperty(props.ratio, this.settings.ratio + symbols.percent);
    }

    Key(event)
    {
        if (event.defaultPrevented || event.isComposing)
        {
            return;
        }
        if (event.altKey && [keys.back, keys.next].includes(event.key))
        {
            event.preventDefault();
            this.Navigate(
                event.key === keys.next
                    ? 1
                    : -1,
            );
        }
        else if (event.key === keys.escape)
        {
            event.preventDefault();
            this.Hide();
        }
        event.stopPropagation();
    }

    SyncNavigation()
    {
        const { index, history } = this.order;
        const home = this.root.hidden;
        this.back.disabled = this.workspaceBack.disabled = index < 1;
        this.next.disabled = this.workspaceNext.disabled = index >= history.length - 1;
        this.reopen.hidden = !this.entries.size;
        this.workspaceBar.hidden = !home || (!this.entries.size && history.length <= 1);
    }

    Hide()
    {
        this.root.hidden = true;
        this.SyncNavigation();
        this.reopen.focus();
        this.navigation?.Queue();
    }

    Show()
    {
        this.Select(this.ActiveKey());
    }

    Reveal()
    {
        this.root.hidden = false;
        this.Resize();
        this.Draw();
    }

    Resize()
    {
        const top = this.frame.querySelector(selectors.top);
        const status = this.frame.querySelector(selectors.status);
        this.root.style.setProperty(props.low, Pixels(top?.offsetHeight ?? 0));
        this.root.style.setProperty(props.high, Pixels(status?.offsetHeight ?? 0));
    }

    Navigate(step)
    {
        this.navigation?.Capture();
        if (this.navigation?.restoring || !this.order.Step(step))
        {
            return;
        }
        if (this.order.workspace)
        {
            this.root.hidden = true;
            this.SyncNavigation();
            this.navigation?.Restore(this.order.workspace);
            return;
        }
        this.Reveal();
    }

    Select(key)
    {
        if (!this.entries.has(key))
        {
            return;
        }
        this.navigation?.Capture();
        this.order.Select(key);
        this.Reveal();
    }

    Draw()
    {
        const {
            active,
            peer,
        } = this.order;
        const choices = { [config.single]: words.single };
        for (const [key, entry] of this.entries)
        {
            const selected = key === active;
            entry.box.hidden = !(selected || key === peer);
            entry.box.classList.toggle(classes.main, selected);
            entry.tab.classList.toggle(classes.selected, selected);
            entry.tab.setAttribute(attributes.pressed, String(selected));
            if (!selected)
            {
                choices[key] = entry.title;
            }
        }
        this.SyncNavigation();
        this.flip.hidden = this.ratio.hidden = !peer;
        this.compare.hidden = this.entries.size <= 1;
        this.DrawComparison(choices, peer);
        const entry = this.entries.get(active);
        if (entry)
        {
            entry.tab.scrollIntoView?.({ block: config.nearest, inline: config.nearest });
            const target = entry.last?.isConnected && !entry.last.disabled
                    && entry.last.getClientRects?.().length
                ? entry.last
                : entry.tab;
            target.focus({ preventScroll: true });
        }
    }

    Add(
        key,
        title,
        box,
        cancel,
    )
    {
        const tab = Control(title, () => this.Select(key));
        tab.classList.add(classes.tab);
        tab.setAttribute(props.tab, key);
        const entry = {
            box,
            tab,
            title,
            cancel,
        };
        box.addEventListener(events.focus, event =>
        {
            entry.last = event.target;
        });
        box.classList.add(classes.view);
        box.setAttribute(attributes.role, types.region);
        box.setAttribute(attributes.label, title);
        box.removeAttribute(attributes.modal);
        this.entries.set(key, entry);
        this.tabs.append(tab);
        this.stage.append(box);
        if (!this.root.isConnected)
        {
            this.frame.append(this.root);
            this.observer = new ResizeObserver(() => this.Resize());
            this.observer.observe(this.frame);
            const top = this.frame.querySelector(selectors.top);
            if (top)
            {
                this.observer.observe(top);
            }
        }
        this.Select(key);
    }

    Remove(key)
    {
        const entry = this.entries.get(key);
        if (!entry)
        {
            return;
        }
        entry.tab.remove();
        entry.box.remove();
        this.entries.delete(key);
        this.order.Close(key);
        if (!this.entries.size)
        {
            this.observer.disconnect();
            this.root.remove();
            this.root.hidden = true;
        }
        if (this.order.workspace)
        {
            this.root.hidden = true;
            this.navigation?.Restore(this.order.workspace);
        }
        if (this.root.hidden)
        {
            this.SyncNavigation();
        }
        else
        {
            this.Draw();
        }
    }
}

/**
 * Return the document host owned by this workspace frame.
 * @param {HTMLElement} frame Current workspace.
 * @returns {DocumentHost} Shared document manager.
 */
export function Documents(frame = KitFrame())
{
    if (!hosts.has(frame))
    {
        hosts.set(frame, new DocumentHost(frame));
    }
    return hosts.get(frame);
}
