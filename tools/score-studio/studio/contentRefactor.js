// Tools > Refactor content modal: previews and applies a JSON refactor plan with Undo support.
import { StudioText } from '../studioText.js';
import { state, StudioUi } from './studioState.js';
import { studioCardOverrides } from './studioCore.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { Notify } from './kit/text.js';
import {
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
} from './kit/dom.js';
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
const {
    classes,
    dialogId,
    headingId,
    textareaId,
} = dom;

function isPlainObject(value)
{
    return Boolean(value) && typeof value === typeof config && !Array.isArray(value);
}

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

function isValidPlanShape(plan)
{
    if (!isPlainObject(plan))
    {
        return false;
    }
    if (plan.renameAttributes !== undefined && !isPlainObject(plan.renameAttributes))
    {
        return false;
    }
    if (plan.renameStatuses !== undefined && !isPlainObject(plan.renameStatuses))
    {
        return false;
    }
    if (plan.removeOps !== undefined && !Array.isArray(plan.removeOps))
    {
        return false;
    }
    if (plan.removeTags !== undefined && !Array.isArray(plan.removeTags))
    {
        return false;
    }
    return true;
}

function parsePlan(raw)
{
    try
    {
        const parsed = JSON.parse(raw);
        if (!isValidPlanShape(parsed))
        {
            return { plan: null, error: StudioText(text.invalidPlan) };
        }
        return { plan: parsed, error: null };
    }
    catch (error)
    {
        return { plan: null, error: error.message };
    }
}

function markEditedEntries(list, indices)
{
    for (const index of indices)
    {
        if (list[index])
        {
            list[index]._edited = true;
        }
    }
}

function renderPreview(controls)
{
    const parsed = parsePlan(controls.textarea.value);
    if (parsed.error)
    {
        controls.summary.textContent = StudioText(text.invalidJson, { error: parsed.error });
        controls.applyButton.disabled = true;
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
    const cardResult = RefactorCards(state.cards, parsed.plan);
    const itemResult = RefactorEquipment(state.items, parsed.plan);
    if (cardResult.changedCards + itemResult.changedItems === zero)
    {
        return;
    }
    PushHistory();
    markEditedEntries(cardResult.cards, cardResult.changedIndices);
    markEditedEntries(itemResult.items, itemResult.changedIndices);
    state.cards = cardResult.cards;
    state.items = itemResult.items;
    studioCardOverrides.clear();
    SaveDraft();
    SyncAllViews();
    StudioUi.cardSaveButtonUi?.refresh?.();
    Notify(text.applied, {
        changedCards: cardResult.changedCards,
        changedItems: itemResult.changedItems,
        effectsRemoved: cardResult.effectsRemoved + itemResult.effectsRemoved,
        tagsRemoved: cardResult.tagsRemoved + itemResult.tagsRemoved,
    });
    dialog.close();
}

function buildControls(dialog)
{
    const heading = makeNode(DomTag.Heading3, empty, StudioText(text.heading));
    heading.id = headingId;
    const intro = makeNode(DomTag.Paragraph, classes.intro, StudioText(text.intro));
    const field = makeNode(DomTag.Div, classes.field);
    const label = makeNode(DomTag.Label, empty, StudioText(text.planLabel));
    label.htmlFor = textareaId;
    const textarea = makeNode(DomTag.TextArea, classes.textarea);
    textarea.id = textareaId;
    textarea.rows = rows;
    textarea.value = JSON.stringify(defaultPlan, null, jsonIndent);
    field.append(label, textarea);
    const summary = makeNode(DomTag.Paragraph, classes.summary);
    const actions = makeNode(DomTag.Div, classes.actions);
    const cancelButton = makeNode(DomTag.Button, classes.button, StudioText(text.cancel));
    cancelButton.type = InputType.button;
    const applyButton = makeNode(DomTag.Button, classes.primary, StudioText(text.apply));
    applyButton.type = InputType.button;
    actions.append(cancelButton, applyButton);
    const body = makeNode(DomTag.Div, classes.body);
    body.append(heading, intro, field, summary, actions);
    dialog.append(body);
    return { textarea, summary, cancelButton, applyButton };
}

export function OpenContentRefactorDialog()
{
    const existing = document.getElementById(dialogId);
    existing?.remove();
    const dialog = makeNode(DomTag.Dialog, classes.dialog);
    dialog.id = dialogId;
    dialog.setAttribute(DomAttr.ariaLabelledBy, headingId);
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
