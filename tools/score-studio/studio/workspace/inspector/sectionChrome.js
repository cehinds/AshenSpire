// The chrome of a card section's label: its name, the free space, Undo and Apply while the card
// has unsaved edits, the pencil that edits how the section works, and ⋮ with the dock options.
// Undo steps Studio's history back; Apply saves the card to its JSON file.
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { StudioUi } from '../../studioState.js';
import { UndoLast } from '../../history.js';
import { CardCanSave } from '../../cardSaveButton.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { MenuButton } from '../kit/components.js';
import { FormModal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { DockMenuItems } from '../panels/panelsDockMenu.js';
import { TitleOf } from '../panels/panelsContext.js';
import { GetPanels } from '../panels/panelsStore.js';
import { SectionSettings, SetSectionSettings } from './inspectorState.js';

const { classes, tags, attributes, glyphs, sectionMenu, sections } = inspector;
const SECTION_TEXT = 'workspaceInspector.section';
const SEPARATOR_ENTRY = '-';
const SELECT_ROW = 'select';
const TEXT_ROW = 'text';

function sectionText(key, tokens)
{
    return StudioText(`${SECTION_TEXT}.${key}`, tokens);
}

function titleOf(sectionId)
{
    return TitleOf(GetPanels(), sectionId);
}

/** Puts nodes in the label, before the pin the dock menu's drag adds last. */
export function AppendToLabel(label, ...nodes)
{
    const pin = label.querySelector(inspector.selectors.pin);
    if (pin)
    {
        pin.before(...nodes);
        return;
    }
    label.append(...nodes);
}

/** A ghost button with an icon and a word; narrow panes keep only the icon. */
export function ToolButton(icon, word, extraClass)
{
    const button = El(tags.button, `${classes.toolButton} ${extraClass}`.trim());
    button.append(
        El(tags.span, classes.toolIcon, icon),
        El(tags.span, classes.toolWord, ` ${word}`),
    );
    button.setAttribute(attributes.ariaLabel, word);
    return button;
}

function applyCard()
{
    StudioUi.cardSaveButtonUi?.run();
}

function toolButton(options)
{
    const button = ToolButton(options.icon, options.word, options.extraClass);
    button.title = options.tip;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        options.run();
    });
    return button;
}

/** Undo and Apply, shown while the card differs from its saved JSON. */
export function SectionTools(card)
{
    const tools = El(tags.span, classes.sectionTools);
    if (!CardCanSave(card.id))
    {
        return tools;
    }
    tools.append(
        toolButton({
            icon: glyphs.undo,
            word: sectionText('undo'),
            tip: sectionText('undoTip'),
            extraClass: '',
            run: UndoLast,
        }),
        toolButton({
            icon: glyphs.apply,
            word: sectionText('apply'),
            tip: sectionText('applyTip'),
            extraClass: classes.toolSave,
            run: applyCard,
        }),
    );
    return tools;
}

function applyMenuItem(card)
{
    const saveable = CardCanSave(card.id);
    return {
        icon: glyphs.apply,
        label: sectionText('apply'),
        tip: sectionText('applyTip'),
        run: saveable
            ? applyCard
            : () => WorkspaceToast(sectionText('applyTip'), null),
    };
}

// Only a card has a JSON file to apply to; an item's menu has no Apply.
function moreItems(sectionId, card)
{
    return [
        { head: titleOf(sectionId) },
        {
            icon: glyphs.undo,
            label: sectionText('undo'),
            tip: sectionText('undoTip'),
            run: UndoLast,
        },
        ...(card
            ? [applyMenuItem(card)]
            : []),
        SEPARATOR_ENTRY,
        ...DockMenuItems(sectionId),
    ];
}

function moreButton(sectionId, card)
{
    const more = MenuButton(classes.sectionMore);
    more.title = sectionText('moreTip', { name: titleOf(sectionId) });
    BindMenu(more, () => moreItems(sectionId, card), true);
    return more;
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

function pencilButton(sectionId)
{
    const pencil = El(tags.button, classes.sectionPencil, glyphs.pencil);
    pencil.title = sectionText('pencilTip', { name: titleOf(sectionId) });
    if (!sections[sectionId])
    {
        pencil.disabled = true;
        pencil.title = `${pencil.title} · ${StudioText(kit.textKeys.notWired)}`;
        return pencil;
    }
    pencil.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        editSettings(sectionId);
    });
    return pencil;
}

// Drawn where the mockup draws it; Studio has no code editor, so it is disabled.
function codeButton(sectionId)
{
    const button = El(tags.button, classes.sectionCode, glyphs.code);
    const name = sectionText('codeTip', { name: titleOf(sectionId) });
    button.disabled = true;
    button.title = `${name} · ${StudioText(kit.textKeys.notWired)}`;
    return button;
}

/** An item section's label chrome: the free space, the leading nodes, then ⋮ (Undo and dock). */
export function DecorateItemLabel(label, sectionId, leading = [])
{
    AppendToLabel(
        label,
        El(tags.span, classes.grow),
        ...leading,
        moreButton(sectionId, null),
    );
}

/**
 * Adds the section's chrome to its label: the free space, the leading nodes (+ Add), then the
 * tools, the code button, the pencil and ⋮ for the sections that have them.
 */
export function DecorateSectionLabel(label, sectionId, card, leading = [])
{
    const chrome = [El(tags.span, classes.grow), ...leading];
    if (card && sectionMenu.withTools.includes(sectionId))
    {
        chrome.push(SectionTools(card));
    }
    if (card && sectionMenu.withCode.includes(sectionId))
    {
        chrome.push(codeButton(sectionId));
    }
    if (sectionMenu.withPencil.includes(sectionId))
    {
        chrome.push(pencilButton(sectionId));
    }
    if (card && sectionMenu.withTools.includes(sectionId))
    {
        chrome.push(moreButton(sectionId, card));
    }
    AppendToLabel(label, ...chrome);
}
