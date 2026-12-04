// Card text (E5): the words the card face prints. Auto writes them from the effects; Custom keeps
// the designer's own template. Click the words to edit them, the mark to switch Auto.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { FaceTextFor } from '../../cardFaceBuild.js';
import { TextWarningLines } from '../../cardText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { FormModal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { IsAutoText, SetAutoText, SetCardText } from './cardFieldEdits.js';
import { ShownParts } from './inspectorState.js';
import { ToastWithUndo } from './inspectorUi.js';

const { classes, tags } = inspector;
const TEXT_KEY = 'workspaceInspector.text';
const BASICS_NO_CARD = 'workspaceInspector.basics.noCard';
const TEXTAREA_ROW = 'textarea';
const POINTER_CURSOR = 'pointer';
const TEXT_ROW_KEY = 'text';
const PART = Object.freeze({
    mode: 'mode',
    warnings: 'warnings',
});

function textWords(key)
{
    return StudioText(`${TEXT_KEY}.${key}`);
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

function switchAuto(card, auto)
{
    SetAutoText(card.id, !auto);
    if (auto)
    {
        WorkspaceToast(textWords('autoOff'), null);
        return;
    }
    ToastWithUndo(textWords('autoOn'));
}

function wordsSpan(card)
{
    const printed = FaceTextFor(card);
    const words = El(tags.span, '', printed || textWords('empty'));
    words.title = textWords('editTip');
    words.style.cursor = POINTER_CURSOR;
    words.addEventListener(DomEvent.Click, () => editText(card));
    return words;
}

function autoMark(card)
{
    const auto = IsAutoText(card);
    const mark = El(
        tags.span,
        classes.lineValue,
        auto
            ? textWords('auto')
            : textWords('custom'),
    );
    mark.title = auto
        ? textWords('autoTip')
        : textWords('customTip');
    mark.style.cursor = POINTER_CURSOR;
    mark.addEventListener(DomEvent.Click, () => switchAuto(card, auto));
    return mark;
}

function warningLine(sentence)
{
    const line = El(tags.div, inspector.text.warningClasses, sentence);
    line.style.color = inspector.text.warningColor;
    return line;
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
    const line = El(tags.div, classes.lineRow);
    line.append(wordsSpan(card));
    if (shown.includes(PART.mode))
    {
        line.append(autoMark(card));
    }
    rows.append(line);
    if (shown.includes(PART.warnings))
    {
        rows.append(...TextWarningLines(card).map(warningLine));
    }
}
