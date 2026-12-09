// The Undo and Apply tools of a card section's label. They show while the section has changes
// since it was applied, say "Undone" or "Applied" for a moment after a click, then hide again.
// A section keeps its own history (sectionMemory.js); the ⋮ menu has the same actions.
import inspector from '../config/inspector.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { CardCanSave } from '../../cardSaveButton.js';
import { MutateSelectedCard } from '../../cardEdit.js';
import { HistoryRevision } from '../../history.js';
import { StudioUi } from '../../studioState.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { WithCardSelected } from './cardFieldEdits.js';
import { FlashAction, FlashMark, FlashOf, StartFlash } from './sectionFlash.js';
import {
    BackToSaved,
    ChangedKeys,
    KeepSection,
    SectionChanged,
    StepBack,
    TrackSection,
} from './sectionMemory.js';
import { SectionName } from './sectionName.js';
import { WriteSlice } from './sectionSliceEdit.js';
import { AccentStyle, ToolButton } from './toolButton.js';

const { classes, glyphs } = inspector;
const SECTION_TEXT = 'workspaceInspector.section';

function words(key, tokens)
{
    return StudioText(`${SECTION_TEXT}.${key}`, tokens);
}

/** The section's memory for the card, as of Studio's history now. */
export function MemoryFor(sectionId, card)
{
    return TrackSection(sectionId, card, HistoryRevision());
}

function nameOf(sectionId)
{
    return SectionName(sectionId);
}

/** What stops Undo for the section, as a sentence; null when it can step back. */
export function UndoBlocker(sectionId, card)
{
    return SectionChanged(MemoryFor(sectionId, card))
        ? null
        : words('undoNothing', { name: nameOf(sectionId) });
}

/** What stops Apply for the section, as a sentence; null when it has changes to keep. */
export function ApplyBlocker(sectionId, card)
{
    return SectionChanged(MemoryFor(sectionId, card))
        ? null
        : words('applyNothing', { name: nameOf(sectionId) });
}

/** What stops Back to applied, as a sentence; null when there is something to drop. */
export function BackBlocker(sectionId, card)
{
    return SectionChanged(MemoryFor(sectionId, card))
        ? null
        : words('backNothing', { name: nameOf(sectionId) });
}

/** Steps the section back one change; a toast says so. */
export function UndoSection(sectionId, card)
{
    const previous = StepBack(MemoryFor(sectionId, card));
    if (previous === null)
    {
        WorkspaceToast(`${words('undo')}: ${UndoBlocker(sectionId, card)}`, null);
        return;
    }
    WriteSlice(sectionId, card.id, previous);
    StartFlash(sectionId, card.id, FlashAction.Undo);
    WorkspaceToast(words('undoneToast', { name: nameOf(sectionId) }), null);
}

function syncTriggersCardText(card)
{
    if (!card?.id)
    {
        return;
    }
    WithCardSelected(
        card.id,
        () => MutateSelectedCard((def) =>
        {
            def._autoText = true;
        }, { autoName: false, autoText: true }),
    );
}

/** Keeps the section's state as applied; a toast says how many keys changed. */
export function ApplySection(sectionId, card)
{
    const memory = MemoryFor(sectionId, card);
    if (!SectionChanged(memory))
    {
        WorkspaceToast(`${words('apply')}: ${ApplyBlocker(sectionId, card)}`, null);
        return;
    }
    const count = ChangedKeys(memory).length;
    if (sectionId === inspector.ids.triggers)
    {
        syncTriggersCardText(card);
    }
    KeepSection(MemoryFor(sectionId, card));
    StartFlash(sectionId, card.id, FlashAction.Apply);
    WorkspaceToast(
        words('appliedToast', {
            name: nameOf(sectionId),
            card: card.name,
            count,
        }),
        null,
    );
}

/** Drops every change since the last Apply. */
export function BackToApplied(sectionId, card)
{
    const saved = BackToSaved(MemoryFor(sectionId, card));
    WriteSlice(sectionId, card.id, saved);
    WorkspaceToast(words('backedToast', { name: nameOf(sectionId) }), null);
}

/** Writes the whole card to its JSON file, as the card's Save does. */
export function SaveCardToFile()
{
    StudioUi.cardSaveButtonUi?.run();
}

/** True while the card has a JSON file the game does not hold yet. */
export function CardHasUnsavedFile(card)
{
    return CardCanSave(card.id);
}

function flashed(button, mark)
{
    button.classList.add(tools.flash.pressedClass);
    button.setAttribute(tools.flash.dataAttribute, mark);
    AccentStyle(button, true);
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
    if (options.flashing)
    {
        flashed(button, options.mark);
    }
    return button;
}

function undoButton(sectionId, card, flashing)
{
    const memory = MemoryFor(sectionId, card);
    return toolButton({
        icon: glyphs.undo,
        word: flashing
            ? words('undone')
            : words('undo'),
        tip: words('undoTip', {
            name: nameOf(sectionId),
            count: memory.history.length,
        }),
        extraClass: '',
        run: () => UndoSection(sectionId, card),
        flashing,
        mark: FlashMark(sectionId, card.id),
    });
}

function applyButton(sectionId, card, flashing)
{
    return toolButton({
        icon: glyphs.apply,
        word: flashing
            ? words('applied')
            : words('apply'),
        tip: words('applyTip', { name: nameOf(sectionId) }),
        extraClass: classes.toolSave,
        run: () => ApplySection(sectionId, card),
        flashing,
        mark: FlashMark(sectionId, card.id),
    });
}

/** The tools: Undo and Apply while the section has changes, and the button that flashes. */
export function SectionTools(sectionId, card)
{
    const holder = El(DomTag.Span, classes.sectionTools);
    const changed = SectionChanged(MemoryFor(sectionId, card));
    const flash = FlashOf(sectionId, card.id);
    if (changed || flash === FlashAction.Undo)
    {
        holder.append(undoButton(sectionId, card, flash === FlashAction.Undo));
    }
    if (changed || flash === FlashAction.Apply)
    {
        holder.append(applyButton(sectionId, card, flash === FlashAction.Apply));
    }
    return holder;
}
