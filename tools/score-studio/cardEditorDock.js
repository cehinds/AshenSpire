import { StudioText } from './studioText.js';
import paneTable from './studio/paneActions.json' with { type: 'json' };
import featureTable from './studio/features/features.json' with { type: 'json' };
import {
    AvailableViews,
    ResolveFeatures,
    ViewId,
} from './studio/features/features.js';

// One customization pane and one copy of every form. Switching galleries or
// docking reparents live DOM nodes, preserving inputs, listeners and selection.
export const CARD_EDITOR_DOCK_KEY = 'ashenspire:scoreStudioEditorDocked:v1';
const VIEW_KEY = 'ashenspire:scoreStudioCustomizationView:v1';
const PREVIEW_KEY = 'ashenspire:scoreStudioEntityPreview:v1';
const DEFAULT_VIEW = 'properties';
// Page ids the pane creates or finds.
const DockId = Object.freeze(
    {
        CardInspector: 'card-inspector',
        ItemInspector: 'item-inspector-pane',
        Pane: 'studio-customization-pane',
        View: 'customization-view',
        Entity: 'customization-entity',
        EntityName: 'customization-entity-name',
        Scope: 'customization-scope',
        EntityPreview: 'customization-entity-preview',
        CardMenuButton: 'customization-card-menu-button',
        CardMenu: 'customization-card-menu',
        BackToDeck: 'customization-back-to-deck',
        Content: 'customization-content',
        Empty: 'customization-empty',
        DockToggle: 'customization-dock-toggle',
        CardGalleryToggle: 'card-editor-gallery-toggle',
        ItemGalleryToggle: 'item-editor-gallery-toggle',
        CardNarrowNav: 'customization-narrow-nav',
        ItemNarrowNav: 'customization-narrow-nav-items',
        Modal: 'card-editor-modal',
        ModalTitle: 'card-editor-modal-title',
        Rename: 'card-editor-rename',
        Balance: 'card-editor-balance',
        ModalDock: 'card-editor-modal-dock',
        ModalClose: 'card-editor-modal-close',
        CardsGrid: 'cards-grid',
        ItemsGrid: 'items-grid',
    },
);
// Class names the pane and its tiles carry.
const DockClass = Object.freeze(
    {
        Pane: 'studio-customization-pane',
        Toolbar: 'customization-toolbar',
        Entity: 'customization-entity',
        EntityHeading: 'customization-entity-heading',
        EntityName: 'customization-entity-name',
        EntityNameText: 'customization-entity-name-text',
        Scope: 'customization-scope',
        EntityPreview: 'customization-entity-preview',
        PreviewBody: 'customization-preview-body',
        EntityDetails: 'customization-entity-details',
        QuickFields: 'form-grid customization-quick-fields',
        ContextFields: 'customization-context-fields',
        CardMenuWrap: 'studio-menu customization-card-menu-wrap',
        CardMenuButton: 's-btn s-btn-icon customization-card-menu-button',
        CardMenu: 'studio-menu-panel is-right customization-card-menu',
        MenuSeparator: 'menu-sep',
        MenuItem: 'menu-item',
        EntityHead: 'customization-entity-head',
        View: 'customization-view',
        Empty: 'studio-muted customization-empty',
        MountedView: 'customization-mounted-view',
        NarrowNav: 'customization-narrow-nav',
        Button: 's-btn',
        NavLibrary: 's-btn customization-nav-library',
        NavEditor: 's-btn customization-nav-editor',
        Modal: 'card-editor-modal',
        ModalHead: 'card-editor-modal-head',
        ModalActions: 'card-editor-modal-actions',
        ModalBody: 'card-editor-modal-body',
        Dragging: 'is-dragging',
        EditButton: 's-btn card-editor-edit-button',
        EditPill: 'card-editor-edit-pill',
        ArtStage: 'card-editor-art-stage',
        ItemCardStage: 'studio-item-card-stage',
        Undocked: 'card-editor-undocked',
        Narrow: 'customize-narrow',
        PanelEditor: 'customize-panel-editor',
        ModalOpen: 'card-editor-modal-open',
        InspectorOpen: 'inspector-open',
        ItemInspectorOpen: 'item-inspector-open',
    },
);
// Selectors for page parts the pane moves or reads.
const DockSelector = Object.freeze(
    {
        CardsLayout: '.cards-layout',
        PreviewWrap: '.inspector-preview-wrap',
        ItemPreviewHost: '#item-preview-host',
        ScoreSummary: '#inspector-score-summary',
        QuickFieldHome: '.form-wide, label, .studio-field',
        EnabledMenuItem: '[role="menuitem"]:not([disabled])',
        NamesRow: '.cards-gallery-pane .names-row',
        FilterRow: '.cards-gallery-pane .filter-row',
        DragExempt: 'button, input, select, a',
        ItemTile: '.item-grid-tile',
        CardTile: '.studio-card-tile',
        CardStage: '.studio-card-stage',
        ItemCardStage: '.studio-item-card-stage',
        EditButton: '.card-editor-edit-button',
        Topbar: '.studio-topbar',
        CardsGridTiles: '#cards-grid .studio-card-tile',
        ItemsGridTiles: '#items-grid .item-grid-tile',
        Resizer: '.inspector-resizer',
        WeightsToolbar: '.weights-toolbar',
    },
);
// Data attributes the pane writes.
const DockData = Object.freeze(
    {
        Home: 'data-customization-home',
        Scope: 'data-scope',
        Empty: 'data-empty',
    },
);
// CSS custom properties the pane sets.
const DockStyle = Object.freeze(
    {
        CardHeight: '--entity-card-h',
        NavTop: '--customization-nav-top',
        InspectorWidth: '--inspector-width',
    },
);
// The card basics that move beside the card in Properties.
const QUICK_FIELD_IDS = Object.freeze(
    [
        'edit-name',
        'edit-type',
        'edit-rarity',
        'edit-sp',
        'edit-mp',
    ],
);
// Below this the fields are too short to size the card by.
const MIN_FIT_HEIGHT = 120;
// The views the registry gives when nothing says otherwise: id, label and the selector of the
// element a view holds (null when the Studio hands the element over).
function defaultViews()
{
    const resolved = ResolveFeatures({ features: featureTable.features });
    return AvailableViews(resolved).map(entry => (
        {
            id: ViewId(entry),
            label: StudioText(entry.viewTitleKey),
            selector: entry.content?.view ?? null,
        }
    ));
}
// What the column beside the card holds outside Properties.
const CONTEXT_LABELS = Object.freeze(
    {
        design: StudioText('editorDock.contextFields.design'),
        weights: StudioText('editorDock.contextFields.weights'),
        decks: StudioText('editorDock.contextFields.decks'),
        play: StudioText('editorDock.contextFields.play'),
    },
);
const VIEW_SCOPES = {
    properties: 'card',
    design: 'shared',
    weights: 'global',
    decks: 'deck',
    icons: 'global',
    rules: 'game',
    play: 'play',
};
// What an edit in each view reaches: the selected card only, shared art rules,
// global scoring or one deck's membership.
const SCOPE_TEXT = Object.freeze(
    {
        properties: tokens => StudioText('editorDock.scope.properties', tokens),
        design: () => StudioText('editorDock.scope.design'),
        weights: () => StudioText('editorDock.scope.weights'),
        decks: () => StudioText('editorDock.scope.decks'),
        icons: () => StudioText('editorDock.scope.icons'),
        rules: () => StudioText('editorDock.scope.rules'),
        play: () => StudioText('editorDock.scope.play'),
    },
);
// The filter notice and its Clear button use the same name for id and class.
export const FilterNoteId = Object.freeze({
    Note: 'customization-filter-note',
    Clear: 'customization-filter-clear',
});
const FilterNoteCopy = Object.freeze({
    Text: StudioText('editorDock.filterNote.text'),
    Separator: StudioText('editorDock.filterNote.separator'),
    ClearLabel: StudioText('editorDock.filterNote.clear'),
    ClearAriaLabel: StudioText('editorDock.filterNote.clearLabel'),
    NoteTitle: noun => StudioText('editorDock.filterNote.noteTitle', { noun }),
    ClearTitle: noun => StudioText('editorDock.filterNote.clearTitle', { noun }),
});
const FilterNoteAria = Object.freeze({
    HiddenAttribute: 'aria-hidden',
    HiddenValue: 'true',
    LabelAttribute: 'aria-label',
});

// The word for what the pane edits, filled into the {noun} of its lines.
function nounFor(kind)
{
    return kind === 'items'
        ? StudioText('editorDock.nouns.item')
        : StudioText('editorDock.nouns.card');
}

// The pane's own toggle says Undock or Dock; the gallery's toggles name the editor.
function toggleText(isPaneToggle, docked)
{
    if (isPaneToggle)
    {
        return docked
            ? StudioText('editorDock.pane.undock')
            : StudioText('editorDock.pane.dock');
    }
    return docked
        ? StudioText('editorDock.pane.undockEditor')
        : StudioText('editorDock.pane.dockEditor');
}

// The pane's toggle is an icon: the glyph shows, the Undock or Dock word is its title and label.
function paintPaneToggle(node, docked)
{
    const word = toggleText(true, docked);
    const glyph = docked
        ? paneTable.dockToggle.undockGlyph
        : paneTable.dockToggle.dockGlyph;
    node.textContent = glyph;
    node.title = word;
    node.setAttribute('aria-label', word);
}

function renderFilterNotePart(doc, text)
{
    const part = doc.createElement('span');
    part.textContent = text;
    return part;
}

// The filter notice: one line saying filters hide the active entity, and a Clear button.
function renderFilterNote(
    doc,
    button,
    onClear,
)
{
    const note = doc.createElement('p');
    note.id = FilterNoteId.Note;
    note.className = FilterNoteId.Note;
    note.hidden = true;
    const text = renderFilterNotePart(doc, FilterNoteCopy.Text);
    const separator = renderFilterNotePart(doc, FilterNoteCopy.Separator);
    separator.setAttribute(FilterNoteAria.HiddenAttribute, FilterNoteAria.HiddenValue);
    const clear = button(
        FilterNoteCopy.ClearLabel,
        onClear,
        FilterNoteId.Clear,
    );
    clear.id = FilterNoteId.Clear;
    clear.setAttribute(FilterNoteAria.LabelAttribute, FilterNoteCopy.ClearAriaLabel);
    note.append(
        text,
        separator,
        clear,
    );
    return { note, clear };
}

export function initCardEditorDock(ctx)
{
    const doc = ctx.document || document;
    const properties = {
        cards: doc.getElementById(DockId.CardInspector),
        items: doc.getElementById(DockId.ItemInspector),
    };
    if (!properties.cards)
    {
        throw new Error('Customization requires #card-inspector');
    }
    if (typeof ctx.selectCard !== 'function')
    {
        throw new Error('Customization requires ctx.selectCard');
    }
    const homes = new Map(), layouts = {};
    function rememberHome(node)
    {
        if (!node || homes.has(node))
        {
            return;
        }
        const placeholder = doc.createElement('span');
        placeholder.hidden = true;
        placeholder.setAttribute(DockData.Home, node.id || 'view');
        node.replaceWith(placeholder);
        placeholder.after(node);
        homes.set(node, placeholder);
    }
    for (const [key, node] of Object.entries(properties))
    {
        if (node)
        {
            layouts[key] = node.closest(DockSelector.CardsLayout);
            rememberHome(node);
        }
    }
    let storage = ctx.storage;
    if (storage === undefined)
    {
        try
        {
            storage = globalThis.localStorage;
        }
        catch
        {
            storage = null;
        }
    }
    // While the dock workspace hosts the pane it is always docked; the saved choice is kept.
    const usesDockHost = () => Boolean(ctx.dockHost?.());
    // The Properties views: from the registry through ctx.featureViews, else all of them. The
    // Properties view itself is always there.
    const readViews = () =>
    {
        const list = ctx.featureViews?.() ?? defaultViews();
        return list.some(entry => entry.id === DEFAULT_VIEW)
            ? list
            : [{ id: DEFAULT_VIEW, label: StudioText('editorDock.views.properties') }, ...list];
    };
    let viewList = readViews();
    const viewIds = () => viewList.map(entry => entry.id);
    let docked = true, view = DEFAULT_VIEW, context = 'cards', returnTarget = null;
    // A node in the Decks view that hosts the active card's main component instead of the header.
    let entityHost = null;
    try
    {
        docked = usesDockHost() || storage?.getItem(CARD_EDITOR_DOCK_KEY) !== 'false';
        view = storage?.getItem(VIEW_KEY) || view;
    }
    catch
    {
        /* Optional persistence. */
    }
    if (!viewIds().includes(view))
    {
        view = DEFAULT_VIEW;
    }
    const button = (label, action, className = DockClass.Button) =>
    {
        const node = doc.createElement('button');
        node.type = 'button';
        node.className = className;
        node.textContent = label;
        node.addEventListener('click', action);
        return node;
    };
    const selectedId = kind =>
        kind === 'items'
            ? ctx.getSelectedItemId?.() ?? ctx.state?.selectedItemKey
            : ctx.getSelectedId?.() ?? ctx.state?.selectedCardId;
    // A selection is valid only while its definition still exists; card actions
    // read it at click time so they never act on a stale or different entity.
    const isValid = kind =>
    {
        const id = selectedId(kind);
        if (!id)
        {
            return false;
        }
        if (kind === 'items')
        {
            return ctx.getSelectedItemName ? ctx.getSelectedItemName(id) !== undefined : true;
        }
        return ctx.state?.cards ? ctx.state.cards.some(card => card.id === id) : true;
    };
    const nameOf = kind =>
        kind === 'cards'
            ? ctx.state?.cards?.find(card => card.id === selectedId(kind))?.name
            : ctx.getSelectedItemName?.(selectedId(kind));
    const selectedName = () => nameOf(context);
    const pane = doc.createElement('aside');
    pane.id = DockId.Pane;
    pane.className = DockClass.Pane;
    pane.setAttribute('aria-label', StudioText('editorDock.pane.label'));
    const toolbar = doc.createElement('div');
    toolbar.className = DockClass.Toolbar;
    const label = doc.createElement('label');
    label.setAttribute('for', DockId.View);
    label.textContent = StudioText('editorDock.pane.customize');
    const select = doc.createElement('select');
    select.id = DockId.View;
    select.setAttribute('aria-label', StudioText('editorDock.pane.viewLabel'));
    const viewOption = entry =>
    {
        const option = doc.createElement('option');
        option.value = entry.id;
        option.setAttribute('value', entry.id);
        option.textContent = entry.label;
        return option;
    };
    select.append(...viewList.map(viewOption));
    // One active entity for every view: its name, an honest scope line and the
    // one native preview, moved here from the inspector rather than cloned.
    const entity = doc.createElement('section');
    entity.id = DockId.Entity;
    entity.className = DockClass.Entity;
    entity.setAttribute('role', 'region');
    entity.setAttribute('aria-label', StudioText('editorDock.entity.activeCard'));
    // The name bar is the preview's disclosure button: click the card name to collapse or expand it.
    const entityHeading = doc.createElement('h2');
    entityHeading.className = DockClass.EntityHeading;
    const entityName = doc.createElement('button');
    entityName.type = 'button';
    entityName.id = DockId.EntityName;
    entityName.className = DockClass.EntityName;
    // Name on the left; the card's rank, rarity and CP sit on the right of the same banner.
    const entityNameText = doc.createElement('span');
    entityNameText.className = DockClass.EntityNameText;
    entityName.append(entityNameText);
    entityHeading.append(entityName);
    const scope = doc.createElement('p');
    scope.id = DockId.Scope;
    scope.className = DockClass.Scope;
    const previewSlot = doc.createElement('div');
    previewSlot.id = DockId.EntityPreview;
    previewSlot.className = DockClass.EntityPreview;
    const previews = {
        cards: properties.cards.querySelector(DockSelector.PreviewWrap),
        items: properties.items?.querySelector(DockSelector.ItemPreviewHost) || null,
    };
    for (const node of Object.values(previews))
    {
        if (node)
        {
            rememberHome(node);
            previewSlot.append(node);
        }
    }
    // Preview state is view state only: whether it is collapsed.
    let previewPrefs = { collapsed: false };
    try
    {
        const saved = JSON.parse(storage?.getItem(PREVIEW_KEY) || '{}');
        previewPrefs = { collapsed: !!(saved.collapsed ?? saved.hidden) };
    }
    catch
    {
        /* Optional persistence. */
    }
    const savePreviewPrefs = () =>
    {
        const { collapsed } = previewPrefs;
        try
        {
            storage?.setItem(PREVIEW_KEY, JSON.stringify({ collapsed }));
        }
        catch
        {
            /* Optional persistence. */
        }
    };
    const previewBody = doc.createElement('div');
    previewBody.className = DockClass.PreviewBody;
    previewBody.append(previewSlot);
    // The card is as tall as the fields beside it (2:3, never stretched), so the section needs no scroll bar.
    // The fields are the Properties basics or, in the other views, that view's fields for this card.
    function fitCardToFields()
    {
        const fields = previewBody.hidden
            ? null
            : [quick, contextFields].find(node => !node.hidden);
        const height = fields ? Math.round(fields.getBoundingClientRect().height) : 0;
        // A short column (one line such as "nothing here") keeps the card's own size rather than shrinking it.
        if (height >= MIN_FIT_HEIGHT)
        {
            previewBody.style.setProperty(DockStyle.CardHeight, `${height}px`);
            previewBody.dataset.fit = 'fields';
        }
        else
        {
            previewBody.style.removeProperty(DockStyle.CardHeight);
            delete previewBody.dataset.fit;
        }
    }
    const fieldsObserver = typeof (doc.defaultView || globalThis).ResizeObserver === 'function'
        ? new (doc.defaultView || globalThis).ResizeObserver(() => fitCardToFields())
        : null;
    function setPreviewCollapsed(value)
    {
        previewPrefs.collapsed = !!value;
        savePreviewPrefs();
        previewBody.hidden = previewPrefs.collapsed;
        entityName.setAttribute('aria-expanded', String(!previewPrefs.collapsed));
        entity.dataset.previewCollapsed = String(previewPrefs.collapsed);
        placeQuickFields();
    }
    entityName.setAttribute('aria-controls', previewSlot.id);
    entityName.addEventListener('click', () => setPreviewCollapsed(!previewPrefs.collapsed));
    // Card basics beside the card: the live Name, Card Type, Rarity, SP and MP fields move next to CP while the
    // preview is open in Properties, and go back to Card Basics otherwise. Moved, never cloned.
    const quickFields = QUICK_FIELD_IDS
        .map(id => doc.getElementById(id)?.closest(DockSelector.QuickFieldHome)).filter(
            Boolean,
        );
    for (const node of quickFields)
    {
        rememberHome(node);
    }
    const entityDetails = doc.createElement('div');
    entityDetails.className = DockClass.EntityDetails;
    const quick = doc.createElement('div');
    quick.className = DockClass.QuickFields;
    quick.hidden = true;
    quick.setAttribute('role', 'group');
    quick.setAttribute('aria-label', StudioText('editorDock.entity.basics'));
    const contextFields = doc.createElement('div');
    contextFields.className = DockClass.ContextFields;
    contextFields.hidden = true;
    contextFields.setAttribute('role', 'group');
    const scoreSummary = previews.cards?.querySelector(DockSelector.ScoreSummary);
    if (scoreSummary)
    {
        scoreSummary.before(entityDetails);
        entityDetails.append(quick, contextFields);
        rememberHome(scoreSummary);
        entityName.append(scoreSummary);
    }
    // Card options: a vertical ellipsis at the top right of the fields. The composition root supplies the actions.
    const cardMenuWrap = doc.createElement('div');
    cardMenuWrap.className = DockClass.CardMenuWrap;
    const cardMenuButton = button(
        StudioText('editorDock.entity.menuIcon'),
        () => (cardMenu.hidden ? openCardMenu() : closeCardMenu(true)),
        DockClass.CardMenuButton,
    );
    cardMenuButton.id = DockId.CardMenuButton;
    cardMenuButton.setAttribute('aria-label', StudioText('editorDock.entity.menuLabel'));
    cardMenuButton.setAttribute('aria-haspopup', 'menu');
    cardMenuButton.setAttribute('aria-expanded', 'false');
    cardMenuButton.setAttribute('aria-controls', DockId.CardMenu);
    const cardMenu = doc.createElement('div');
    cardMenu.id = DockId.CardMenu;
    cardMenu.className = DockClass.CardMenu;
    cardMenu.setAttribute('role', 'menu');
    cardMenu.setAttribute('aria-label', StudioText('editorDock.entity.menuLabel'));
    cardMenu.hidden = true;
    cardMenuWrap.append(cardMenuButton, cardMenu);
    quick.append(cardMenuWrap);
    const menuItems = () => [...cardMenu.querySelectorAll(DockSelector.EnabledMenuItem)];
    function openCardMenu()
    {
        cardMenu.replaceChildren();
        if (entityHost && ctx.onMoreProperties)
        {
            const more = button(StudioText('editorDock.entity.moreProperties'), () =>
            {
                closeCardMenu(false);
                ctx.onMoreProperties(selectedId('cards'));
            }, DockClass.MenuItem);
            more.setAttribute('role', 'menuitem');
            cardMenu.append(more);
        }
        for (const action of ctx.getCardActions?.() || [])
        {
            if (action.separator)
            {
                const line = doc.createElement('div');
                line.className = DockClass.MenuSeparator;
                line.setAttribute('role', 'separator');
                cardMenu.append(line);
                continue;
            }
            const item = button(action.label, () =>
            {
                closeCardMenu(false);
                action.run();
            }, DockClass.MenuItem);
            item.setAttribute('role', 'menuitem');
            item.disabled = action.enabled === false;
            if (action.hint)
            {
                item.title = action.hint;
            }
            cardMenu.append(item);
        }
        cardMenu.hidden = false;
        cardMenuButton.setAttribute('aria-expanded', 'true');
        menuItems()[0]?.focus?.();
    }
    function closeCardMenu(returnFocus)
    {
        if (cardMenu.hidden)
        {
            return;
        }
        cardMenu.hidden = true;
        cardMenuButton.setAttribute('aria-expanded', 'false');
        if (returnFocus)
        {
            cardMenuButton.focus?.();
        }
    }
    cardMenu.addEventListener('keydown', event =>
    {
        const items = menuItems(), at = items.indexOf(doc.activeElement);
        if (event.key === 'Escape')
        {
            event.preventDefault();
            closeCardMenu(true);
        }
        else if (event.key === 'ArrowDown')
        {
            event.preventDefault();
            items[(at + 1) % items.length]?.focus();
        }
        else if (event.key === 'ArrowUp')
        {
            event.preventDefault();
            items[(at - 1 + items.length) % items.length]?.focus();
        }
        else if (event.key === 'Tab')
        {
            closeCardMenu(false);
        }
    });
    doc.addEventListener('pointerdown', event =>
    {
        if (!cardMenu.hidden && !cardMenuWrap.contains(event.target))
        {
            closeCardMenu(false);
        }
    });
    function placeQuickFields()
    {
        const showsBasics = view === 'properties' || entityHost !== null;
        const inHeader = !!scoreSummary && showsBasics && context === 'cards'
            && isValid('cards') && !previewPrefs.collapsed;
        for (const node of quickFields)
        {
            if (inHeader)
            {
                if (node.parentNode !== quick)
                {
                    quick.append(node);
                }
            }
            else
            {
                const home = homes.get(node);
                if (home && home.nextSibling !== node)
                {
                    home.after(node);
                }
            }
        }
        quick.hidden = !inHeader;
        placeContextFields();
        fitCardToFields();
    }
    // Outside Properties the column beside the card holds that view's most-used fields for this card, drawn by
    // the composition root, which replaces the column's rows on every call (so refreshes never stack them) and
    // may keep them while one of its own controls is mid-edit. Nothing to show empties and hides the column.
    function placeContextFields()
    {
        const eligible = !!scoreSummary && view !== 'properties' && !entityHost
            && context === 'cards'
            && isValid('cards') && !previewPrefs.collapsed;
        if (contextFields.dataset.contextView !== view)
        {
            contextFields.replaceChildren();
        }
        contextFields.dataset.contextView = view;
        contextFields.setAttribute(
            'aria-label',
            CONTEXT_LABELS[view] || StudioText('editorDock.contextFields.fallback'),
        );
        contextFields
            .hidden = !(eligible
                && ctx.renderContextFields?.(view, contextFields, selectedId('cards')) === true);
        if (contextFields.hidden)
        {
            contextFields.replaceChildren();
        }
    }
    const entityHead = doc.createElement('div');
    entityHead.className = DockClass.EntityHead;
    entityHead.append(entityHeading);
    // When filters hide the active entity, one line says so and offers to clear them.
    function clearFiltersAndShowLibrary()
    {
        ctx.clearFilters?.(context);
        showLibrary(context);
    }

    const { note: filterNote, clear: clearFilters } = renderFilterNote(
        doc,
        button,
        clearFiltersAndShowLibrary,
    );
    entity.append(
        entityHead,
        filterNote,
        scope,
        previewBody,
    );
    const content = doc.createElement('div');
    content.id = DockId.Content;
    const createSlot = id =>
    {
        const slot = doc.createElement('div');
        slot.className = DockClass.View;
        slot.dataset.customizationView = id;
        content.append(slot);
        return slot;
    };
    const slots = Object.fromEntries(viewIds().map(id => [id, createSlot(id)]));
    const empty = doc.createElement('p');
    empty.id = DockId.Empty;
    empty.className = DockClass.Empty;
    empty.hidden = true;
    slots.properties.append(empty);
    for (const node of Object.values(properties))
    {
        if (node)
        {
            slots.properties.append(node);
        }
    }
    const attached = new Set();
    // A view's element: the Studio's own (ctx.views, a node or a function), else its selector.
    function viewNode(entry)
    {
        const given = ctx.views?.[entry.id];
        const own = typeof given === 'function' ? given() : given;
        return own || (entry.selector ? doc.querySelector(entry.selector) : null);
    }
    function attachViews()
    {
        for (const entry of viewList.filter(candidate => candidate.id !== DEFAULT_VIEW))
        {
            const id = entry.id;
            const node = viewNode(entry);
            if (!node)
            {
                continue;
            }
            if (attached.has(node) && (id !== view || node.parentNode === slots[id]))
            {
                continue;
            }
            rememberHome(node);
            slots[id].append(node);
            node.classList.add(DockClass.MountedView);
            attached.add(node);
        }
    }
    const viewTabs = doc.createElement('div');
    viewTabs.className = 'customization-view-tabs';
    viewTabs.setAttribute('role', 'tablist');
    viewTabs.setAttribute('aria-label', StudioText('editorDock.pane.viewLabel'));
    const viewTabButtons = new Map();
    const viewTab = entry =>
    {
        const tabButton = button(
            entry.label,
            () => setView(entry.id),
            's-btn s-btn-sm customization-view-tab',
        );
        tabButton.dataset.viewTab = entry.id;
        tabButton.setAttribute('role', 'tab');
        viewTabButtons.set(entry.id, tabButton);
        return tabButton;
    };
    viewTabs.append(...viewList.map(viewTab));
    const toggles = [];
    const toggle = () =>
    {
        const wasDocked = docked;
        setDocked(!docked);
        if (wasDocked)
        {
            openModal();
        }
    };
    const paneToggle = button(
        paneTable.dockToggle.undockGlyph,
        toggle,
        paneTable.dockToggle.buttonClass,
    );
    paneToggle.id = DockId.DockToggle;
    toggles.push(paneToggle);
    const backToDeck = button(
        StudioText('editorDock.pane.backToDeck'),
        () => ctx.onBackToDeck?.(),
    );
    backToDeck.id = DockId.BackToDeck;
    backToDeck.hidden = true;
    const actionStrip = doc.createElement('div');
    actionStrip.id = paneTable.strip.id;
    actionStrip.className = paneTable.strip.class;
    toolbar.append(
        label,
        select,
        viewTabs,
        actionStrip,
        backToDeck,
        paneToggle,
    );
    // The icon strip shows while a card is active; the composition root draws it.
    function refreshActions()
    {
        const shown = !!ctx.renderPaneActions && context === 'cards' && isValid('cards');
        actionStrip.hidden = !shown;
        if (shown)
        {
            ctx.renderPaneActions(actionStrip);
        }
    }
    // The Weights toolbar sits here, directly under the header row, while that view is shown.
    const viewToolbar = doc.createElement('div');
    viewToolbar.id = paneTable.viewToolbar.id;
    viewToolbar.className = paneTable.viewToolbar.class;
    viewToolbar.hidden = true;
    pane.append(
        toolbar,
        viewToolbar,
        entity,
        content,
    );
    function placeViewToolbar()
    {
        const node = slots.weights?.querySelector(DockSelector.WeightsToolbar)
            || viewToolbar.querySelector(DockSelector.WeightsToolbar);
        if (!node)
        {
            return;
        }
        rememberHome(node);
        const inPane = view === 'weights';
        viewToolbar.hidden = !inPane;
        if (inPane)
        {
            viewToolbar.append(node);
            return;
        }
        homes.get(node).after(node);
    }
    rememberHome(entity);
    // Moves the active card's main component into a Decks view row, or back to its header.
    function setEntityHost(node)
    {
        if ((node || null) === entityHost)
        {
            return;
        }
        entityHost = node || null;
        if (entityHost)
        {
            entityHost.append(entity);
        }
        else
        {
            const home = homes.get(entity);
            if (home && home.nextSibling !== entity)
            {
                home.after(entity);
            }
        }
        placeQuickFields();
    }
    function showsBack()
    {
        backToDeck.hidden = !(view === 'properties' && ctx.getDeckReturn?.());
    }
    for (const [key, layout] of Object.entries(layouts))
    {
        const row = layout?.querySelector(DockSelector.NamesRow)
            || layout?.querySelector(DockSelector.FilterRow);
        if (row)
        {
            const node = button(StudioText('editorDock.pane.undockEditor'), () =>
            {
                setContext(key);
                toggle();
            });
            node.id = key === 'cards' ? DockId.CardGalleryToggle : DockId.ItemGalleryToggle;
            node.setAttribute('aria-controls', DockId.Pane);
            row.append(node);
            toggles.push(node);
        }
    }
    // Narrow screens show the library or the editor, never both squeezed. The
    // panel is page state only; the active card is kept across switches.
    const narrowMedia = (ctx.matchMedia || (query => globalThis.matchMedia?.(query)))(
        ctx.narrowQuery || '(max-width: 900px)',
    );
    let panel = 'library';
    const navs = [];
    for (const [key, layout] of Object.entries(layouts))
    {
        if (!layout)
        {
            continue;
        }
        const nav = doc.createElement('nav');
        nav.id = key === 'cards'
            ? DockId.CardNarrowNav
            : DockId.ItemNarrowNav;
        nav.className = DockClass.NarrowNav;
        nav.setAttribute(
            'aria-label',
            key === 'cards'
                ? StudioText('editorDock.narrow.cardWorkspace')
                : StudioText('editorDock.narrow.itemWorkspace'),
        );
        const library = button(
            StudioText('editorDock.narrow.library'),
            () => showLibrary(key),
            DockClass.NavLibrary,
        );
        library.dataset.narrowPanel = 'library';
        const editor = button('', () => showEditor(key), DockClass.NavEditor);
        editor.dataset.narrowPanel = 'editor';
        editor.setAttribute('aria-controls', DockId.Pane);
        nav.append(library, editor);
        layout.prepend(nav);
        navs.push({ key, library, editor });
    }

    const dialog = doc.createElement('dialog');
    dialog.id = DockId.Modal;
    dialog.className = DockClass.Modal;
    dialog.setAttribute('aria-labelledby', DockId.ModalTitle);
    const head = doc.createElement('header');
    head.className = DockClass.ModalHead;
    const title = doc.createElement('h2');
    title.id = DockId.ModalTitle;
    const titleBar = doc.createElement('div');
    titleBar.className = paneTable.modalHead.titleBarClass;
    const actions = doc.createElement('div');
    actions.className = DockClass.ModalActions;
    const actOnSelection = (cardAction, itemAction) => () =>
    {
        if (isValid(context))
        {
            (context === 'items' ? itemAction : cardAction)?.(selectedId(context));
        }
    };
    const iconButton = (glyph, word, action, className) =>
    {
        const node = button(glyph, action, className);
        node.title = word;
        node.setAttribute('aria-label', word);
        return node;
    };
    const rename = iconButton(
        paneTable.modalHead.renameGlyph,
        StudioText('editorDock.modal.rename'),
        actOnSelection(ctx.renameCard, ctx.renameItem),
        paneTable.modalHead.iconClass,
    );
    rename.id = DockId.Rename;
    const balance = button(
        StudioText('editorDock.modal.balance'),
        actOnSelection(ctx.balanceCard, ctx.balanceItem),
    );
    balance.id = DockId.Balance;
    const modalDock = iconButton(
        paneTable.dockToggle.dockGlyph,
        StudioText('editorDock.modal.dock'),
        () => setDocked(true),
        paneTable.modalHead.iconClass,
    );
    modalDock.id = DockId.ModalDock;
    const closeButton = iconButton(
        paneTable.modalHead.closeGlyph,
        StudioText('editorDock.modal.close'),
        close,
        paneTable.modalHead.iconClass,
    );
    closeButton.id = DockId.ModalClose;
    // Rebalance power for a card lives in the strip's more menu; items keep it here.
    actions.append(balance, modalDock, closeButton);
    titleBar.append(title, rename);
    head.append(titleBar, actions);
    // The floating editor moves by its title bar.
    let dialogDrag = null;
    head.addEventListener('pointerdown', event =>
    {
        if (event.target.closest?.(DockSelector.DragExempt))
        {
            return;
        }
        const box = dialog.getBoundingClientRect();
        dialogDrag = { dx: event.clientX - box.left, dy: event.clientY - box.top };
        head.setPointerCapture?.(event.pointerId);
        head.classList.add(DockClass.Dragging);
    });
    head.addEventListener('pointermove', event =>
    {
        if (!dialogDrag)
        {
            return;
        }
        const win = doc.defaultView || globalThis, box = dialog.getBoundingClientRect();
        const left = Math.max(
            0,
            Math.min((win.innerWidth || 1280) - 80, event.clientX - dialogDrag.dx),
        );
        const top = Math.max(
            0,
            Math.min((win.innerHeight || 800) - 40, event.clientY - dialogDrag.dy),
        );
        dialog.style.margin = '0';
        dialog.style.left = `${left}px`;
        dialog.style.top = `${top}px`;
        void box;
    });
    const endDialogDrag = () =>
    {
        dialogDrag = null;
        head.classList.remove(DockClass.Dragging);
    };
    head.addEventListener('pointerup', endDialogDrag);
    head.addEventListener('pointercancel', endDialogDrag);
    const modalBody = doc.createElement('div');
    modalBody.className = DockClass.ModalBody;
    dialog.append(head, modalBody);
    doc.body.append(dialog);

    function tileTarget(kind, id)
    {
        const gridId = kind === 'items'
            ? DockId.ItemsGrid
            : DockId.CardsGrid;
        const grid = doc.getElementById(gridId);
        const tile = [
            ...(grid?.querySelectorAll(
                kind === 'items' ? DockSelector.ItemTile : DockSelector.CardTile,
            )
                || []),
        ].find(node => (node.dataset.itemKey || node.dataset.cardId) === id);
        // Item tiles are plain divs. Their Edit action is a real focusable button,
        // unlike the tile itself (whose focus() is ignored by native browsers).
        if (kind !== 'items')
        {
            return tile;
        }
        return tile?.querySelector(DockSelector.EditButton) || tile;
    }
    function focusReturn()
    {
        const kind = returnTarget?.kind || context, id = returnTarget?.id || selectedId(kind);
        tileTarget(kind, id)?.focus?.({ preventScroll: true });
    }
    function applyPanel()
    {
        const narrow = !!narrowMedia?.matches, editing = narrow && docked && panel === 'editor';
        doc.body.classList.toggle(DockClass.Narrow, narrow);
        // The nav sticks just below the sticky Studio top bar.
        if (narrow)
        {
            doc.body.style?.setProperty?.(
                DockStyle.NavTop,
                `${
                    Math.round(
                        doc.querySelector(DockSelector.Topbar)?.getBoundingClientRect?.().height
                            || 0,
                    )
                }px`,
            );
        }
        doc.body.classList.toggle(DockClass.PanelEditor, editing);
        for (const nav of navs)
        {
            nav.library.setAttribute('aria-pressed', String(!editing));
            nav.editor.setAttribute('aria-pressed', String(editing));
        }
    }
    function setPanel(value)
    {
        if (!['library', 'editor'].includes(value))
        {
            return;
        }
        // The panel choice only means something in the docked narrow layout; a
        // desktop or floating Edit must not decide where a later narrow view opens.
        if (value === 'editor' && !(narrowMedia?.matches && docked))
        {
            return;
        }
        panel = value;
        applyPanel();
    }
    function showEditor(kind)
    {
        setContext(kind);
        if (!docked)
        {
            openModal();
            return;
        }
        ctx.revealInDock?.();
        setPanel('editor');
        pane.scrollIntoView?.({ block: 'start' });
        entityName.focus?.({ preventScroll: true });
    }
    // Back to the library, with the active card in view and focused.
    function showLibrary(kind)
    {
        setPanel('library');
        const target = tileTarget(kind, selectedId(kind));
        target?.scrollIntoView?.({ block: 'center' });
        target?.focus?.({ preventScroll: true });
    }
    function dockPane()
    {
        // The dock workspace gives the pane its own body instead of a spot beside the gallery.
        const dockHost = ctx.dockHost?.();
        if (dockHost)
        {
            if (pane.parentNode !== dockHost)
            {
                dockHost.append(pane);
            }
            return;
        }
        const home = homes.get(properties[context]);
        if (home)
        {
            pane.remove();
            home.after(pane);
        }
    }
    function close()
    {
        if (dialog.open)
        {
            dialog.close();
        }
        redockAfterModal();
        doc.body.classList.remove(DockClass.ModalOpen);
        focusReturn();
    }
    // With a dock host the pane always returns there and is docked again; else it follows `docked`.
    function redockAfterModal()
    {
        if (usesDockHost())
        {
            setDocked(true);
        }
        else if (docked)
        {
            dockPane();
        }
    }
    function openModal()
    {
        if (docked)
        {
            setDocked(false);
        }
        returnTarget = { kind: context, id: selectedId(context) };
        doc.body.classList.remove(DockClass.InspectorOpen, DockClass.ItemInspectorOpen);
        modalBody.append(pane);
        if (!dialog.open)
        {
            dialog.showModal();
        }
        doc.body.classList.add(DockClass.ModalOpen);
        closeButton.focus?.();
        refresh();
    }
    function setDocked(value)
    {
        docked = !!value;
        try
        {
            if (!usesDockHost())
            {
                storage?.setItem(CARD_EDITOR_DOCK_KEY, String(docked));
            }
        }
        catch
        {
            /* Optional persistence. */
        }
        for (const layout of Object.values(layouts))
        {
            layout?.classList.toggle(DockClass.Undocked, !docked);
        }
        doc.body.classList.remove(DockClass.InspectorOpen, DockClass.ItemInspectorOpen);
        if (docked)
        {
            dockPane();
            if (dialog.open)
            {
                dialog.close();
            }
            doc.body.classList.remove(DockClass.ModalOpen);
        }
        else
        {
            modalBody.append(pane);
        }
        refresh();
    }
    function setContext(value)
    {
        if (!['cards', 'items'].includes(value) || !properties[value])
        {
            return;
        }
        context = value;
        if (docked)
        {
            dockPane();
        }
        for (const [key, node] of Object.entries(properties))
        {
            if (node)
            {
                node.hidden = key !== context;
            }
        }
        refresh();
        ctx.onContextChange?.(context);
    }
    // Puts a view's element back where it came from and drops its slot.
    function releaseView(entry)
    {
        const slot = slots[entry.id];
        for (const node of [...slot.children])
        {
            homes.get(node)?.after(node);
            node.classList.remove(DockClass.MountedView);
            attached.delete(node);
        }
        slot.remove();
        delete slots[entry.id];
    }
    function renderViewChoices()
    {
        select.replaceChildren(...viewList.map(viewOption));
        viewTabButtons.clear();
        viewTabs.replaceChildren(...viewList.map(viewTab));
        for (const entry of viewList.filter(candidate => !slots[candidate.id]))
        {
            slots[entry.id] = createSlot(entry.id);
        }
    }
    // The registry's views changed (a feature moved to or from a dock pane, or was switched):
    // follow it, and leave a view that is gone for Properties.
    function syncViews()
    {
        const next = readViews();
        const isSame = next.length === viewList.length
            && next.every((entry, index) => entry.id === viewList[index].id
                && entry.label === viewList[index].label);
        if (isSame)
        {
            return;
        }
        const removed = viewList.filter(entry => !next.some(other => other.id === entry.id));
        viewList = next;
        removed.forEach(releaseView);
        renderViewChoices();
        if (!viewIds().includes(view))
        {
            setView(DEFAULT_VIEW, { persist: false });
            return;
        }
        refresh();
    }
    // A view this pane does not have (its feature is a dock pane, or switched off) goes to the
    // resolver, which shows it where it lives or says so; nothing here throws.
    // `persist: false` is for changes the pane makes itself, which must not replace the saved view.
    function setView(value, { persist = true } = {})
    {
        if (!viewIds().includes(value))
        {
            ctx.resolveView?.(value);
            return;
        }
        view = value;
        try
        {
            if (persist)
            {
                storage?.setItem(VIEW_KEY, value);
            }
        }
        catch
        {
            /* Optional persistence. */
        }
        if (view !== 'decks' && entityHost)
        {
            setEntityHost(null);
        }
        refresh();
        ctx.onViewChange?.(view);
        showsBack();
    }
    function edit(id, kind = 'cards')
    {
        if (!id)
        {
            return;
        }
        setContext(kind);
        returnTarget = { kind, id };
        (kind === 'items' ? ctx.selectItem : ctx.selectCard)?.(id);
        if (docked)
        {
            showProperties();
        }
        else
        {
            setView('properties');
            openModal();
        }
    }
    // Docked editing never opens a dialog: show Properties in place and move
    // focus to the entity heading, never into a form field.
    function showProperties()
    {
        ctx.revealInDock?.();
        setView('properties');
        setPanel('editor');
        pane.scrollIntoView?.({ block: 'start' });
        entityName.focus?.({ preventScroll: true });
    }
    // The dock workspace was built or torn down: take the saved dock choice again and re-place.
    function redock()
    {
        const stored = storage?.getItem(CARD_EDITOR_DOCK_KEY) !== 'false';
        setDocked(usesDockHost() || stored);
    }
    function decorate(tile, def, kind)
    {
        const id = kind === 'items' ? def.key || def.id : def.id;
        const existing = tile.querySelector(DockSelector.EditButton);
        const stage = kind === 'items'
            ? tile.querySelector(DockSelector.ItemCardStage) || tile.firstElementChild || tile
            : tile.querySelector(DockSelector.CardStage) || tile;
        stage.classList.add(DockClass.ArtStage);
        if (kind === 'items')
        {
            stage.classList.add(DockClass.ItemCardStage);
        }
        if (!isValid(kind) || id !== selectedId(kind))
        {
            existing?.remove();
            return;
        }
        if (existing)
        {
            if (existing.parentNode !== stage)
            {
                stage.append(existing);
            }
            return;
        }
        const node = button('', event =>
        {
            event.stopPropagation();
            edit(id, kind);
        }, DockClass.EditButton);
        node.setAttribute(
            'aria-label',
            StudioText('editorDock.editButton.label', { name: def.name || nounFor(kind) }),
        );
        const pill = doc.createElement('span');
        pill.className = DockClass.EditPill;
        const pencil = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        pencil.setAttribute('viewBox', '0 0 24 24');
        pencil.setAttribute('aria-hidden', 'true');
        pencil.setAttribute('focusable', 'false');
        const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M4 16 3 21 8 20 20 8 16 4 4 16ZM14 6 18 10');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', '1.8');
        path.setAttribute('stroke-linejoin', 'round');
        pencil.append(path);
        const text = doc.createElement('span');
        text.textContent = StudioText('editorDock.editButton.text');
        pill.append(pencil, text);
        node.append(pill);
        node.addEventListener('keydown', event => event.stopPropagation());
        stage.append(node);
    }
    function renderEntity()
    {
        const noun = nounFor(context);
        const valid = isValid(context);
        const name = valid
            ? selectedName() || selectedId(context)
            : StudioText('editorDock.entity.noneName');
        entity.setAttribute(
            'aria-label',
            context === 'items'
                ? StudioText('editorDock.entity.activeItem')
                : StudioText('editorDock.entity.activeCard'),
        );
        entityNameText.textContent = valid
            ? name
            : StudioText('editorDock.entity.noneSelected', { noun });
        if (scoreSummary)
        {
            scoreSummary.hidden = context !== 'cards' || !valid;
        }
        scope.textContent = SCOPE_TEXT[view]({ noun, name });
        if (!valid && view === 'properties')
        {
            scope.textContent = StudioText('editorDock.scope.choose', { noun });
        }
        pane.setAttribute(DockData.Scope, VIEW_SCOPES[view]);
        pane.setAttribute(DockData.Empty, String(!valid));
        // The empty state replaces stale content rather than leaving the last card on show.
        empty.textContent = StudioText('editorDock.entity.empty', { noun });
        empty.hidden = valid;
        for (const [key, node] of Object.entries(properties))
        {
            if (node)
            {
                node.hidden = key !== context || !valid;
            }
        }
        for (const [key, node] of Object.entries(previews))
        {
            if (node)
            {
                node.hidden = key !== context || !valid;
            }
        }
        rename.disabled = balance.disabled = !valid;
        const shownId = selectedId(context);
        const filteredOut = valid && ctx.isHiddenByFilters?.(context, shownId) === true;
        filterNote.hidden = !filteredOut;
        filterNote.title = FilterNoteCopy.NoteTitle(noun);
        clearFilters.title = FilterNoteCopy.ClearTitle(noun);
        placeQuickFields();
        for (const nav of navs)
        {
            const navName = isValid(nav.key)
                ? nameOf(nav.key) || selectedId(nav.key)
                : StudioText('editorDock.entity.noneName');
            nav.editor.textContent = nav.key === 'items'
                ? StudioText('editorDock.narrow.itemEditor', { name: navName })
                : StudioText('editorDock.narrow.cardEditor', { name: navName });
        }
        // A selection change seen only here (an inspector render) still moves Edit.
        if (selectionKey() !== decoratedKey)
        {
            decorateAll();
        }
    }
    let decoratedKey = null;
    const selectionKey = () =>
        ['cards', 'items'].map(kind => `${selectedId(kind)}:${isValid(kind)}`).join('|');
    function decorateAll()
    {
        decoratedKey = selectionKey();
        for (const tile of doc.querySelectorAll(DockSelector.CardsGridTiles))
        {
            decorate(
                tile,
                ctx.state?.cards?.find(card => card.id === tile.dataset.cardId)
                    || { id: tile.dataset.cardId },
                'cards',
            );
        }
        for (const tile of doc.querySelectorAll(DockSelector.ItemsGridTiles))
        {
            decorate(tile, {
                key: tile.dataset.itemKey,
                name: ctx.getSelectedItemName?.(tile.dataset.itemKey),
            }, 'items');
        }
    }
    function refresh()
    {
        attachViews();
        select.value = view;
        for (const [key, tabButton] of viewTabButtons.entries())
        {
            const entry = viewList.find(candidate => candidate.id === key);
            tabButton.hidden = Boolean(entry?.selector) && !viewNode(entry);
            tabButton.classList.toggle('is-active', key === view);
            tabButton.setAttribute('aria-selected', String(key === view));
        }
        for (const [key, slot] of Object.entries(slots))
        {
            slot.hidden = key !== view;
        }
        placeViewToolbar();
        decorateAll();
        renderEntity();
        refreshActions();
        applyPanel();
        const viewName = select.querySelector(`option[value="${view}"]`)?.textContent || view;
        title.textContent = view === 'properties'
            ? StudioText('editorDock.modal.editTitle', { name: selectedName() || nounFor(context) })
            : StudioText('editorDock.modal.customizeTitle', { view: viewName });
        rename.hidden = view !== 'properties';
        balance.hidden = view !== 'properties' || context === 'cards';
        for (const node of toggles)
        {
            node.textContent = toggleText(node === paneToggle, docked);
            node.setAttribute('aria-pressed', String(docked));
        }
        paintPaneToggle(paneToggle, docked);
    }
    select.addEventListener('change', () => setView(select.value));
    dialog.addEventListener('cancel', event =>
    {
        event.preventDefault();
        close();
    });
    dialog.addEventListener('close', () =>
    {
        dialog.style.removeProperty('margin');
        dialog.style.removeProperty('left');
        dialog.style.removeProperty('top');
        redockAfterModal();
        doc.body.classList.remove(DockClass.ModalOpen);
        focusReturn();
    });
    dialog.addEventListener('click', event =>
    {
        if (event.target === dialog)
        {
            close();
        }
    });
    // Both galleries share one remembered width and the same live pane. The old
    // card-only resizer is replaced by these handlers at the composition root.
    const WIDTH_KEY = 'ashenspire:studioInspectorW';
    const MIN_WIDTH = 340, MAX_WIDTH = 780;
    let width = 420;
    try
    {
        const saved = Number(storage?.getItem(WIDTH_KEY));
        if (saved >= MIN_WIDTH && saved <= MAX_WIDTH)
        {
            width = saved;
        }
    }
    catch
    {
        /* Optional persistence. */
    }
    const setWidth = next =>
    {
        width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(next)));
        for (const layout of Object.values(layouts))
        {
            layout?.style.setProperty(DockStyle.InspectorWidth, `${width}px`);
            const resizer = layout?.querySelector(DockSelector.Resizer);
            resizer?.setAttribute('aria-valuenow', String(width));
            resizer?.setAttribute(
                'aria-valuetext',
                StudioText('editorDock.resizer.valueText', { width, min: MIN_WIDTH }),
            );
        }
        try
        {
            storage?.setItem(WIDTH_KEY, String(width));
        }
        catch
        {
            /* Optional persistence. */
        }
    };
    setWidth(width);
    for (const [key, layout] of Object.entries(layouts))
    {
        const resizer = layout?.querySelector(DockSelector.Resizer);
        if (!resizer)
        {
            continue;
        }
        let dragging = false;
        resizer.tabIndex = 0;
        resizer.setAttribute('aria-label', StudioText('editorDock.resizer.label'));
        resizer.setAttribute('role', 'separator');
        resizer.setAttribute('aria-orientation', 'vertical');
        resizer.setAttribute('aria-valuemin', String(MIN_WIDTH));
        resizer.setAttribute('aria-valuemax', String(MAX_WIDTH));
        resizer.title = StudioText('editorDock.resizer.title', { min: MIN_WIDTH, max: MAX_WIDTH });
        resizer.setAttribute('aria-controls', DockId.Pane);
        resizer.addEventListener('pointerdown', event =>
        {
            if (!docked)
            {
                return;
            }
            dragging = true;
            resizer.classList.add(DockClass.Dragging);
            resizer.setPointerCapture?.(event.pointerId);
            event.preventDefault();
            resizer.focus?.({ preventScroll: true });
        });
        resizer.addEventListener('pointermove', event =>
        {
            if (!dragging)
            {
                return;
            }
            const box = layout.getBoundingClientRect();
            setWidth(
                Math.min(box.width - 260, (box.right ?? box.left + box.width) - event.clientX),
            );
        });
        const stop = () =>
        {
            dragging = false;
            resizer.classList.remove(DockClass.Dragging);
        };
        resizer.addEventListener('pointerup', stop);
        resizer.addEventListener('pointercancel', stop);
        // The pane sits right of the separator: ArrowLeft widens it, Home and End jump to the limits.
        const keyWidths = {
            ArrowLeft: () => width + 20,
            ArrowRight: () => width - 20,
            Home: () => MIN_WIDTH,
            End: () => MAX_WIDTH,
        };
        resizer.addEventListener('keydown', event =>
        {
            if (!docked || !keyWidths[event.key])
            {
                return;
            }
            event.preventDefault();
            setContext(key);
            setWidth(keyWidths[event.key]());
        });
    }
    // Crossing the breakpoint starts on the library, so focus is never left on a hidden gallery tile.
    narrowMedia?.addEventListener?.('change', () =>
    {
        panel = 'library';
        applyPanel();
    });
    setContext('cards');
    setDocked(docked);
    setView(view);
    setPreviewCollapsed(previewPrefs.collapsed);
    fieldsObserver?.observe(quick);
    fieldsObserver?.observe(contextFields);
    fitCardToFields();
    return {
        edit: id => edit(id, 'cards'),
        editItem: id => edit(id, 'items'),
        decorateTile: (tile, def) => decorate(tile, def, 'cards'),
        decorateItemTile: (tile, def) => decorate(tile, def, 'items'),
        open: openModal,
        refresh,
        refreshActions,
        refreshEntity: renderEntity,
        refreshContextFields: () =>
        {
            placeContextFields();
            fitCardToFields();
        },
        showProperties,
        redock,
        setEntityHost,
        refreshBack: showsBack,
        setPanel,
        getPanel: () => panel,
        setDocked,
        setContext,
        setView,
        isDocked: () => docked,
        getView: () => view,
        hasView: id => viewIds().includes(id),
        syncViews,
        element: pane,
    };
}
