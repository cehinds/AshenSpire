// Tears a section off a pane into a pane of its own, and puts it back where it was. The section
// element moves into the new pane and a placeholder keeps its old place in the host; the layout
// remembers the pane (host and section key), so a reload tears it off again.
import workspace from './dockWorkspace.json' with { type: 'json' };
import orderConfig from '../sectionOrder.json' with { type: 'json' };
import { ResolvePane } from './dockConfig.js';
import { SectionPaneId } from './dockSectionPanes.js';
import { CreatePane } from './studioPane.js';

const SECTION_PANES = workspace.sectionPanes;
const HOSTS = SECTION_PANES.hosts;
const HOST_NAMES = Object.keys(HOSTS).filter((name) => Array.isArray(HOSTS[name]));

function sectionKeySelector(key)
{
    return SECTION_PANES.sectionKeySelector.replace(SECTION_PANES.keyToken, key);
}

export class SectionTearer
{
    /**
     * host: { layout, panes, mounts, text, paneActions, Refresh() }. `mounts` is the list the
     * workspace puts back on a teardown, so a torn-off section goes home with the panels.
     */
    constructor(host)
    {
        this.host = host;
    }

    /** The host pane and key of a section element still in its host, or null. */
    HostOf(section)
    {
        const key = section.dataset.section;
        const hostName = HOST_NAMES.find((name) => HOSTS[name]
            .some((selector) => section.closest(selector)));
        return hostName && key
            ? {
                host: hostName,
                section: key,
            }
            : null;
    }

    /** The pane id of the section pane holding this element, or null. */
    PaneIdOfElement(section)
    {
        return this.#paneIdOf(section);
    }

    /** Tears the section out of its host into a new pane; returns the pane id, or null. */
    TearOff(hostName, key)
    {
        const element = this.#findSection(hostName, key);
        if (!element || Object.hasOwn(this.host.layout.sectionPanes, SectionPaneId(hostName, key)))
        {
            return null;
        }
        const paneId = this.host.layout.AddSectionPane(hostName, key);
        this.#createPane(paneId, element);
        return paneId;
    }

    /** Creates the panes for the sections the layout says are torn off, if not made; drops stale. */
    Restore()
    {
        for (const [paneId, saved] of Object.entries(this.host.layout.sectionPanes))
        {
            if (this.host.panes.has(paneId))
            {
                continue;
            }
            const element = this.#findSection(saved.host, saved.section);
            if (element)
            {
                this.#createPane(paneId, element);
                continue;
            }
            this.host.layout.RemoveSectionPane(paneId);
        }
    }

    /** Puts the section back at its old place and removes its pane; false when it is none. */
    PutBack(paneId)
    {
        const pane = this.host.panes.get(paneId);
        const index = this.host.mounts.findIndex((mount) => mount.paneId === paneId);
        if (!pane || index < 0)
        {
            return false;
        }
        const { node, placeholder } = this.host.mounts[index];
        placeholder.replaceWith(node);
        this.host.mounts.splice(index, 1);
        this.host.layout.RemoveSectionPane(paneId);
        this.host.panes.delete(paneId);
        pane.Element.remove();
        return true;
    }

    /** Brings the section panes in line with the layout: puts back dropped ones, makes new ones. */
    Sync()
    {
        this.Reconcile();
        this.Restore();
    }

    /** Puts back every torn-off section whose pane the layout no longer has. */
    Reconcile()
    {
        const lost = this.host.mounts.filter((mount) => mount.paneId
            && mount.paneId.startsWith(SECTION_PANES.idPrefix)
            && !Object.hasOwn(this.host.layout.sectionPanes, mount.paneId));
        for (const { node, placeholder, paneId } of lost)
        {
            placeholder.replaceWith(node);
            this.host.mounts.splice(this.host.mounts.findIndex((mount) => mount.node === node), 1);
            this.host.panes.get(paneId)?.Element.remove();
            this.host.panes.delete(paneId);
        }
    }

    #paneIdOf(section)
    {
        const mount = this.host.mounts.find((entry) => entry.node === section && entry.paneId);
        return mount?.paneId ?? null;
    }

    // At build time a panel in a pane is not in the page yet, so the panes are searched too.
    #findSection(hostName, key)
    {
        const roots = [document, ...[...this.host.panes.values()].map((pane) => pane.Body)];
        for (const selector of HOSTS[hostName] ?? [])
        {
            const query = `${selector} ${sectionKeySelector(key)}`;
            const found = roots.map((root) => root.querySelector(query)).find(Boolean);
            if (found)
            {
                return found;
            }
        }
        return null;
    }

    #titleOf(element, key)
    {
        return element.querySelector(SECTION_PANES.titleSelector)?.textContent || key;
    }

    #createPane(paneId, element)
    {
        const entry = {
            ...ResolvePane(this.host.layout.registry, paneId),
            title: this.#titleOf(element, element.dataset.section),
        };
        const pane = CreatePane(entry, {
            text: this.host.text,
            actions: this.host.paneActions,
        });
        const placeholder = document.createElement(SECTION_PANES.homeTag);
        placeholder.hidden = true;
        placeholder.setAttribute(SECTION_PANES.homeAttribute, paneId);
        element.replaceWith(placeholder);
        element.open = true;
        pane.Mount(element);
        this.host.mounts.push({
            node: element,
            placeholder,
            paneId,
        });
        this.host.panes.set(paneId, pane);
    }
}

/** A section dropped outside its pane (sectionDrag.js) gets a window of its own there. */
export function BindSectionTearOff(actions)
{
    const onTearOff = (event) =>
    {
        const { section, x, y } = event.detail;
        actions.TearOffSectionAt(section, { x, y });
    };
    document.addEventListener(orderConfig.tearOffEvent, onTearOff);
    return () => document.removeEventListener(orderConfig.tearOffEvent, onTearOff);
}
