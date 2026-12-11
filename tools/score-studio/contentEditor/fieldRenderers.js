// The field renderer registry and one labelled form line built from a configured field.
import { El } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';
import { ARIA_LABEL, NUMBER_TYPE } from './fieldRenderer.js';
import { AllExceptOnlyRenderer } from './formKit/allExceptOnly.js';
import { AttributeWeightsRenderer } from './formKit/attributeWeights.js';
import { ChoiceLinesRenderer } from './formKit/choiceLines.js';
import { SigilShapeRenderer } from './formKit/sigilShape.js';
import { TagArtRenderer } from './formKit/tagArt.js';
import { SelectRenderer } from './formKit/sourceSelect.js';
import { ModifiersFieldRenderer } from './formKit/modifiersField.js';
import { ReactionGrantsFieldRenderer } from './formKit/reactionGrantsField.js';
import { PairGridRenderer } from './formKit/pairGrid.js';
import { TriggersFieldRenderer } from './formKit/triggersField.js';
import { NumberOrTokenRenderer, WordingRenderer } from './formKit/tokenInputs.js';
import { JsonRenderer } from './jsonRenderer.js';
import { ListRenderer, ObjectsRenderer } from './listRenderers.js';
import { MapRenderer } from './mapRenderer.js';
import { FeaturePartsRenderer, FeatureValuesRenderer } from './mechanics/featureLineRenderers.js';
import { FeatureRulesRenderer } from './mechanics/featureRulesRenderer.js';
import {
    BooleanRenderer,
    ScalarRenderer,
    TextRenderer,
} from './scalarRenderers.js';

const RENDERER_TYPES = {
    text: TextRenderer,
    select: SelectRenderer,
    boolean: BooleanRenderer,
    numberOrToken: NumberOrTokenRenderer,
    wording: WordingRenderer,
    list: ListRenderer,
    objects: ObjectsRenderer,
    map: MapRenderer,
    json: JsonRenderer,
    featureValues: FeatureValuesRenderer,
    featureParts: FeaturePartsRenderer,
    featureRules: FeatureRulesRenderer,
    choiceLines: ChoiceLinesRenderer,
    allExceptOnly: AllExceptOnlyRenderer,
    attributeWeights: AttributeWeightsRenderer,
    pairGrid: PairGridRenderer,
    tagArt: TagArtRenderer,
    sigilShape: SigilShapeRenderer,
    modifiers: ModifiersFieldRenderer,
    reactionGrants: ReactionGrantsFieldRenderer,
    triggers: TriggersFieldRenderer,
};
const keepControl = (control) => control;
const FORM_CONTROLS = 'input, select, textarea, button';
const CLASS_SEPARATOR = ' ';

// A `readOnly` field shows its value but takes no edit: the control and all its parts are off.
function lockControl(control)
{
    control.disabled = true;
    control.querySelectorAll(FORM_CONTROLS).forEach((part) =>
    {
        part.disabled = true;
    });
}

// The line under a field that lists its problems; hidden while there are none.
function problemLine(kit)
{
    return El(DomTag.Div, {
        className: kit.classes.problem,
        attributes: {
            hidden: '',
        },
    });
}

/** The renderer registry, keyed by the `type` a field names in contentEditor.json. */
export function CreateFieldRenderers(ui)
{
    const registry = {};
    registry[NUMBER_TYPE] = new ScalarRenderer(ui, registry, NUMBER_TYPE);
    for (const [type, RendererClass] of Object.entries(RENDERER_TYPES))
    {
        registry[type] = new RendererClass(ui, registry);
    }
    return registry;
}

// One labelled form line for a configured field, with its problems listed under it.
// `wrapControl` may add to the control's cell, as inherited template fields do.
export function RenderField(
    registry,
    ui,
    field,
    value,
    context,
    wrapControl = keepControl,
)
{
    const control = registry[field.type].Control(field, value, context);
    control.setAttribute(ARIA_LABEL, field.label);
    if (field.readOnly)
    {
        lockControl(control);
    }
    const label = El('label', {
        className: ui.classes.label,
        text: field.label,
        title: field.hint || field.path,
    });
    const line = problemLine(ui.formKit);
    context.slots.Add({
        path: context.path,
        control,
        line,
    });
    // `lineClass` from config styles one field's line, as a long label that wraps.
    const className = [
        ui.classes.field,
        `${ui.classes.fieldTypePrefix}${field.type}`,
        field.lineClass,
    ].filter(Boolean).join(CLASS_SEPARATOR);
    const head = control.headAction
        ? El(DomTag.Div, { className: ui.classes.fieldHead }, [label, control.headAction])
        : label;
    return El(DomTag.Div, { className }, [
        head,
        wrapControl(control),
        line,
    ]);
}
