import { WeightEditor } from '../quickControls/weight.js';
import { WeightRows, UpdateWeights } from '../balance/weights.js';
import { ProfileStore } from '../balance/profiles.js';
import { state } from '../../studioState.js';
import { Button, Field, Feedback, Group, Input, Report, CanDiscard } from '../authorControls.js';
import { CustomModal, Modal } from '../kit/modal.js';
import { El } from '../kit/el.js';
import { ProfileHistory } from './profileModel.js';
import config from './documents.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };

const {
    words,
    classes,
    types,
    symbols,
    attributes,
} = config;

function weight(view, row)
{
    const input = Input(row.value, config.number);
    input.step = config.any;
    input.title = row.note || row.id;
    input.onchange = () =>
    {
        try
        {
            const next = UpdateWeights(view.history.value, [{
                id: row.id,
                value: input.valueAsNumber,
            }]);
            view.history.Update(draft => Object.assign(draft, next));
            Report(view.feedback, words.pendingProfile);
            updateActions(view);
        }
        catch (error)
        {
            input.value = row.value;
            Report(
                view.feedback,
                error.message,
                true,
            );
        }
        row.value = Number(input.value);
    };
    const field = El(types.div, author.classes.field);
    const label = El(types.span);
    label.textContent = row.label;
    input.setAttribute(attributes.label, row.label);
    field.append(label, WeightEditor(input, row));
    return field;
}

function updateActions(view)
{
    view.undo.disabled = !view.history.past.length;
    view.redo.disabled = !view.history.future.length;
}

function render(view)
{
    const needle = view.filter.value.trim().toLowerCase();
    const matches = WeightRows(view.history.value).filter(row =>
        [row.label, row.id].join(symbols.spacer).toLowerCase().includes(needle)
    );
    view.grid.replaceChildren(...matches.map(row => weight(view, row)));
    updateActions(view);
}

function save(view)
{
    try
    {
        const key = view.name.value.trim();
        if (key.toLowerCase() === words.applied.toLowerCase())
        {
            throw new Error(words.newProfile);
        }
        ProfileStore(localStorage).save(key, view.history.value);
        view.history.saved = view.history.value;
        Report(view.feedback, [words.savedProfile, key].join(words.dot));
        view.name.value = '';
    }
    catch (error)
    {
        Report(
            view.feedback,
            error.message,
            true,
        );
    }
}

function fill(box, scoring)
{
    const view = {
        history: new ProfileHistory(scoring),
        feedback: Feedback(),
        grid: El(types.div, classes.weightGrid),
        name: Input(''),
        filter: Input(''),
    };
    bind(view);
    box.append(
        Group(
            view.filter,
            view.undo,
            view.redo,
        ),
        view.grid,
        Field(words.newProfile, view.name),
    );
    render(view);
    return {
        read: () => null,
        feedback: view.feedback,
        actions: Button(
            words.saveCopy,
            () => save(view),
            author.classes.primary,
        ),
        canClose: () => CanDiscard(view, view.history.dirty),
        focus(button, cancel)
        {
            view.cancel = cancel;
            view.filter.focus();
        },
    };
}

let serial = 0;

/**
 * Open an isolated scoring branch. Only saving a named copy publishes it to the profile list.
 * @param {object} entry Signed weights and name.
 * @returns {Promise} Editor completion.
 */
export function OpenScoreProfile(entry)
{
    try
    {
        const scoring = UpdateWeights(state.scoring, entry.values);
        const index = ++serial;
        return CustomModal({
            documentKey: [words.profile, index].join(symbols.key),
            title: [entry.name, index].join(words.dot),
            text: words.fork,
            confirm: author.words.close,
            cancelLabel: '',
            fill: box => fill(box, scoring),
        });
    }
    catch (error)
    {
        return Modal({ title: entry.name, text: error.message });
    }
}

function bind(view)
{
    const step = undo =>
    {
        view.history.Step(undo);
        render(view);
        Report(
            view.feedback,
            view.history.dirty
                ? words.pendingProfile
                : '',
        );
    };
    view.undo = Button(author.words.undo, () => step(true));
    view.redo = Button(author.words.redo, () => step(false));
    view.filter.placeholder = words.match;
    view.filter.setAttribute(attributes.label, words.match);
    view.filter.oninput = () => render(view);
}
