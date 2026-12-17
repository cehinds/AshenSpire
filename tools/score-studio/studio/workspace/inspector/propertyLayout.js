import config from '../config/propertyLayout.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import sections from '../config/sections.json' with { type: 'json' };
import { GalleryKind } from '../../../workingContext.js';
import { CardFieldLabel } from './cardViewModel.js';
import { DefaultParts, PartRows } from './sectionParts.js';
import { WorkspaceToast } from '../kit/toast.js';
import { NameOf, SectionGroups } from '../panels/panelsSectionsDom.js';
import { GetSectionOrder, SetSectionOrder } from '../panels/panelsSectionsModel.js';
import { SectionsChanged } from '../panels/panelsSectionsHost.js';
import { GetLayoutName } from '../panels/panelsStore.js';
import {
    CurrentView,
    InspectedKind,
    InspectedRecord,
    NotifyInspectorChange,
    SaveFieldLayout,
    SectionSettings,
    ShownFieldIds,
} from './inspectorState.js';
import { ArrangeGroups, LayoutFor, PinPolicy, SaveLayout } from './propertyLayoutModel.js';
import { MountDesigner } from './designerPanel.js';
import { DecorateMode } from './designerModes.js';
import { SaveLibrary } from './designerModel.js';
import { EditLayout } from './propertyLayoutDialog.js';

const { scopes, selectors, words } = config;
let current;

function register(kind, defaults, orderKey)
{
    const workspace = GetLayoutName();
    const stored = LayoutFor(workspace, kind);
    const groups = {};
    for (const [scope, rows] of Object.entries(defaults))
    {
        const priority = scope === scopes.primary
            ? config.primaryOrder.map(name => ({ id: inspector.ids[name] }))
            : [];
        defaults[scope] = ArrangeGroups(rows, priority);
        groups[scope] = ArrangeGroups(defaults[scope], stored[scope]);
    }
    if (!Object.values(groups).flat().some(row => !row.hidden))
    {
        Object.values(groups).flat().forEach(row => row.hidden = false);
    }
    current = { workspace, kind, defaults, groups, orderKey };
    return groups;
}

function primaryNodes(body)
{
    const nodes = new Map();
    for (const node of body.querySelectorAll(selectors.group))
    {
        const id = node.dataset.node;
        if (id && !node.hidden && id !== inspector.studioSections.nodeId)
        {
            nodes.set(id, node);
        }
    }
    return nodes;
}

// Leave unrelated panes and docked tab groups in their original slots.
function arrangeNodes(nodes, order)
{
    const ids = [...nodes.keys()];
    if (order.every((entry, index) => ids[index] === entry.id))
    {
        order.forEach(entry => nodes.get(entry.id).hidden = entry.hidden);
        return;
    }
    const slots = [...nodes.values()].map(node =>
    {
        const slot = document.createComment('');
        node.replaceWith(slot);
        return slot;
    });
    order.forEach(({ id, hidden }, index) =>
    {
        const node = nodes.get(id);
        node.hidden = hidden;
        slots[index].replaceWith(node);
    });
}

function studioNodes(rows)
{
    const groups = rows ? SectionGroups(rows) : [];
    const keyed = groups.map(group => [group.label.dataset[config.attributes.sectionId], group]);
    return new Map(keyed.filter(([id]) => inspector.studioSections.order.includes(id)));
}

function studioDefaults(nodes)
{
    return inspector.studioSections.order
        .filter(id => nodes.has(id))
        .map(id => ({ id, label: NameOf(nodes.get(id).label) }));
}

// The existing drag and tear-off service owns the order inside the Studio section pane.
function applyStudio(rows, nodes, groups)
{
    if (!rows)
    {
        return;
    }
    const order = GetSectionOrder(current.orderKey);
    if (order)
    {
        const rank = new Map([...nodes.keys()].map((id, index) => [id, index]));
        groups.sort((left, right) => rank.get(left.id) - rank.get(right.id));
    }
    else if (groups.some(({ id }, index) => id !== [...nodes.keys()][index]))
    {
        for (const { id } of groups)
        {
            const { label, items } = nodes.get(id);
            rows.append(label, ...items);
        }
    }
    for (const { id, hidden } of groups)
    {
        if (hidden)
        {
            const { label, items } = nodes.get(id);
            label.remove();
            items.forEach(item => item.remove());
        }
    }
    rows.parentElement.hidden = !groups.some(group => !group.hidden);
}

/** Applies the saved arrangement to the groups present in this dock and object type. */
export function ApplyPropertyLayout(body)
{
    const primary = primaryNodes(body);
    const rows = body.querySelector(selectors.extraRows);
    const studio = studioNodes(rows);
    const defaults = {
        [scopes.primary]: Array.from(primary, ([id, node]) => ({
            id,
            label: node.querySelector(selectors.label)?.textContent || id,
        })),
        [scopes.studio]: studioDefaults(studio),
    };
    const groups = register(
        InspectedRecord()?.kind ?? InspectedKind(),
        defaults,
        rows?.dataset[sections.attributes.orderKey],
    );
    arrangeNodes(primary, groups[scopes.primary]);
    applyStudio(rows, studio, groups[scopes.studio]);
}

/** Filters both the character section builders and their navigation links. */
export function ArrangeCharacterGroups(definitions)
{
    const rows = definitions.map(({ id, short }) => ({ id, label: short }));
    const kind = InspectedRecord()?.kind;
    const groups = register(kind, { [scopes.character]: rows });
    const byId = new Map(definitions.map(definition => [definition.id, definition]));
    return groups[scopes.character].filter(row => !row.hidden).map(row =>
    {
        const definition = byId.get(row.id);
        return {
            ...definition,
            build: () => DecorateMode(definition.build(), row.id, scopes.character),
        };
    });
}

function fields(shown)
{
    return PartRows(inspector.ids.basics, shown).map(row => ({
        id: row.id,
        label: CardFieldLabel(row.id),
        hidden: !row.shown,
    }));
}

function withFields(context)
{
    const id = inspector.ids.basics;
    const { columnChoices, defaults } = inspector.sections[id];
    return {
        ...context,
        groups: { ...context.groups, [scopes.fields]: fields(ShownFieldIds()) },
        defaults: { ...context.defaults, [scopes.fields]: fields(DefaultParts(id)) },
        columns: {
            choices: columnChoices.map(value => ({ label: value, value })),
            width: Number(SectionSettings(id).labelWidth),
            value: SectionSettings(id).columns,
            initial: defaults.columns,
        },
    };
}

function editableContext(context)
{
    const basics = context.kind === GalleryKind.Cards
        && context.groups[scopes.primary]?.some(row => row.id === inspector.ids.basics);
    return basics
        ? withFields(context)
        : context;
}

async function customize(context)
{
    const draft = await EditLayout(editableContext(context));
    if (draft)
    {
        applyDraft(context, draft);
    }
}

function applyDraft(context, draft, librarySaved = true)
{
    const fieldRows = draft.groups[scopes.fields];
    const fieldsSaved = !fieldRows || SaveFieldLayout(
        context.workspace,
        fieldRows,
        draft.columns,
        draft.design?.width,
    );
    const saved = SaveLayout(context, draft) && fieldsSaved && librarySaved;
    if (context.orderKey)
    {
        SetSectionOrder(context.orderKey, draft.groups[scopes.studio].map(row => row.label));
        SectionsChanged();
    }
    NotifyInspectorChange();
    WorkspaceToast(saved ? words.saved : words.unsaved, null);
}

/** Renders personal Inspector controls without making changes to the game document. */
export function DrawInspectorTools(body)
{
    const active = current;
    if (!active || active.kind !== (InspectedRecord()?.kind ?? InspectedKind()))
    {
        return;
    }
    MountDesigner(body, editableContext(active), {
        redraw: NotifyInspectorChange,
        precise: () => customize(active),
        commit(design, library, reset)
        {
            applyDraft(active, {
                design,
                groups: design.groups,
                columns: design.columns,
                pin: PinPolicy(),
                reset,
            }, SaveLibrary(active.kind, library));
        },
    });
}

/** Exposes layout controls in the Properties menu for the currently drawn Inspector. */
export function LayoutMenuItems()
{
    const context = current;
    if (!context || CurrentView() !== inspector.views.default)
    {
        return [];
    }
    return [{
        label: words.title,
        icon: config.glyphs.settings,
        tip: words.tip,
        run: () => customize(context),
    }];
}
