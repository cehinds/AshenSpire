// The calculator's dense controls: one line each, label [-] slider [+] value. The
// class select shares the first line with Level; the rest flow in a grid that folds by width.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import compConfig from './kit/components/components.json' with { type: 'json' };
import stepperConfig from './kit/components/numberStepper.json' with { type: 'json' };
import { StepperPartOrder } from './kit/components/numberStepper.js';
import { SystemsText } from './kit/systemsText.js';
import {
    ButtonHtml,
    DivHtml,
    InputHtml,
    SelectHtml,
    SpanHtml,
} from './kit/components/index.js';
import { EscapeHtml } from './studioCore.js';

const CONTROLS = systemsConfig.attributeDefaults.calcControls;
const BOUNDS = systemsConfig.attributeDefaults.inputBounds;
const STEPPER = stepperConfig;
const INPUT_TYPES = compConfig.inputTypes;

function flagData(name)
{
    return { [name]: '' };
}

function stepButtonHtml(name, glyph, tip)
{
    return ButtonHtml({
        className: STEPPER.classes.button,
        label: glyph,
        title: tip,
        data: flagData(name),
    });
}

/** One stepper control: calcKey names it; label and tip are the line's words. */
export function CalcControlHtml({
    calcKey,
    label,
    tip,
    value,
    limits,
})
{
    const bounds = {
        min: limits.min,
        max: limits.max,
        step: limits.step,
        value,
    };
    const parts = {
        label: SpanHtml({
            className: STEPPER.classes.label,
            title: tip,
            content: EscapeHtml(label),
        }),
        decrease: stepButtonHtml(
            STEPPER.dataKeys.decrease,
            STEPPER.glyphs.decrease,
            SystemsText(CONTROLS.textKeys.decreaseTip),
        ),
        input: InputHtml({
            type: INPUT_TYPES.number,
            className: STEPPER.classes.input,
            data: flagData(STEPPER.dataKeys.input),
            ...bounds,
        }),
        increase: stepButtonHtml(
            STEPPER.dataKeys.increase,
            STEPPER.glyphs.increase,
            SystemsText(CONTROLS.textKeys.increaseTip),
        ),
        range: InputHtml({
            type: INPUT_TYPES.range,
            className: STEPPER.classes.range,
            data: flagData(STEPPER.dataKeys.range),
            ...bounds,
        }),
    };
    return DivHtml({
        className: [STEPPER.classes.control, CONTROLS.classes.item].join(CONTROLS.classJoin),
        data: {
            [STEPPER.dataKeys.control]: '',
            [CONTROLS.dataKeys.calcKey]: calcKey,
        },
        content: StepperPartOrder(CONTROLS.layout).map(name => parts[name]),
    });
}

function classSelectHtml(classIds, selectedClass)
{
    return SpanHtml({
        className: CONTROLS.classes.classLabel,
        content: [
            EscapeHtml(SystemsText(CONTROLS.textKeys.class)),
            SelectHtml({
                id: CONTROLS.ids.class,
                className: CONTROLS.classes.select,
                options: classIds.map(classId => (
                    {
                        value: classId,
                        label: classId,
                        selected: classId === selectedClass,
                    }
                )),
            }),
        ],
    });
}

/** The whole control block: the Class and Level line, then one stepper per attribute. */
export function CalcControlsHtml({
    classIds,
    calcClass,
    calcLevel,
    attributes,
    calcAttrs,
    fallbackValue,
})
{
    const levelControl = CalcControlHtml({
        calcKey: CONTROLS.levelKey,
        label: SystemsText(CONTROLS.textKeys.level),
        tip: SystemsText(CONTROLS.textKeys.level),
        value: calcLevel,
        limits: {
            min: BOUNDS.calcLevelMin,
            max: BOUNDS.calcLevelMax,
            step: BOUNDS.calcLevelStep,
        },
    });
    const attributeControls = attributes.map(attribute => CalcControlHtml({
        calcKey: attribute.id,
        label: attribute.label,
        tip: attribute.shortLabel,
        value: calcAttrs[attribute.id] ?? fallbackValue,
        limits: {
            min: BOUNDS.calcAttrMin,
            max: BOUNDS.calcAttrMax,
            step: BOUNDS.calcAttrStep,
        },
    }));
    return DivHtml({
        className: CONTROLS.classes.grid,
        content: [
            DivHtml({
                className: CONTROLS.classes.lead,
                content: [classSelectHtml(classIds, calcClass), levelControl],
            }),
            ...attributeControls,
        ],
    });
}
