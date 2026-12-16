// The preview works on copies. Commit through the existing setters in one history step.
import config from './propertyBar.json' with { type: 'json' };
import gallery from '../config/galleryConfig.js';
import { state } from '../../studioState.js';
import { SelectionOf } from '../../gallerySelection.js';
import { ShownFormFieldIds } from '../../cardCategoryForm.js';
import { PushHistory } from '../../history.js';
import { SaveDraft } from '../../draft.js';
import { SyncAllViews } from '../../views.js';
import { ItemFieldEdits, itemEditor } from '../../itemEdits.js';
import { cardEditor } from '../../cardEdit.js';
import { SyncAutoNames } from '../../naming.js';
import { DomTag, DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { CustomModal } from '../kit/modal.js';
import { Field, Feedback, Report, Select } from '../authorControls.js';
import { SetDraftField } from './cardFieldEdits.js';
import { BasicsRows } from './cardViewModel.js';
import { ItemBasicsRows } from './itemViewModel.js';
import { ToastWithUndo } from './inspectorUi.js';
import { CardScoreSnapshot } from './fieldContribution.js';

const {
    words,
    classes,
    space,
    separator,
} = config;
const { kinds } = gallery;

function selected(kind)
{
    const ids = new Set(SelectionOf(kind).selectedIds());
    return kind === kinds.card
        ? state.cards.filter(card => ids.has(card.id))
        : state.items.filter(item => ids.has(item.key));
}

/**
 * Read the editable subset of Inspector fields.
 * @param {string} kind Gallery type.
 * @param {object} source Live or preview object.
 * @returns {object[]} Enabled fields and choices used by both bulk editors.
 */
export function BatchProperties(kind, source)
{
    if (kind === kinds.card)
    {
        return BasicsRows(source, ShownFormFieldIds(source, config.cardFields))
            .filter(row => !row.locked);
    }
    return ItemBasicsRows(source)
        .filter(row =>
            config.itemFields.includes(row.id) && ItemFieldEdits[row.id]?.canEdit(source)
        );
}

function sharedChoices(row, all)
{
    const fields = all.map(group => group.find(field => field.id === row.id));
    const choices = row.choices.filter(choice =>
        !choice.disabled
        && fields.every(field =>
            field?.choices.some(option => !option.disabled && option.value === choice.value)
        )
    );
    return {
        ...row,
        fields,
        choices,
    };
}

function cardDifference(source, next)
{
    const before = CardScoreSnapshot(source).scored.cp;
    const after = CardScoreSnapshot(next).scored.cp;
    return separator + [
        words.score,
        before,
        words.delta,
        after,
    ].join(space);
}

/**
 * Calculate the per-record changes without touching the selected objects.
 * @param {object} view Kind and original records in preview order.
 * @param {object} field A shared field and the source rows for it.
 * @param {object} choice The shared value and label.
 * @returns {object[]} Changed records only.
 */
export function PreviewBatch(
    view,
    field,
    choice,
)
{
    return view.sources.flatMap((source, index) =>
    {
        const current = field.fields[index];
        if (String(current.value) === String(choice.value))
        {
            return [];
        }
        const next = structuredClone(source);
        const description = [
            current.text,
            words.delta,
            choice.label,
        ].join(space);
        let line = [source.name, description].join(separator);
        if (view.kind === kinds.card)
        {
            SetDraftField(
                next,
                field.id,
                choice.value,
            );
            line += cardDifference(source, next);
        }
        else
        {
            ItemFieldEdits[field.id].apply(next, choice.value);
        }
        return [{
            source,
            next,
            line,
        }];
    });
}

function showChanges(view)
{
    const {
        choice,
        field,
        listing,
        feedback,
        confirm,
    } = view;
    view.changes = PreviewBatch(
        view,
        field,
        field.choices[choice.selectedIndex],
    );
    listing.replaceChildren(...view.changes.map(change =>
        El(
            DomTag.Div,
            '',
            change.line,
        )
    ));
    confirm.disabled = !view.changes.length;
    const message = confirm.disabled
        ? words.unchanged
        : [words.apply, view.changes.length].join(separator);
    Report(feedback, message);
}

function selectField(view)
{
    const field = view.fields[view.property.selectedIndex];
    const choice = Select(field.choices);
    view.field = field;
    view.choice = choice;
    view.picker.replaceChildren(Field(words.value, choice));
    choice.addEventListener(DomEvent.Change, () => showChanges(view));
    showChanges(view);
}

function commitChange({ source, next }, cards)
{
    if (cards)
    {
        cardEditor.afterEdit(
            next,
            JSON.stringify(source),
            { autoName: false },
        );
    }
    else
    {
        itemEditor.afterEdit(next);
    }
    for (const key of Object.keys(source))
    {
        if (!Object.hasOwn(next, key))
        {
            delete source[key];
        }
    }
    Object.assign(source, next);
}

function applyBatch(view)
{
    if (!view.changes.length || view.version !== JSON.stringify(selected(view.kind)))
    {
        Report(
            view.feedback,
            words.stale,
            true,
        );
        return false;
    }
    const summary = [
        words.updated,
        view.changes.length,
        config.kindNames[view.kind],
    ].join(space);
    CommitBatch(
        view.changes,
        summary,
        view.kind,
    );
    return true;
}

/**
 * Commit one validated set of row drafts as one undoable history entry.
 * @param {object[]} changes Previewed changes with source and next objects.
 * @param {string} summary Feedback shown with Undo.
 * @param {string} kind Default for homogeneous changes.
 */
export function CommitBatch(
    changes,
    summary,
    kind,
)
{
    const cards = changes.some(change => (change.kind ?? kind) === kinds.card);
    PushHistory();
    changes.forEach(change => commitChange(change, (change.kind ?? kind) === kinds.card));
    if (cards)
    {
        SyncAutoNames({ render: false });
    }
    SyncAllViews();
    SaveDraft({ autoName: cards });
    ToastWithUndo(summary);
}

function fill(box, view)
{
    view.property = Select(view.fields.map(field => ({ label: field.label, value: field.id })));
    view.picker = El(DomTag.Div, classes.common);
    view.listing = El(DomTag.Div, classes.preview);
    view.feedback = Feedback();
    view.listing.tabIndex = config.tabIndex;
    box.append(
        Field(words.choose, view.property),
        view.picker,
        El(
            DomTag.Strong,
            classes.label,
            words.impact,
        ),
        view.listing,
    );
    view.property.addEventListener(DomEvent.Change, () => selectField(view));
    return {
        read: () => true,
        canClose: answer => !answer || applyBatch(view),
        feedback: view.feedback,
        focus(confirm)
        {
            view.confirm = confirm;
            selectField(view);
            view.property.focus();
        },
    };
}

/**
 * The toolbar and context menu use the same selection count and eligibility.
 * @param {string} kind Type of selected records.
 * @returns {string} Empty if a batch is unavailable.
 */
export function BatchLabel(kind)
{
    if (!Object.hasOwn(config.kindNames, kind))
    {
        return '';
    }
    const count = SelectionOf(kind).count();
    return count < config.small
        ? ''
        : [
            words.batch,
            count,
            config.kindNames[kind],
        ].join(space);
}

/**
 * Review a group of cards or equipment with a common editable property.
 * @param {string} kind Type of selected records.
 * @returns {Promise | undefined} Resolves when the dialog is dismissed.
 */
export function EditSelection(kind)
{
    const title = BatchLabel(kind);
    if (!title)
    {
        return;
    }
    const sources = selected(kind);
    const all = sources.map(source => BatchProperties(kind, source));
    const fields = (all[0] ?? []).map(row => sharedChoices(row, all))
        .filter(row => row.choices.length);
    if (!fields.length)
    {
        return CustomModal({
            title,
            text: words.noShared,
            fill: () => ({ read: () => true }),
        });
    }
    const view = {
        kind,
        fields,
        sources,
        version: JSON.stringify(sources),
    };
    return CustomModal({
        title,
        text: words.review,
        confirm: words.apply,
        fill: box => fill(box, view),
    });
}
