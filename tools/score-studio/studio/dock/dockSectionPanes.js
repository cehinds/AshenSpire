// Panes made at runtime from a section torn off another pane: their ids, their registry
// entries and the registry that holds them beside the fixed panes. Pure, no DOM.
import workspace from './dockWorkspace.json' with { type: 'json' };

const SECTION_PANES = workspace.sectionPanes;

/** The pane id for a section key of a host pane. */
export function SectionPaneId(host, section)
{
    return `${SECTION_PANES.idPrefix}${host}${SECTION_PANES.idSeparator}${section}`;
}

/** The registry entry of a torn-off section; the family supplies the rest. */
export function SectionPaneEntry(host, section)
{
    return {
        family: SECTION_PANES.family,
        host,
        section,
    };
}

/** True for a saved `{ host, section }` that names a host pane the registry has. */
export function IsValidSectionPane(registry, saved)
{
    return typeof saved?.section === 'string'
        && saved.section.length > 0
        && typeof saved.host === 'string'
        && Object.hasOwn(registry.panes, saved.host);
}

/** A registry with the fixed panes and the entries for these section panes (a copy). */
export function RegistryWithSections(registry, sectionPanes)
{
    const panes = { ...registry.panes };
    for (const [paneId, saved] of Object.entries(sectionPanes))
    {
        panes[paneId] = SectionPaneEntry(saved.host, saved.section);
    }
    return {
        ...registry,
        panes,
    };
}
