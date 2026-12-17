// Puts the inspector in the dock: when the panels draw the D pane and the card sections, this
// fills their header, rows and views from the selected Studio card. Wire() installs it; the old
// inspector tells it (through StudioUi) when the card or its edits changed.
import { ApplyPropertyLayout, DrawInspectorTools } from './propertyLayout.js';
import { DecorateMode } from './designerModes.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import sections from '../config/sections.json' with { type: 'json' };
import { StudioUi } from '../../studioState.js';
import { IsWorkspaceOn } from '../kit/kitHost.js';
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import {
    FoldPropsSection,
    RegisterHostRenderer,
    SectionSplitter,
} from '../panels/panelsSections.js';
import { GetSectionHeight } from '../panels/panelsSectionsModel.js';
import { IsFolded } from '../panels/panelsStore.js';
import { Pixels } from '../kit/el.js';
import { FillBasicsSection } from './basicsSection.js';
import { FillEffectsSection } from './effectsSection.js';
// The Game rules form fields load these on first use; re-exporting them here lists them as loaded.
export { ChoiceChip } from './choiceChip.js';
export { ConditionNodes } from './conditionTree.js';
import { RenderDHeader } from './dHeader.js';
import {
    IsPropertiesView,
    ReleaseUndrawnView,
    RenderDView,
    ReturnToPropertiesOnSelect,
} from './dViews.js';
import {
    InspectedCard,
    InspectedItem,
    InspectedKind,
    InspectedRecord,
    OnInspectorChange,
    ShowInspectedKind,
    ShowsRecord,
} from './inspectorState.js';
import { RedrawInspector } from './inspectorRedraw.js';
import { FillTagsSection } from './tagsSection.js';
import { DrawTransform, WatchTransform } from './componentTransform.js';
import { FillLayersSection } from '../layers/layersSection.js';
import { InstallSectionReach } from './sectionReach.js';
import { DrawStudioSections, RenderStudioHost } from './studioSections.js';
import { FillTextSection } from './textSection.js';
import { FillTriggersSection } from './triggersSection.js';
import { InspectedKindOfLastVisit } from './inspectedKindMemory.js';
import { FillItemSection } from './itemSections.js';
import { FillRecordSection } from './recordSections.js';
import { DrawCharacterInspector, IsCharacterInspected } from '../character/characterInspector.js';
import { InspectedItemSectionTitle } from './itemTitles.js';
import { SetTitleOverride } from '../panels/panelsContext.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { GalleryKind } from '../../../workingContext.js';
import { RedrawCardPreview } from '../cardPreview/cardPreviewFollow.js';

const { selectors, ids } = inspector;
const SizedClass = sections.classes.sized;
const CardSectionIds = Object.values(ids).filter((id) => id !== ids.properties);
const SectionFillers = Object.freeze({
    [ids.layers]: FillLayersSection,
    [ids.basics]: FillBasicsSection,
    [ids.effects]: FillEffectsSection,
    [ids.tags]: FillTagsSection,
    [ids.text]: FillTextSection,
    [ids.triggers]: FillTriggersSection,
});
const RECORD_EVENTS = [StudioEventNames.history, StudioEventNames.content];
const shownKeys = {
    [GalleryKind.Cards]: undefined,
    [GalleryKind.Items]: undefined,
};

function showsItem()
{
    return InspectedKind() === GalleryKind.Items;
}

// A pane the inspected record's kind has no section for is hidden until a card or gear returns.
function markRecordHidden(node, hidden)
{
    const attribute = inspector.record.hiddenAttribute;
    if (!hidden && !node.hasAttribute(attribute))
    {
        return;
    }
    node.hidden = hidden;
    node.toggleAttribute(attribute, hidden);
}

function fillSection(node, sectionId, rows, label)
{
    if (IsCharacterInspected() || (showsItem() && !InspectedItemSectionTitle(sectionId)))
    {
        markRecordHidden(node, true);
        return false;
    }
    if (ShowsRecord())
    {
        const used = FillRecordSection(sectionId, rows, label, InspectedRecord());
        markRecordHidden(node, !used);
        return used;
    }
    markRecordHidden(node, false);
    if (showsItem())
    {
        FillItemSection(sectionId, rows, label, InspectedItem());
    }
    else
    {
        SectionFillers[sectionId]?.(rows, label, InspectedCard());
    }
    return true;
}

function foldKeyOf(sectionId)
{
    return `${sections.foldKeys.props}${sectionId}`;
}

// One section failing to draw must not stop the inspector or the Studio from booting.
function fillSectionSafely(node, sectionId, rows, label)
{
    try
    {
        return fillSection(node, sectionId, rows, label);
    }
    catch (error)
    {
        console.error(sectionId, error);
        return false;
    }
}

function drawSection(node, sectionId)
{
    if (!IsPropertiesView())
    {
        return;
    }
    const rows = node.querySelector(selectors.rows);
    const label = rows?.querySelector(selectors.label);
    if (!label)
    {
        return;
    }
    if (!fillSectionSafely(node, sectionId, rows, label))
    {
        return;
    }
    DecorateMode(rows, sectionId);
    const targets = [...rows.children].filter((child) => child !== label);
    FoldPropsSection(label, targets, sectionId);
}

function sizeSection(sectionNode, sectionId)
{
    const height = GetSectionHeight(sectionId);
    if (height && !IsFolded(foldKeyOf(sectionId)))
    {
        sectionNode.style.height = Pixels(height);
        sectionNode.classList.add(SizedClass);
    }
}

function addSplitters(body)
{
    const sectionNodes = [...body.querySelectorAll(selectors.eSection)]
        .filter(node => !node.hidden);
    sectionNodes.forEach((sectionNode, index) =>
    {
        const sectionId = sectionNode.dataset.node;
        sizeSection(sectionNode, sectionId);
        const isLast = index === sectionNodes.length - 1;
        if (!isLast && !IsFolded(foldKeyOf(sectionId)))
        {
            sectionNode.after(SectionSplitter(sectionId, sectionNode));
        }
    });
}

function drawProperties(node, head)
{
    const custom = head?.querySelector(selectors.custom);
    if (custom)
    {
        RenderDHeader(custom);
    }
    const body = node.querySelector(selectors.nodeBody);
    if (!body)
    {
        return;
    }
    if (IsPropertiesView())
    {
        if (IsCharacterInspected())
        {
            DrawCharacterInspector(body);
            DrawInspectorTools(body);
            return;
        }
        if (!showsItem() && !ShowsRecord())
        {
            DrawStudioSections(body, InspectedCard());
            DrawTransform(body);
        }
        ApplyPropertyLayout(body);
        addSplitters(body);
        DrawInspectorTools(body);
        return;
    }
    body.replaceChildren(RenderDView());
}

// A Studio section torn out of Properties takes its label and rows from this drawing.
function drawStudioHost()
{
    return showsItem() || ShowsRecord()
        ? null
        : RenderStudioHost(InspectedCard());
}

function onNodeDrawn(node, id, head)
{
    if (id === ids.properties)
    {
        drawProperties(node, head);
        return;
    }
    if (CardSectionIds.includes(id))
    {
        drawSection(node, id);
    }
}

// A sync renders the card and the item inspector one after the other: it only redraws the kind
// already shown, so the last renderer cannot take the selection from the other kind.
function follow(kind, shownKey, options)
{
    if (options?.sync && InspectedKind() !== kind)
    {
        return;
    }
    const kindChanged = ShowInspectedKind(kind);
    const keyChanged = shownKey !== shownKeys[kind];
    shownKeys[kind] = shownKey;
    if (kindChanged || keyChanged)
    {
        ReturnToPropertiesOnSelect();
    }
    // Another view redraws only when what it shows changes, so editing inside it is not
    // interrupted.
    if (kindChanged || IsPropertiesView() || keyChanged)
    {
        RedrawInspector();
    }
}

function onCardEdited(options)
{
    follow(GalleryKind.Cards, InspectedCard()?.id, options);
    RedrawCardPreview();
}

// The item counterpart: selecting equipment (or editing it) makes it the one inspected.
function onItemEdited(options)
{
    follow(GalleryKind.Items, InspectedItem()?.key, options);
}

/** After boot selected a card, shows the equipment again when that is what was open. */
export function RestoreInspectedKind()
{
    if (InspectedKindOfLastVisit() === GalleryKind.Items)
    {
        onItemEdited();
    }
}

// A change to the record shown (an edit, an undo) draws its details again.
function redrawRecord()
{
    if (ShowsRecord())
    {
        RedrawInspector();
    }
}

/** Installs the inspector on the panels' hooks; returns the function that removes it. */
export function InstallInspector()
{
    StudioUi.workspaceInspectorUi = {
        refresh: onCardEdited,
        refreshItem: onItemEdited,
    };
    const removers = [
        OnPanelsHook(PanelsHooks.nodeDrawn, onNodeDrawn),
        InstallSectionReach(),
        WatchTransform(),
        OnPanelsHook(PanelsHooks.panelsDrawn, ReleaseUndrawnView),
        OnInspectorChange(RedrawInspector),
        ...RECORD_EVENTS.map((name) => OnStudioEvent(name, redrawRecord)),
        RegisterHostRenderer(inspector.studioSections.hostId, drawStudioHost),
        SetTitleOverride(InspectedItemSectionTitle),
    ];
    return () =>
    {
        StudioUi.workspaceInspectorUi = null;
        removers.forEach((remove) => remove());
    };
}

/** Studio's boot wiring: the inspector joins the dock when the page is the workspace. */
export function Wire()
{
    if (IsWorkspaceOn())
    {
        InstallInspector();
    }
}
