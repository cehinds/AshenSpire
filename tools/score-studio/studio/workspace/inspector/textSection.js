// Card text (E5): inline editable textarea for the card's text template. Auto writes it from
// the effects; typing directly switches to Custom and prints the edited words live on the face.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { FaceTextFor } from '../../cardFaceBuild.js';
import { TextWarningLines } from '../../cardText.js';
import { CreateEditBurst } from '../../cardEdit.js';
import { TextFromEffects } from '../../effectText.js';
import { UndoLast } from '../../history.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { AutosizeTextarea } from '../kit/autosize.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { IsAutoText, SetAutoText, SetCardText } from './cardFieldEdits.js';
import { ShownParts } from './inspectorState.js';
import { MutedLine } from './inspectorUi.js';
import { BuildLinkedLine } from './cardTextLinksView.js';

const { classes, text: TEXT_CFG } = inspector;
const {
    flags: FLAGS,
    inlineClasses: TEXT_CLASSES,
    inlineEditor: EDITOR_CFG,
    keys: TEXT_KEYS,
    noCardKey: BASICS_NO_CARD,
    parts: PART,
    textKeyPrefix: TEXT_KEY,
    undoKey: UNDO_KEY,
    warningClasses: WARNING_CLASSES,
    warningColor: WARNING_COLOR,
} = TEXT_CFG;

const textBurst = CreateEditBurst();
let focusRestore = null;

function textWords(key, tokens)
{
    return StudioText(`${TEXT_KEY}${EDITOR_CFG.dot}${key}`, tokens);
}

function toastWithAction(message, run)
{
    WorkspaceToast(message, {
        label: StudioText(UNDO_KEY),
        run,
    });
}

// Turning Auto on is one history step, so Undo steps it back and puts the switch back with it.
// Turning it off changes no card, so its Undo only turns the switch on again.
function switchAuto(card, auto)
{
    focusRestore = null;
    SetAutoText(card.id, !auto);
    if (auto)
    {
        toastWithAction(textWords(TEXT_KEYS.autoOff), () => SetAutoText(card.id, FLAGS.yes));
        return;
    }
    toastWithAction(textWords(TEXT_KEYS.autoOn), () =>
    {
        UndoLast();
        SetAutoText(card.id, FLAGS.no);
    });
}

// A checkbox beside the text box, so the Auto/Custom switch takes no row of its own.
function modeCheckbox(card, auto)
{
    const label = El(DomTag.Label, TEXT_CLASSES.modeCheck);
    const box = El(DomTag.Input);
    box.type = EDITOR_CFG.checkboxType;
    box.checked = !auto;
    label.title = auto
        ? textWords(TEXT_KEYS.autoTip)
        : textWords(TEXT_KEYS.customTip);
    box.addEventListener(DomEvent.Change, () => switchAuto(card, auto));
    label.append(box, El(DomTag.Span, '', textWords(TEXT_KEYS.custom)));
    return label;
}

function warningLine(sentence)
{
    const line = El(DomTag.Div, WARNING_CLASSES, sentence);
    line.style.color = WARNING_COLOR;
    return line;
}

function facePrintLines(card, auto, printed)
{
    const differs = Boolean(printed) && printed !== card.textTemplate;
    return !auto && differs
        ? [MutedLine(textWords(TEXT_KEYS.facePrint, { text: printed }))]
        : [];
}

// What the box shows: Auto prints the face's words, Custom keeps the template as typed.
function shownText(card, auto, printed)
{
    return auto
        ? (printed || card.textTemplate || EDITOR_CFG.empty)
        : (card.textTemplate || EDITOR_CFG.empty);
}

function buildTextArea(card, auto, printed)
{
    const area = El(EDITOR_CFG.textareaTag, TEXT_CLASSES.area);
    area.rows = EDITOR_CFG.minRows;
    area.spellcheck = FLAGS.yes;
    area.value = shownText(card, auto, printed);
    area.placeholder = TextFromEffects(card) || textWords(TEXT_KEYS.empty);
    area.title = textWords(TEXT_KEYS.editTip);
    area.setAttribute(EDITOR_CFG.ariaLabelAttr, textWords(TEXT_KEYS.editLabel));
    AutosizeTextarea(area, {
        minRows: EDITOR_CFG.minRows,
        maxRows: EDITOR_CFG.maxRows,
    });
    area.addEventListener(DomEvent.Input, () =>
    {
        textBurst.begin();
        focusRestore = {
            cardId: card.id,
            start: area.selectionStart,
            end: area.selectionEnd,
        };
        SetCardText(card.id, area.value, { recordHistory: FLAGS.no });
    });
    area.addEventListener(DomEvent.Blur, () =>
    {
        textBurst.end();
        if (focusRestore?.cardId === card.id)
        {
            focusRestore = null;
        }
    });
    if (focusRestore?.cardId === card.id)
    {
        const { start, end } = focusRestore;
        requestAnimationFrame(() =>
        {
            if (area.isConnected)
            {
                area.focus({ preventScroll: FLAGS.yes });
                area.setSelectionRange(start, end);
            }
        });
    }
    return area;
}

/** Fills the Card text section with a live inline editor and Auto/Custom mode switch. */
export function FillTextSection(rows, label, card)
{
    if (!card)
    {
        rows.append(El(DomTag.Div, classes.empty, StudioText(BASICS_NO_CARD)));
        return;
    }
    DecorateSectionLabel(label, inspector.ids.text, card);
    const shown = ShownParts(inspector.ids.text);
    const auto = IsAutoText(card);
    const printed = FaceTextFor(card);

    const box = El(DomTag.Div, TEXT_CLASSES.box);
    box.append(buildTextArea(card, auto, printed));
    if (shown.includes(PART.mode))
    {
        box.append(modeCheckbox(card, auto));
    }
    rows.append(
        box,
        BuildLinkedLine(shownText(card, auto, printed)),
        ...facePrintLines(card, auto, printed),
    );
    if (shown.includes(PART.warnings))
    {
        rows.append(...TextWarningLines(card).map(warningLine));
    }
}
