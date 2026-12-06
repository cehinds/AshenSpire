// Tools > Refactor content modal: previews and applies a JSON refactor plan with Undo support.
import { StudioText } from '../studioText.js';
import { state, StudioUi } from './studioState.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { Notify } from './kit/text.js';
import { DomEvent } from './kit/dom.js';
import {
    PreviewRefactor,
    RefactorCards,
    RefactorEquipment,
} from './contentRefactorModel.js';
import config from './contentRefactor.json' with { type: 'json' };

const {
    defaultPlan,
    dom,
    empty,
    jsonIndent,
    rows,
    text,
    zero,
} = config;
const { buttonType, classes, dialogId, tags } = dom;

function makeNode(tag, className = empty, content = empty)
{
    const node = document.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (content)
    {
        node.textContent = content;
    }
    return node;
}

function parsePlan(raw)
{
    try
    {
        return { plan: JSON.parse(raw), error: null };
    }
    catch (error)
    {
        return { plan: null, error: error.message };
    }
}

function renderPreview(controls)
{
    const parsed = parsePlan(controls.textarea.value);
    if (parsed.error)
    {
        controls.summary.textContent = StudioText(text.invalidJson, { error: parsed.error });
        controls.applyButton.disabled = Boolean(parsed.error);
        return;
    }
    const preview = PreviewRefactor(state.cards, state.items, parsed.plan);
    const hasChanges = preview.totalChanged > zero;
    controls.summary.textContent = hasChanges
        ? StudioText(text.summary, preview)
        : StudioText(text.summaryEmpty);
    controls.applyButton.disabled = !hasChanges;
}

function runRefactor(controls, dialog)
{
    const parsed = parsePlan(controls.textarea.value);
    if (!parsed.plan)
    {
        return;
    }
    const preview = PreviewRefactor(state.cards, state.items, parsed.plan);
    if (preview.totalChanged === zero)
    {
        return;
    }
    PushHistory();
    const cardResult = RefactorCards(state.cards, parsed.plan);
    const itemResult = RefactorEquipment(state.items, parsed.plan);
    state.cards = cardResult.cards;
    state.items = itemResult.items;
    SaveDraft();
    SyncAllViews();
    Notify(text.applied, {
        changedCards: cardResult.changedCards,
        changedItems: itemResult.changedItems,
        effectsRemoved: cardResult.effectsRemoved + itemResult.effectsRemoved,
    });
    dialog.close();
}

function buildControls(dialog)
{
    const heading = makeNode(tags.heading, empty, StudioText(text.heading));
    const intro = makeNode(tags.paragraph, classes.intro, StudioText(text.intro));
    const field = makeNode(tags.div, classes.field);
    const label = makeNode(tags.label, empty, StudioText(text.planLabel));
    const textarea = makeNode(tags.textarea, classes.textarea);
    textarea.rows = rows;
    textarea.value = JSON.stringify(defaultPlan, null, jsonIndent);
    field.append(label, textarea);
    const summary = makeNode(tags.paragraph, classes.summary);
    const actions = makeNode(tags.div, classes.actions);
    const cancelButton = makeNode(tags.button, classes.button, StudioText(text.cancel));
    cancelButton.type = buttonType;
    const applyButton = makeNode(tags.button, classes.primary, StudioText(text.apply));
    applyButton.type = buttonType;
    actions.append(cancelButton, applyButton);
    dialog.append(heading, intro, field, summary, actions);
    return { textarea, summary, cancelButton, applyButton };
}

export function OpenContentRefactorDialog()
{
    const existing = document.getElementById(dialogId);
    existing?.remove();
    const dialog = makeNode(tags.dialog, classes.dialog);
    dialog.id = dialogId;
    const controls = buildControls(dialog);
    const refresh = () => renderPreview(controls);
    controls.textarea.addEventListener(DomEvent.Input, refresh);
    controls.cancelButton.addEventListener(DomEvent.Click, () => dialog.close());
    controls.applyButton.addEventListener(DomEvent.Click, () => runRefactor(controls, dialog));
    dialog.addEventListener(DomEvent.Close, () => dialog.remove());
    document.body.append(dialog);
    refresh();
    dialog.showModal();
}

export function Wire()
{
    StudioUi.contentRefactorUi = { open: OpenContentRefactorDialog };
}
