// One effect row in the main Effects section: swap any effect type freely via the grouped
// searchable catalog, inline -/+ numeric stepper, dynamic parameters (attributes from
// attributes.json, stances, duration, cards), multiplier/points chips, and expandable details.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import { AttributeChoices, CardChoices, StanceChoices } from '../../dynamicChoices.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../kit/dom.js';
import { MakeActivatable } from '../kit/activatable.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { WarningChip } from './warningChip.js';
import { LockedButton as lockedButton, ToastWithUndo, ValueButton } from './inspectorUi.js';
import { MultiplierText, StatusChoices, TargetChoices } from './effectsViewModel.js';
import { ClampCount, FeatureEdits } from './featureEdits.js';
import { InlineNumberStepper } from './inlineNumberStepper.js';
import { OpenEffectKey, ShownParts, ToggleOpenEffect } from './inspectorState.js';
import { CardAmountButton } from './amountActions.js';
import { CardEffectChoices } from './triggerEffectChoices.js';

const {
    classes,
    glyphs,
    attributes,
    effects,
    triggersSection,
} = inspector;
const {
    fields: effectFields,
    exhaustModes,
    parts: PART,
    subPaths: effectSubPaths,
    wordIds: effectWordIds,
    fixedKindSuffixes,
    fixedTipSuffix,
    textPath: effectsTextPath,
} = effects;
const {
    wordIds: triggerWordIds,
    pathSeparator: PATH_SEP,
    textPath: triggerTextPath,
} = triggersSection;
const INTERACTIVE_SELECTOR = effects.interactiveSelector;
const PLUS_GLYPH = triggersSection.glyphs.plus;
const SPACE = effects.stepper.space;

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
    return StudioText([effectsTextPath, key].join(PATH_SEP), tokens);
}

function effectsSubWord(subPath, key, tokens)
{
    const fullKey = [
        effectsTextPath,
        subPath,
        key,
    ].join(PATH_SEP);
    return StudioText(fullKey, tokens);
}

function triggerWords(key, tokens)
{
    return StudioText([triggerTextPath, key].join(PATH_SEP), tokens);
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
    ToastWithUndo(
        effectsWords(words, { name: row.name, value: change.shown }),
        undefined,
        { coalesceKey: [words, row.name].join(PATH_SEP) },
    );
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
        (target) => edit(row, effectWordIds.target, {
            current: row.target,
            value: target,
            shown: labelOf(choices, target),
            run: () => FeatureEdits.setTarget(card.id, row.index, target),
        }),
        { placeholder: effectsWords(effectWordIds.searchTarget) },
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

function exhaustModeChoices()
{
    return [
        { value: exhaustModes.hand, label: triggerWords(triggerWordIds.exhaustModeHand) },
        { value: exhaustModes.random, label: triggerWords(triggerWordIds.exhaustModeRandom) },
        { value: exhaustModes.self, label: triggerWords(triggerWordIds.exhaustModeSelf) },
    ];
}

function exhaustModeButton(card, row)
{
    const choices = exhaustModeChoices();
    const button = valueButton(
        labelOf(choices, row.exhaustMode),
        triggerWords(triggerWordIds.exhaustModeTip),
        (anchor) => ValuePicker(
            anchor,
            choices,
            row.exhaustMode,
            (mode) =>
            {
                if (mode === row.exhaustMode)
                {
                    return;
                }
                FeatureEdits.setExhaustMode(card.id, row.index, mode);
                ToastWithUndo(triggerWords(triggerWordIds.changed, {
                    name: row.name,
                    value: labelOf(choices, mode),
                }));
            },
            {
                searchable: false,
                placeholder: triggerWords(triggerWordIds.searchExhaustMode),
            },
        ),
    );
    button.classList.add(effects.classes.exhaustModePick);
    button.classList.toggle(triggersSection.onClass, row.exhaustMode === exhaustModes.self);
    return button;
}

// The on/off flags an effect row can toggle: the row field, the effect field, words and class.
const FLAG_TOGGLES = Object.freeze({
    recurring: {
        field: effectFields.recurring,
        on: effectWordIds.recurringOn,
        off: effectWordIds.recurringOff,
        tip: effectWordIds.recurringTip,
        toggleClass: effects.classes.recurringToggle,
        changed: effectWordIds.recurringChanged,
    },
    nonlethal: {
        field: effectFields.nonlethal,
        on: effectWordIds.nonlethalOn,
        off: effectWordIds.nonlethalOff,
        tip: effectWordIds.nonlethalTip,
        toggleClass: effects.classes.nonlethalToggle,
        changed: effectWordIds.recurringChanged,
    },
});

function flagToggleButton(card, row, flag)
{
    const active = Boolean(row[flag.field]);
    const label = active
        ? effectsWords(flag.on)
        : effectsWords(flag.off);
    const nextLabel = active
        ? effectsWords(flag.off)
        : effectsWords(flag.on);
    const button = El(
        DomTag.Button,
        joinClasses(classes.ctl, classes.val, flag.toggleClass),
        label,
    );
    button.type = effects.buttonType;
    button.title = effectsWords(flag.tip);
    button.setAttribute(DomAttr.ariaPressed, String(active));
    button.classList.toggle(triggersSection.onClass, active);
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        FeatureEdits.setField(card.id, row.index, flag.field, !active);
        ToastWithUndo(effectsWords(flag.changed, {
            name: row.name,
            value: nextLabel,
        }));
    });
    return button;
}

function recurringToggleButton(card, row)
{
    return flagToggleButton(card, row, FLAG_TOGGLES.recurring);
}

function nonlethalToggleButton(card, row)
{
    return flagToggleButton(card, row, FLAG_TOGGLES.nonlethal);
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
        DomTag.Button,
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
            ToastWithUndo(effectsWords(effectWordIds.status, {
                name: row.name,
                value: labelOf(choices, status),
            }));
        },
        { placeholder: effectsWords(effectWordIds.searchStatus) },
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
        name: effectsSubWord(effectSubPaths.details, nameKey),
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
        const tip = effectsWords(effectWordIds.formulaTip);
        return lockedButton(row.count.text, tip, whyLocked(row.count.field, tip));
    }
    const rangeKey = row.count.rangeKey || row.count.field;
    const range = effects.ranges[rangeKey]
        || triggersSection.ranges[rangeKey]
        || effects.ranges.amount;
    const tipKey = row.count.field === effects.stacksField
        ? effectWordIds.stacksTip
        : effectWordIds.amountTip;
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
    if (row.exhaustMode !== null)
    {
        nodes.push(exhaustModeButton(card, row));
    }
    if (row.canRecur)
    {
        nodes.push(recurringToggleButton(card, row));
    }
    if (row.nonlethal !== null)
    {
        nodes.push(nonlethalToggleButton(card, row));
    }
    return nodes;
}

function multiplierButton(row)
{
    const tip = effectsWords(effectWordIds.multiplierTip);
    return lockedButton(MultiplierText(row.multiplier), tip, whyLocked(PART.multiplier, tip));
}

function pointsButton(row)
{
    const tip = effectsWords(effectWordIds.pointsTip, { why: row.points.tip });
    const button = lockedButton(row.points.text, tip, whyLocked(PART.points, tip));
    button.classList.add(classes.pts);
    return button;
}

function removeButton(card, row)
{
    const remove = El(DomTag.Button, classes.remove, glyphs.remove);
    remove.title = effectsWords(effectWordIds.removeTip);
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        FeatureEdits.removeEffect(card.id, row.index);
        ToastWithUndo(effectsWords(effectWordIds.removed, { name: row.name }));
    });
    return remove;
}

function summaryLine(card, row, picker)
{
    const line = El(DomTag.Div, joinClasses(classes.effectRow, effects.classes.unifiedRow));
    line.dataset[attributes.effect] = String(row.index);
    line.title = row.tip;
    // Name, settings and totals sit in fixed columns so every effect row lines up with the next
    const main = El(DomTag.Span, effects.classes.unifiedMain);
    line.append(nameButton(row, picker), main);
    main.append(...extraInlineButtons(card, row, picker));
    if (row.count)
    {
        const amount = CardAmountButton(line, card, row);
        if (row.count.editable || !amount)
        {
            main.append(countControl(card, row));
        }
        if (amount)
        {
            main.append(amount);
        }
    }
    const shown = ShownParts(inspector.ids.effects);
    if (row.target !== null && shown.includes(PART.target))
    {
        main.append(
            El(DomTag.Span, classes.caret, effects.separator),
            valueButton(row.targetText, effectsWords(effectWordIds.targetTip), picker.target),
        );
    }
    if (row.warning)
    {
        main.append(WarningChip(row.warning));
    }
    if (shown.includes(PART.multiplier))
    {
        const multiplier = multiplierButton(row);
        multiplier.classList.add(effects.classes.unifiedMultiplier);
        line.append(multiplier);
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
    const field = El(DomTag.Div, classes.effectField);
    field.append(El(DomTag.Span, classes.key, label), button);
    return field;
}

function fixedFields(row)
{
    const kindKey = row.kind === effects.kinds.status
        ? fixedKindSuffixes.status
        : fixedKindSuffixes.effect;
    return effects.fixedDetails.map((id) =>
    {
        const tip = effectsSubWord(effectSubPaths.fixed, `${id}${fixedTipSuffix}`);
        const value = effectsSubWord(effectSubPaths.fixed, `${id}${kindKey}`);
        return detailField(
            effectsSubWord(effectSubPaths.details, id),
            lockedButton(value, tip, whyLocked(id, tip)),
        );
    });
}

function detailsOf(card, row, picker)
{
    const box = El(DomTag.Div, classes.effectDetails);
    const label = (key) => effectsSubWord(effectSubPaths.details, key);
    const kindKey = row.kind === effects.kinds.status
        ? effects.kinds.status
        : effects.kinds.effect;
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
            label(effectFields.duration),
            durationToggleButton(card, row),
        ));
    }
    if (row.exhaustMode !== null)
    {
        box.append(detailField(
            label(effects.opGroups.exhaust),
            exhaustModeButton(card, row),
        ));
    }
    if (row.canRecur)
    {
        box.append(detailField(
            label(effectFields.recurring),
            recurringToggleButton(card, row),
        ));
    }
    if (row.nonlethal !== null)
    {
        box.append(detailField(
            label(effectFields.nonlethal),
            nonlethalToggleButton(card, row),
        ));
    }
    if (row.count)
    {
        box.append(detailField(label(row.count.field), countControl(card, row)));
    }
    if (row.target !== null)
    {
        box.append(detailField(
            label(PART.target),
            valueButton(row.targetText, effectsWords(effectWordIds.targetTip), picker.target),
        ));
    }
    box.append(
        detailField(label(PART.multiplier), multiplierButton(row)),
        detailField(label(PART.points), pointsButton(row)),
        ...fixedFields(row),
        El(DomTag.Div, classes.effectMath, row.points.tip),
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
    const wrap = El(DomTag.Div, classes.effectWrap);
    wrap.append(line, detailsOf(card, row, picker));
    return wrap;
}
