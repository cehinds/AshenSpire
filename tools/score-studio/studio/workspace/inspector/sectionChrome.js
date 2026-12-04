// The chrome of a card section's label: its name, the free space, Undo and Apply while the
// section has changes, </> that opens its JSON in Code, the pencil that chooses what it shows,
// and ⋮ with the section's actions and the dock options.
import inspector from '../config/inspector.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { UndoLast } from '../../history.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { BindMenu, MarkFocusKey } from '../kit/menu.js';
import { MenuButton } from '../kit/components.js';
import { FormModal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { DockMenuItems } from '../panels/panelsDockMenu.js';
import { TearOffItems } from '../panels/panelsSectionsTearOff.js';
import { SectionSettings, SetSectionSettings } from './inspectorState.js';
import { OpenSectionInCode } from './sectionCode.js';
import { MakeKeyboardOperable } from './sectionKeyboard.js';
import { PressFor } from './sectionFlash.js';
import { IsStudioSection, SectionName } from './sectionName.js';
import { TogglePartsMenu } from './sectionPartsMenu.js';
import { ExportSection, ImportSection } from './sectionTransfer.js';
import {
    ApplyBlocker,
    ApplySection,
    BackBlocker,
    BackToApplied,
    CardHasUnsavedFile,
    MemoryFor,
    SaveCardToFile,
    SectionTools,
    UndoBlocker,
    UndoSection,
} from './sectionTools.js';
import { AccentStyle, AppendToLabel } from './toolButton.js';

const { classes, tags, glyphs, sectionMenu, sections } = inspector;
const SECTION_TEXT = 'workspaceInspector.section';
const SEPARATOR_ENTRY = '-';
const SELECT_ROW = 'select';
const TEXT_ROW = 'text';
const Transfers = Object.freeze({
    export: ExportSection,
    import: ImportSection,
});

function sectionText(key, tokens)
{
    return StudioText(`${SECTION_TEXT}.${key}`, tokens);
}

function focusKey(sectionId, name)
{
    return [sectionId, name].join(tools.focusKeys.separator);
}

// A leading control (+ Add) takes Tab and Enter, and keeps its place for the focus across redraws.
function operableLead(node, sectionId)
{
    MarkFocusKey(node, focusKey(sectionId, tools.focusKeys.add));
    return MakeKeyboardOperable(node);
}

function titleOf(sectionId)
{
    return SectionName(sectionId);
}

function transferActions(sectionId, card)
{
    return tools.transfer.entries.map((entry) => (
        {
            icon: entry.glyph,
            label: sectionText(entry.labelKey),
            tip: sectionText(entry.tipKey),
            run: () => Transfers[entry.action](sectionId, card),
        }
    ));
}

function cardActions(sectionId, card)
{
    const memory = MemoryFor(sectionId, card);
    return [
        {
            icon: glyphs.undo,
            label: sectionText('undo'),
            tip: sectionText('undoTip', {
                name: titleOf(sectionId),
                count: memory.history.length,
            }),
            unavailable: UndoBlocker(sectionId, card),
            run: () => UndoSection(sectionId, card),
        },
        {
            icon: glyphs.apply,
            label: sectionText('apply'),
            tip: sectionText('applyTip', { name: titleOf(sectionId) }),
            unavailable: ApplyBlocker(sectionId, card),
            run: () => ApplySection(sectionId, card),
        },
        {
            icon: glyphs.backToApplied,
            label: sectionText('backToApplied'),
            tip: sectionText('backTip'),
            unavailable: BackBlocker(sectionId, card),
            run: () => BackToApplied(sectionId, card),
        },
        ...(CardHasUnsavedFile(card)
            ? [
                {
                    icon: glyphs.apply,
                    label: sectionText('saveCard'),
                    tip: sectionText('saveCardTip'),
                    run: SaveCardToFile,
                },
            ]
            : []),
    ];
}

// An item's menu steps Studio's history back; a card section keeps its own history.
function itemActions(sectionId)
{
    return [
        {
            icon: glyphs.undo,
            label: sectionText('undo'),
            tip: sectionText('undoTip', {
                name: titleOf(sectionId),
                count: '',
            }),
            run: UndoLast,
        },
        SEPARATOR_ENTRY,
    ];
}

function historyItems(sectionId, card)
{
    if (!card)
    {
        return itemActions(sectionId);
    }
    if (!sectionMenu.withTools.includes(sectionId))
    {
        return [];
    }
    return [
        ...transferActions(sectionId, card),
        SEPARATOR_ENTRY,
        ...cardActions(sectionId, card),
        SEPARATOR_ENTRY,
    ];
}

// A Studio section lives inside Properties, so it tears off; a card section is a pane to dock.
function dockItems(sectionId)
{
    return IsStudioSection(sectionId)
        ? TearOffItems({
            host: inspector.studioSections.hostId,
            name: SectionName(sectionId),
        })
        : DockMenuItems(sectionId);
}

function moreItems(sectionId, card)
{
    return [
        { head: titleOf(sectionId) },
        ...historyItems(sectionId, card),
        ...dockItems(sectionId),
    ];
}

function moreButton(sectionId, card)
{
    const more = MenuButton(classes.sectionMore);
    more.title = sectionText(
        card
            ? tools.transfer.moreTip.card
            : tools.transfer.moreTip.item,
        { name: titleOf(sectionId) },
    );
    BindMenu(more, () => moreItems(sectionId, card), true);
    MarkFocusKey(more, focusKey(sectionId, tools.focusKeys.more));
    return AccentStyle(more);
}

async function editSettings(sectionId)
{
    const choices = sections[sectionId].columnChoices;
    const values = SectionSettings(sectionId);
    const result = await FormModal({
        title: sectionText('settingsTitle', { name: titleOf(sectionId) }),
        text: sectionText('settingsNote'),
        confirm: sectionText('save'),
        rows: [
            {
                key: 'columns',
                label: sectionText('columns'),
                type: SELECT_ROW,
                options: choices,
                value: values.columns,
            },
            {
                key: 'labelWidth',
                label: sectionText('labelWidth'),
                type: TEXT_ROW,
                value: values.labelWidth,
            },
        ],
    });
    if (!result)
    {
        return;
    }
    SetSectionSettings(sectionId, result);
    WorkspaceToast(sectionText('settingsSaved', { name: titleOf(sectionId) }), null);
}

function pencilButton(sectionId, card)
{
    const pencil = El(tags.button, classes.sectionPencil, glyphs.pencil);
    pencil.title = sectionText('pencilTip', { name: titleOf(sectionId) });
    const onLayout = sections[sectionId]
        ? () => editSettings(sectionId)
        : null;
    pencil.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        TogglePartsMenu(pencil, sectionId, card, onLayout);
    });
    MarkFocusKey(pencil, focusKey(sectionId, tools.focusKeys.pencil));
    return AccentStyle(pencil);
}

function codeButton(sectionId, card)
{
    const button = El(tags.button, classes.sectionCode, glyphs.code);
    button.title = sectionText('codeTip', { name: titleOf(sectionId) });
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        PressFor(button);
        OpenSectionInCode(sectionId, card);
    });
    return AccentStyle(button);
}

/** An item section's label chrome: the free space, the leading nodes, then ⋮ (Undo and dock). */
export function DecorateItemLabel(label, sectionId, leading = [])
{
    AppendToLabel(
        label,
        El(tags.span, classes.grow),
        ...leading.map((node) => operableLead(node, sectionId)),
        moreButton(sectionId, null),
    );
}

/**
 * Adds the section's chrome to its label: the free space, the leading nodes (+ Add), then the
 * tools, the code button, the pencil and ⋮ for the sections that have them.
 */
export function DecorateSectionLabel(label, sectionId, card, leading = [])
{
    const chrome = [
        El(tags.span, classes.grow),
        ...leading.map((node) => operableLead(node, sectionId)),
    ];
    if (card && sectionMenu.withTools.includes(sectionId))
    {
        chrome.push(SectionTools(sectionId, card));
    }
    if (card && sectionMenu.withCode.includes(sectionId))
    {
        chrome.push(codeButton(sectionId, card));
    }
    if (sectionMenu.withPencil.includes(sectionId))
    {
        chrome.push(pencilButton(sectionId, card));
    }
    if (card && sectionMenu.withMore.includes(sectionId))
    {
        chrome.push(moreButton(sectionId, card));
    }
    AppendToLabel(label, ...chrome);
}
