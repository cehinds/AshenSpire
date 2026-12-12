// One inspector for every selectable part that declares a per-card component.
import config from '../../faceHandles/componentDriver.json' with { type: 'json' };
import layout from '../config/layoutDefaults.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { FacePartById, OnFaceSelectionChange, SelectedFaceParts } from '../../faceSelection.js';
import { ComponentIdForEdit, ComponentValues, ResetComponent } from '../../faceHandles/componentDriver.js';
import { SetCardComponentTransform } from '../../cardComponentRows.js';
import { SelectedCardDef } from '../../cardEdit.js';
import { state } from '../../studioState.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { RevealPane } from '../hosted/revealPane.js';
import { SetFolded } from '../panels/panelsStore.js';
import { NodeFoldKey } from '../panels/panelsContext.js';
import { InspectedCard, SetCurrentView } from './inspectorState.js';

const { controls, panel } = config;
let owner = null;
let active = null;
let reveal = false;

function currentPart()
{
    const entries = SelectedFaceParts();
    const [entry] = entries;
    const part = entries.length === 1 && ComponentIdForEdit(entry) && FacePartById(entry.partId);
    if (!part?.componentId || state.selectedCardId !== InspectedCard()?.id || !SelectedCardDef())
    {
        return null;
    }
    return part;
}

function fieldNode(field, value, commit)
{
    const label = El(DomTag.Label, undefined, field.label);
    const input = El(DomTag.Input, panel.fieldClass);
    input.type = panel.inputType;
    input.step = field.step;
    input.title = field.hint;
    if (field.min !== undefined)
    {
        input.min = field.min;
    }
    input.value = value;
    input.required = true;
    input.addEventListener(DomEvent.Change, () =>
    {
        if (!input.checkValidity())
        {
            input.reportValidity();
            input.value = value;
            return;
        }
        if (input.valueAsNumber !== value)
        {
            commit(input.valueAsNumber);
        }
    });
    label.append(input);
    return label;
}

function buildPanel(part, cardId)
{
    const { componentId } = part;
    const values = ComponentValues(componentId);
    const valid = () => currentPart() === part && cardId === state.selectedCardId;
    const box = El(DomTag.Section, panel.className);
    const reset = El(DomTag.Button, panel.buttonClass, panel.reset);
    reset.disabled = controls.every((field) => values[field.key] === field.neutral);
    reset.addEventListener(DomEvent.Click, () => valid() && ResetComponent(componentId));
    box.append(El(DomTag.Strong, undefined, part.label), El(DomTag.Span, undefined, panel.scope));
    for (const field of controls)
    {
        box.append(fieldNode(field, values[field.key], (value) =>
        {
            if (valid())
            {
                SetCardComponentTransform(componentId, { [field.key]: value });
            }
        }));
    }
    box.append(reset);
    return box;
}

/** Re-read the card after every edit, undo or change of selection. */
export function DrawTransform(body)
{
    active?.remove();
    active = null;
    const part = currentPart();
    if (!part || owner !== state.selectedCardId)
    {
        return;
    }
    active = buildPanel(part, owner);
    body.prepend(active);
    if (reveal)
    {
        reveal = false;
        const target = active;
        requestAnimationFrame(() => target.scrollIntoView(panel.reveal));
    }
}

/** Reveal Properties for a single component, keeping other selections on their own views. */
export function WatchTransform()
{
    return OnFaceSelectionChange(() =>
    {
        active?.remove();
        active = null;
        owner = null;
        if (!currentPart())
        {
            return;
        }
        owner = state.selectedCardId;
        reveal = true;
        SetFolded(NodeFoldKey(layout.inspectorPane), false);
        RevealPane(layout.inspectorPane);
        SetCurrentView(inspector.views.default);
    });
}
