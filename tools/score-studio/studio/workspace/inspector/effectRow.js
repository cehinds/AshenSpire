// One effect row in the main Effects section: swap any effect type freely via the grouped
// searchable catalog, inline -/+ numeric stepper, dynamic parameters (attributes from
// attributes.json, stances, duration, cards), multiplier/points chips, and expandable details.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import { AttributeChoices, CardChoices, StanceChoices } from '../../dynamicChoices.js';
import { DomEvent } from '../../kit/dom.js';
import { MakeActivatable } from '../kit/activatable.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { WarningChip } from './warningChip.js';
import { LockedButton as lockedButton, ToastWithUndo, ValueButton } from './inspectorUi.js';
import { MultiplierText, StatusChoices, TargetChoices } from './effectsViewModel.js';
import { ClampCount, FeatureEdits } from './featureEdits.js';
import { InlineNumberStepper } from './inlineNumberStepper.js';
import { OpenEffectKey, ShownParts, ToggleOpenEffect } from './inspectorState.js';
import { CardEffectChoices } from './triggerEffectChoices.js';

const {
    classes,
    tags,
    glyphs,
    attributes,
    effects,
    triggersSection,
} = inspector;
const { fields: effectFields } = effects;
const {
    wordIds: triggerWordIds,
    pathSeparator: triggerPathSep,
    textPath: triggerTextPath,
} = triggersSection;
const EFFECTS_TEXT = 'workspaceInspector.effects';
const INTERACTIVE_SELECTOR = effects.interactiveSelector;
const PLUS_GLYPH = triggersSection.glyphs.plus;
const SPACE = effects.stepper.space;
const PART = Object.freeze({
    target: 'target',
    multiplier: 'multiplier',
    points: 'points',
});

function joinClasses(...parts)
{
    return parts.filter(Boolean).join(SPACE);
}

function valueButton(text, title, open)
{
    return ValueButton(text, title, open, true);
}

function effectsWords(key, tokens)
{
    return StudioText(`${EFFECTS_TEXT}.${key}`, tokens);
}

function triggerWords(key, tokens)
{
    return StudioText([triggerTextPath, key].join(triggerPathSep), tokens);
}

function labelOf(choices, value)
{
    return choices.find((choice) => choice.value === value)?.label ?? value;
}

function edit(row, words, change)
{
    if (change.value === change.current)
    {
        return;
    }
    change.run();
    ToastWithUndo(effectsWords(words, { name: row.name, value: change.shown }));
}

function effectSwapPicker(card, row)
{
    return (anchor) =>
    {
        const choices = CardEffectChoices();
        ValuePicker(
            anchor,
            choices,
            row.featureValue,
            (featureValue) =>
            {
                if (featureValue === row.featureValue)
                {
                    return;
                }
                FeatureEdits.replaceEffect(card.id, row.index, featureValue);
                ToastWithUndo(triggerWords(
                    triggerWordIds.effectChanged,
                    { name: labelOf(choices, featureValue) },
                ));
            },
            {
                grouped: true,
                placeholder: triggerWords(triggerWordIds.searchEffect),
                rank: RankFeatureChoices,
            },
        );
    };
}

function targetPicker(card, row)
{
    const choices = TargetChoices();
    return (anchor) => ValuePicker(
        anchor,
        choices,
        row.target,
        (target) => edit(row, 'target', {
            current: row.target,
            value: target,
            shown: labelOf(choices, target),
            run: () => FeatureEdits.setTarget(card.id, row.index, target),
        }),
        { placeholder: effectsWords('searchTarget') },
    );
}

function attributePicker(card, row)
{
    return (anchor) =>
    {
        const choices = AttributeChoices();
        ValuePicker(
            anchor,
            choices,
            row.attribute,
            (attribute) =>
            {
                if (attribute === row.attribute)
                {
                    return;
                }
                FeatureEdits.setField(card.id, row.index, effectFields.attribute, attribute);
                ToastWithUndo(triggerWords(triggerWordIds.changed, {
                    name: row.name,
                    value: labelOf(choices, attribute),
                }));
            },
            { placeholder: triggerWords(triggerWordIds.searchAttribute) },
        );
    };
}

function durationToggleButton(card, row)
{
    const current = Boolean(row.thisTurn);
    const label = current
        ? triggerWords(triggerWordIds.durationTurn)
        : triggerWords(triggerWordIds.durationCombat);
    const nextLabel = current
        ? triggerWords(triggerWordIds.durationCombat)
        : triggerWords(triggerWordIds.durationTurn);
    const button = El(
        tags.button,
        joinClasses(classes.ctl, classes.val, effects.classes.durationToggle),
        label,
    );
    button.type = effects.buttonType;
    button.title = triggerWords(triggerWordIds.durationSwitchTip, {
        tip: triggerWords(triggerWordIds.durationTip),
        next: nextLabel,
    });
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        const next = !current;
        FeatureEdits.setField(card.id, row.index, effectFields.thisTurn, next);
        ToastWithUndo(triggerWords(triggerWordIds.changed, {
            name: row.name,
            value: nextLabel,
        }));
    });
    return button;
}

function statusParamPicker(card, row)
{
    const choices = StatusChoices();
    return (anchor) => ValuePicker(
        anchor,
        choices,
        row.statusParam,
        (status) =>
        {
            if (status === row.statusParam)
            {
                return;
            }
            FeatureEdits.setStatus(card.id, row.index, status);
            ToastWithUndo(effectsWords('status', {
                name: row.name,
                value: labelOf(choices, status),
            }));
        },
        { placeholder: effectsWords('searchStatus') },
    );
}

function stancePicker(card, row)
{
    return (anchor) =>
    {
        const choices = StanceChoices();
        ValuePicker(
            anchor,
            choices,
            row.stance,
            (stance) =>
            {
                if (stance === row.stance)
                {
                    return;
                }
                FeatureEdits.setField(card.id, row.index, effectFields.stance, stance);
                ToastWithUndo(triggerWords(triggerWordIds.changed, {
                    name: row.name,
                    value: labelOf(choices, stance),
                }));
            },
            { placeholder: triggerWords(triggerWordIds.searchStance) },
        );
    };
}

function cardParamPicker(card, row)
{
    return (anchor) =>
    {
        const choices = CardChoices();
        ValuePicker(
            anchor,
            choices,
            row.card,
            (cardId) =>
            {
                if (cardId === row.card)
                {
                    return;
                }
                FeatureEdits.setField(card.id, row.index, effectFields.card, cardId);
                ToastWithUndo(triggerWords(triggerWordIds.changed, {
                    name: row.name,
                    value: labelOf(choices, cardId),
                }));
            },
            { placeholder: triggerWords(triggerWordIds.searchCard) },
        );
    };
}

function pickerOf(card, row)
{
    return {
        name: effectSwapPicker(card, row),
        target: targetPicker(card, row),
        attribute: attributePicker(card, row),
        statusParam: statusParamPicker(card, row),
        stance: stancePicker(card, row),
        cardParam: cardParamPicker(card, row),
    };
}

function whyLocked(nameKey, reason)
{
    return {
        name: effectsWords(`details.${nameKey}`),
        reason,
    };
}

function nameButton(row, picker)
{
    return valueButton(row.name, triggerWords(triggerWordIds.effectTip), picker.name);
}

function countControl(card, row)
{
    if (!row.count.editable)
    {
        const tip = effectsWords('formulaTip');
        return lockedButton(row.count.text, tip, whyLocked(row.count.field, tip));
    }
    const rangeKey = row.count.rangeKey || row.count.field;
    const range = effects.ranges[rangeKey]
        || triggersSection.ranges[rangeKey]
        || effects.ranges.amount;
    const tipKey = row.count.field === effects.stacksField
        ? 'stacksTip'
        : 'amountTip';
    return InlineNumberStepper({
        value: row.count.value,
        range,
        signed: Boolean(row.count.signed),
        title: effectsWords(tipKey),
        ariaLabel: joinClasses(row.name, row.count.field),
        editable: true,
        onChange: (typed) =>
        {
            const value = ClampCount(rangeKey, typed);
            const editField = row.count.field === effects.stacksField
                ? effects.stacksField
                : effects.amountField;
            edit(row, editField, {
                current: row.count.value,
                value,
                shown: row.count.signed && value > 0
                    ? `${PLUS_GLYPH}${value}`
                    : value,
                run: () => FeatureEdits.setCount(
                    card.id,
                    row.index,
                    row.count.field,
                    value,
                    rangeKey,
                ),
            });
        },
    });
}

function extraInlineButtons(card, row, picker)
{
    const nodes = [];
    if (row.attribute !== null)
    {
        const attrBtn = valueButton(
            row.attributeText || triggerWords(triggerWordIds.pickAttribute),
            triggerWords(triggerWordIds.attributeTip),
            picker.attribute,
        );
        attrBtn.classList.add(effects.classes.attrPick);
        nodes.push(attrBtn);
    }
    if (row.statusParam !== null)
    {
        const statusFallback = triggerWords(triggerWordIds.searchStatus);
        nodes.push(valueButton(
            row.statusParamText || row.statusParam || statusFallback,
            statusFallback,
            picker.statusParam,
        ));
    }
    if (row.stance !== null)
    {
        nodes.push(valueButton(
            row.stanceText || triggerWords(triggerWordIds.pickStance),
            triggerWords(triggerWordIds.stanceTip),
            picker.stance,
        ));
    }
    if (row.card !== null)
    {
        nodes.push(valueButton(
            row.cardText || triggerWords(triggerWordIds.pickCard),
            triggerWords(triggerWordIds.cardTip),
            picker.cardParam,
        ));
    }
    if (row.thisTurn !== null)
    {
        nodes.push(durationToggleButton(card, row));
    }
    return nodes;
}

function multiplierButton(row)
{
    const tip = effectsWords('multiplierTip');
    return lockedButton(MultiplierText(row.multiplier), tip, whyLocked(PART.multiplier, tip));
}

function pointsButton(row)
{
    const tip = effectsWords('pointsTip', { why: row.points.tip });
    const button = lockedButton(row.points.text, tip, whyLocked(PART.points, tip));
    button.classList.add(classes.pts);
    return button;
}

function removeButton(card, row)
{
    const remove = El(tags.button, classes.remove, glyphs.remove);
    remove.title = effectsWords('removeTip');
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        FeatureEdits.removeEffect(card.id, row.index);
        ToastWithUndo(effectsWords('removed', { name: row.name }));
    });
    return remove;
}

function summaryLine(card, row, picker)
{
    const line = El(tags.div, joinClasses(classes.effectRow, effects.classes.unifiedRow));
    line.dataset[attributes.effect] = String(row.index);
    line.title = row.tip;
    line.append(nameButton(row, picker));
    for (const node of extraInlineButtons(card, row, picker))
    {
        line.append(node);
    }
    if (row.count)
    {
        line.append(countControl(card, row));
    }
    const shown = ShownParts(inspector.ids.effects);
    if (row.target !== null && shown.includes(PART.target))
    {
        line.append(
            El(tags.span, classes.caret, effects.separator),
            valueButton(row.targetText, effectsWords('targetTip'), picker.target),
        );
    }
    if (row.warning)
    {
        line.append(WarningChip(row.warning));
    }
    line.append(El(tags.span, classes.grow));
    if (shown.includes(PART.multiplier))
    {
        line.append(multiplierButton(row));
    }
    if (shown.includes(PART.points))
    {
        line.append(pointsButton(row));
    }
    line.append(removeButton(card, row));
    return line;
}

function detailField(label, button)
{
    const field = El(tags.div, classes.effectField);
    field.append(El(tags.span, classes.key, label), button);
    return field;
}

function fixedFields(row)
{
    const kindKey = row.kind === effects.kinds.status
        ? 'Status'
        : 'Effect';
    return effects.fixedDetails.map((id) =>
    {
        const tip = effectsWords(`fixed.${id}Tip`);
        const value = effectsWords(`fixed.${id}${kindKey}`);
        return detailField(
            effectsWords(`details.${id}`),
            lockedButton(value, tip, whyLocked(id, tip)),
        );
    });
}

function detailsOf(card, row, picker)
{
    const box = El(tags.div, classes.effectDetails);
    const label = (key) => effectsWords(`details.${key}`);
    const kindKey = row.kind === effects.kinds.status
        ? 'status'
        : 'effect';
    box.append(detailField(label(kindKey), nameButton(row, picker)));
    if (row.attribute !== null)
    {
        box.append(detailField(
            label(effectFields.attribute),
            valueButton(
                row.attributeText || triggerWords(triggerWordIds.pickAttribute),
                triggerWords(triggerWordIds.attributeTip),
                picker.attribute,
            ),
        ));
    }
    if (row.thisTurn !== null)
    {
        box.append(detailField(
            label(effects.fixedDetails[0]),
            durationToggleButton(card, row),
        ));
    }
    if (row.count)
    {
        box.append(detailField(label(row.count.field), countControl(card, row)));
    }
    if (row.target !== null)
    {
        box.append(detailField(
            label('target'),
            valueButton(row.targetText, effectsWords('targetTip'), picker.target),
        ));
    }
    box.append(
        detailField(label('multiplier'), multiplierButton(row)),
        detailField(label('points'), pointsButton(row)),
        ...fixedFields(row),
        El(tags.div, classes.effectMath, row.points.tip),
    );
    return box;
}

function openKeyOf(card, row)
{
    return `${card.id}${effects.keySeparator}${row.index}`;
}

/** The row for one effect; it is wrapped with its details while it is the unfolded one. */
export function EffectRowNode(card, row)
{
    const picker = pickerOf(card, row);
    const line = MakeActivatable(summaryLine(card, row, picker));
    const key = openKeyOf(card, row);
    const isOpen = OpenEffectKey() === key;
    line.classList.toggle(classes.open, isOpen);
    line.addEventListener(DomEvent.Click, (event) =>
    {
        if (event.target.closest(INTERACTIVE_SELECTOR))
        {
            return;
        }
        ToggleOpenEffect(key);
    });
    if (!isOpen)
    {
        return line;
    }
    const wrap = El(tags.div, classes.effectWrap);
    wrap.append(line, detailsOf(card, row, picker));
    return wrap;
}
