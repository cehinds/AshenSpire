import config from './inspectorDesigner.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import resets from '../../fieldMenuData.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { registries } from '../../studioCore.js';
import { FieldDiffers, ResetField } from '../../fieldReset.js';
import { MutateSelectedCard } from '../../cardEdit.js';
import { El } from '../kit/el.js';
import { ActionButton } from './designerActions.js';
import { WorkspaceToast } from '../kit/toast.js';
import { Input } from '../authorControls.js';
import { WithCardSelected } from './cardFieldEdits.js';
import { OpenSectionInCode } from './sectionCode.js';
import { ContributionText } from './fieldContribution.js';
import { CommitValue } from './inspectorUi.js';
import { ActiveDesigner } from './designerPanel.js';
import { BindNumericKeys } from './inlineNumberStepper.js';

const { classes, words } = config;

function validNumber(row, value)
{
    return Number.isFinite(value) && value >= row.range.min && value <= row.range.max
        && (!row.range.whole || Number.isInteger(value));
}

function fieldMenu(card, row, snapshot)
{
    const actions = [];
    const spec = resets.resets[inspector.basics.resetIds[row.id]];
    const original = registries.cards.get(card.id);
    if (!row.locked && original && spec && FieldDiffers(card, original, spec))
    {
        actions.push({
            label: words.resetValue,
            run: () => WithCardSelected(card.id, () =>
                MutateSelectedCard(def => ResetField(def, original, spec))),
        });
    }
    if (row.weight && snapshot?.scored)
    {
        actions.push({
            label: words.explain,
            run: () => WorkspaceToast(ContributionText(row, snapshot, row.weight.text), null),
        });
    }
    const designer = ActiveDesigner();
    if (designer?.has(row.id))
    {
        actions.push({
            label: row.display.favorite ? words.unpin : words.pin,
            run: () => designer.pin(row.id),
        });
        actions.push({ label: words.edit, run: () => designer.edit(row.id) });
    }
    return actions;
}

/**
 * Adds a keyboard-accessible menu and the same actions on right-click.
 * @param {HTMLElement} cell Value container.
 * @param {object} card Current card.
 * @param {object} row Field descriptor.
 * @param {object} snapshot Current score breakdown.
 * @param {HTMLElement} key Adjacent label.
 * @returns {HTMLButtonElement} Menu trigger.
 */
export function PropertyActions(
    cell,
    card,
    row,
    snapshot,
    key,
)
{
    const options = {
        apply: (field, value) => CommitValue(card, field, value),
        extra: () => fieldMenu(card, row, snapshot),
        code: () => OpenSectionInCode(inspector.ids.basics, card),
    };
    return ActionButton(
        cell,
        row,
        options,
        key,
    );
}

/** Keeps range previews local and commits once through the normal undoable field setter. */
export function NumberControl(card, row)
{
    const root = El(DomTag.Span, classes.number);
    const range = row.display.control === config.range;
    const control = Input(row.value, row.display.control);
    control.min = row.range.min;
    control.max = row.range.max;
    control.step = config.form.step;
    control.value = row.value;
    control.disabled = row.locked;
    control.setAttribute(DomAttr.ariaLabel, row.label);
    const value = El(DomTag.Span, classes.tag, row.text);
    if (!control.disabled)
    {
        BindNumericKeys(
            control,
            row,
            next => CommitValue(
                card,
                row,
                next,
            ),
        );
    }
    control.addEventListener(DomEvent.Input, () => value.textContent = control.value);
    control.addEventListener(DomEvent.Change, () =>
    {
        const number = Number(control.value);
        if (!control.value || !validNumber(row, number))
        {
            control.value = row.value;
            value.textContent = row.text;
            WorkspaceToast(words.invalidValue, null);
            return;
        }
        CommitValue(card, row, number);
    });
    root.append(control);
    if (range)
    {
        root.append(value);
    }
    return root;
}
