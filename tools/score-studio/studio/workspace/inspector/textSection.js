// Card text (E5): the words the card face prints. Auto writes them from the effects; Custom keeps
// the designer's own template. Click the words to edit them, the mark to switch Auto.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { FaceTextFor } from '../../cardFaceBuild.js';
import { TextWarningLines } from '../../cardText.js';
import { UndoLast } from '../../history.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { FormModal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { IsAutoText, SetAutoText, SetCardText } from './cardFieldEdits.js';
import { ShownParts } from './inspectorState.js';
import { MutedLine, ToastWithUndo } from './inspectorUi.js';

const { classes, tags } = inspector;
const { activateKeys, buttonRole, focusTabIndex } = inspector.text;
const TEXT_KEY = 'workspaceInspector.text';
const BASICS_NO_CARD = 'workspaceInspector.basics.noCard';
const UNDO_TEXT = 'workspaceInspector.section.undo';
const TEXTAREA_ROW = 'textarea';
const POINTER_CURSOR = 'pointer';
const ROLE_ATTRIBUTE = 'role';
const TEXT_ROW_KEY = 'text';
const PART = Object.freeze({
    mode: 'mode',
    warnings: 'warnings',
});

function textWords(key, tokens)
{
    return StudioText(`${TEXT_KEY}.${key}`, tokens);
}

// A span that acts as a button: focusable, and Enter or Space does what the click does.
function pressable(node, title, onPress)
{
    node.title = title;
    node.style.cursor = POINTER_CURSOR;
    node.tabIndex = focusTabIndex;
    node.setAttribute(ROLE_ATTRIBUTE, buttonRole);
    node.addEventListener(DomEvent.Click, onPress);
    node.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (!activateKeys.includes(event.key))
        {
            return;
        }
        event.preventDefault();
        onPress();
    });
    return node;
}

function toastWithAction(message, run)
{
    WorkspaceToast(message, {
        label: StudioText(UNDO_TEXT),
        run,
    });
}

async function editText(card)
{
    const result = await FormModal({
        title: textWords('editTitle'),
        confirm: textWords('apply'),
        rows: [
            {
                key: TEXT_ROW_KEY,
                label: textWords('editLabel'),
                type: TEXTAREA_ROW,
                value: card.textTemplate || '',
            },
        ],
    });
    if (!result)
    {
        return;
    }
    SetCardText(card.id, result[TEXT_ROW_KEY]);
    ToastWithUndo(textWords('autoOff'));
}

// Turning Auto on is one history step, so Undo steps it back and puts the switch back with it.
// Turning it off changes no card, so its Undo only turns the switch on again.
function switchAuto(card, auto)
{
    SetAutoText(card.id, !auto);
    if (auto)
    {
        toastWithAction(textWords('autoOff'), () => SetAutoText(card.id, true));
        return;
    }
    toastWithAction(textWords('autoOn'), () =>
    {
        UndoLast();
        SetAutoText(card.id, false);
    });
}

// Auto shows the words the face prints; Custom shows the template as typed.
function wordsSpan(card, auto, printed)
{
    const shown = auto
        ? printed
        : card.textTemplate;
    const words = El(tags.span, '', shown || textWords('empty'));
    return pressable(words, textWords('editTip'), () => editText(card));
}

function autoMark(card, auto)
{
    const mark = El(
        tags.span,
        classes.lineValue,
        auto
            ? textWords('auto')
            : textWords('custom'),
    );
    const tip = auto
        ? textWords('autoTip')
        : textWords('customTip');
    return pressable(mark, tip, () => switchAuto(card, auto));
}

function warningLine(sentence)
{
    const line = El(tags.div, inspector.text.warningClasses, sentence);
    line.style.color = inspector.text.warningColor;
    return line;
}

function facePrintLines(card, auto, printed)
{
    const differs = Boolean(printed) && printed !== card.textTemplate;
    return !auto && differs
        ? [MutedLine(textWords('facePrint', { text: printed }))]
        : [];
}

/** Fills the Card text section: the chrome on the label, the printed words under it. */
export function FillTextSection(rows, label, card)
{
    if (!card)
    {
        rows.append(El(tags.div, classes.empty, StudioText(BASICS_NO_CARD)));
        return;
    }
    DecorateSectionLabel(label, inspector.ids.text, card);
    const shown = ShownParts(inspector.ids.text);
    const auto = IsAutoText(card);
    const printed = FaceTextFor(card);
    const line = El(tags.div, classes.lineRow);
    line.append(wordsSpan(card, auto, printed));
    if (shown.includes(PART.mode))
    {
        line.append(autoMark(card, auto));
    }
    rows.append(line, ...facePrintLines(card, auto, printed));
    if (shown.includes(PART.warnings))
    {
        rows.append(...TextWarningLines(card).map(warningLine));
    }
}
