// One triggered effect row inside a trigger's THEN (DO) sub-list: searchable effect picker
// (swapping any op/status freely), dynamic op-specific parameter controls (attributes from
// attributes.json, stances, targets, signed amounts, duration, cards), and reorder/duplicate/remove.
import { StudioText } from '../../../studioText.js';
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import {
    AttributeChoices,
    CardChoices,
    StanceChoices,
} from '../../dynamicChoices.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { SourceItemsOf } from '../../triggerOptionLists.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { StatusChoices, TriggerTargetChoices } from './effectsViewModel.js';
import { ComposeChildren, ComposeControls } from './triggerComposeBlocks.js';
import { InlineNumberStepper } from './inlineNumberStepper.js';
import { ValueButton } from './inspectorUi.js';
import { RuleActionOptions, RulePickerIds } from './ruleLinkAction.js';
import { TriggerAmountButton } from './amountActions.js';
import { FormulaAmountNodes } from './triggerConditionParams.js';
import { TriggerEffectChoices } from './triggerEffectChoices.js';
import {
    ClampTriggerCount,
    DuplicateTriggerEffect,
    MoveTriggerEffect,
    RemoveTriggerEffect,
    ReplaceTriggerEffect,
    SetTriggerCount,
    SetTriggerEffectField,
    SetTriggerExhaustMode,
    SetTriggerStatus,
    SetTriggerTarget,
} from './triggersEdits.js';

const {
    glyphs,
    effects,
    triggersSection,
} = inspector;
const {
    wordIds,
    tokens,
    pathSeparator,
    subPaths,
    glyphs: triggerGlyphs,
    classes: triggerClasses,
    dataKeys,
} = triggersSection;
const { fields: effectFields, exhaustModes, modifiesSource: MODIFIES_SOURCE } = effects;
const SPACE = effects.stepper.space;
const MOVE_UP_GLYPH = triggerGlyphs.moveUp;
const MOVE_DOWN_GLYPH = triggerGlyphs.moveDown;
const DUPLICATE_GLYPH = triggerGlyphs.duplicate;

function triggerWords(wordId, wordTokens)
{
    return StudioText([triggersSection.textPath, wordId].join(pathSeparator), wordTokens);
}

function labelOf(choices, value)
{
    return choices.find((choice) => choice.value === value)?.label ?? String(value);
}

function styledValueButton(text, title, onOpen, extraClass = '')
{
    const button = ValueButton(text, title, onOpen, true);
    button.classList.add(triggerClasses.ctl);
    if (extraClass)
    {
        button.classList.add(extraClass);
    }
    return button;
}

function pickValue(anchor, choices, current, onPick, placeholderId, extraOptions = {})
{
    ValuePicker(
        anchor,
        choices,
        current,
        onPick,
        {
            placeholder: triggerWords(placeholderId),
            ...extraOptions,
        },
    );
}

function changeValue(binding, name, current, picked, run)
{
    if (picked.value === current)
    {
        return;
    }
    run();
    binding.announce(triggerWords(wordIds.changed, {
        [tokens.name]: name,
        [tokens.value]: picked.shown,
    }));
}

function effectTypeButton(binding, row, part)
{
    return styledValueButton(
        part.name,
        triggerWords(wordIds.effectTip),
        (anchor) =>
        {
            const choices = TriggerEffectChoices();
            pickValue(
                anchor,
                choices,
                part.featureValue,
                (featureValue) =>
                {
                    if (featureValue === part.featureValue)
                    {
                        return;
                    }
                    binding.edit(
                        (def) => ReplaceTriggerEffect(def, row.index, part.doIndex, featureValue),
                    );
                    binding.announce(triggerWords(wordIds.effectChanged, {
                        [tokens.name]: labelOf(choices, featureValue),
                    }));
                },
                wordIds.searchEffect,
                {
                    grouped: true,
                    rank: RankFeatureChoices,
                },
            );
        },
        triggerClasses.effectPick,
    );
}

function countStepper(binding, row, part)
{
    const { count } = part;
    const rangeKey = count.rangeKey || count.field;
    const range = triggersSection.ranges[rangeKey] || triggersSection.ranges.amount;
    const tipId = count.field === effects.stacksField
        ? wordIds.stacksTip
        : (count.field === effectFields.bands
            ? wordIds.bandsTip
            : (count.signed
                ? wordIds.signedAmountTip
                : wordIds.amountTip));
    return InlineNumberStepper({
        value: count.value,
        range,
        signed: Boolean(count.signed),
        title: triggerWords(tipId),
        ariaLabel: [part.name, count.field].join(SPACE),
        editable: count.editable,
        onChange: (typed) =>
        {
            const value = ClampTriggerCount(rangeKey, typed);
            changeValue(
                binding,
                part.name,
                count.value,
                {
                    value,
                    shown: count.signed && value > 0
                        ? `${triggerGlyphs.plus}${value}`
                        : String(value),
                },
                () => binding.edit((def) => SetTriggerCount(
                    def,
                    row.index,
                    part.doIndex,
                    count.field,
                    value,
                    rangeKey,
                )),
            );
        },
    });
}

function amountFormulaNodes(binding, row, part)
{
    const { count } = part;
    const build = {
        button: (text, title, onOpen) => styledValueButton(text, title, onOpen),
    };
    return FormulaAmountNodes(
        count.raw,
        build,
        (amount) => binding.edit(
            (def) => SetTriggerEffectField(def, row.index, part.doIndex, count.field, amount),
        ),
    );
}

function countNodes(binding, row, part)
{
    const { count } = part;
    const isFormula = count.raw === Object(count.raw);
    const canFormula = count.field === effects.amountField;
    if (isFormula)
    {
        return amountFormulaNodes(binding, row, part);
    }
    return canFormula
        ? [countStepper(binding, row, part), ...amountFormulaNodes(binding, row, part)]
        : [countStepper(binding, row, part)];
}

function modifiesChoices()
{
    return SourceItemsOf(MODIFIES_SOURCE).map((item) => (
        {
            value: item.id,
            label: item.label,
        }
    ));
}

function modifiesButton(binding, row, part)
{
    const choices = modifiesChoices();
    const text = labelOf(choices, part.modifies) || triggerWords(wordIds.pickModifies);
    return styledValueButton(
        text,
        triggerWords(wordIds.modifiesTip),
        (anchor) => pickValue(
            anchor,
            choices,
            part.modifies,
            (modifies) => changeValue(
                binding,
                part.name,
                part.modifies,
                {
                    value: modifies,
                    shown: labelOf(choices, modifies),
                },
                () => binding.edit(
                    (def) => SetTriggerEffectField(
                        def,
                        row.index,
                        part.doIndex,
                        effectFields.modifies,
                        modifies,
                    ),
                ),
            ),
            wordIds.searchModifies,
        ),
    );
}

function attributeButton(binding, row, part)
{
    const text = part.attributeText || triggerWords(wordIds.pickAttribute);
    return styledValueButton(
        text,
        triggerWords(wordIds.attributeTip),
        (anchor) =>
        {
            const choices = AttributeChoices();
            pickValue(
                anchor,
                choices,
                part.attribute,
                (attribute) => changeValue(
                    binding,
                    part.name,
                    part.attribute,
                    {
                        value: attribute,
                        shown: labelOf(choices, attribute),
                    },
                    () => binding.edit(
                        (def) => SetTriggerEffectField(
                            def,
                            row.index,
                            part.doIndex,
                            effectFields.attribute,
                            attribute,
                        ),
                    ),
                ),
                wordIds.searchAttribute,
                RuleActionOptions(RulePickerIds.attribute, part.attribute),
            );
        },
        triggerClasses.attrPick,
    );
}

function durationButton(binding, row, part)
{
    const current = Boolean(part.thisTurn);
    const label = current
        ? triggerWords(wordIds.durationTurn)
        : triggerWords(wordIds.durationCombat);
    const nextLabel = current
        ? triggerWords(wordIds.durationCombat)
        : triggerWords(wordIds.durationTurn);
    const buttonClass = [
        inspector.classes.ctl,
        inspector.classes.val,
        triggerClasses.ctl,
        triggerClasses.durationPick,
    ].join(SPACE);
    const button = El(DomTag.Button, buttonClass, label);
    button.type = effects.buttonType;
    button.title = triggerWords(wordIds.durationSwitchTip, {
        tip: triggerWords(wordIds.durationTip),
        next: nextLabel,
    });
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        const next = !current;
        binding.edit((def) => SetTriggerEffectField(
            def,
            row.index,
            part.doIndex,
            effectFields.thisTurn,
            next,
        ));
        binding.announce(triggerWords(wordIds.changed, {
            [tokens.name]: part.name,
            [tokens.value]: nextLabel,
        }));
    });
    return button;
}

function statusParamButton(binding, row, part)
{
    const choices = StatusChoices();
    return styledValueButton(
        part.statusParamText || part.statusParam || triggerWords(wordIds.searchStatus),
        triggerWords(wordIds.searchStatus),
        (anchor) => pickValue(
            anchor,
            choices,
            part.statusParam,
            (status) => changeValue(
                binding,
                part.name,
                part.statusParam,
                {
                    value: status,
                    shown: labelOf(choices, status),
                },
                () => binding.edit((def) => SetTriggerStatus(def, row.index, part.doIndex, status)),
            ),
            wordIds.searchStatus,
            RuleActionOptions(RulePickerIds.status, part.statusParam),
        ),
    );
}

function stanceButton(binding, row, part)
{
    const text = part.stanceText || triggerWords(wordIds.pickStance);
    return styledValueButton(
        text,
        triggerWords(wordIds.stanceTip),
        (anchor) =>
        {
            const choices = StanceChoices();
            pickValue(
                anchor,
                choices,
                part.stance,
                (stance) => changeValue(
                    binding,
                    part.name,
                    part.stance,
                    {
                        value: stance,
                        shown: labelOf(choices, stance),
                    },
                    () => binding.edit(
                        (def) => SetTriggerEffectField(
                            def,
                            row.index,
                            part.doIndex,
                            effectFields.stance,
                            stance,
                        ),
                    ),
                ),
                wordIds.searchStance,
                RuleActionOptions(RulePickerIds.stance, part.stance),
            );
        },
    );
}

function cardButton(binding, row, part)
{
    const text = part.cardText || triggerWords(wordIds.pickCard);
    return styledValueButton(
        text,
        triggerWords(wordIds.cardTip),
        (anchor) =>
        {
            const choices = CardChoices();
            pickValue(
                anchor,
                choices,
                part.card,
                (cardId) => changeValue(
                    binding,
                    part.name,
                    part.card,
                    {
                        value: cardId,
                        shown: labelOf(choices, cardId),
                    },
                    () => binding.edit(
                        (def) => SetTriggerEffectField(
                            def,
                            row.index,
                            part.doIndex,
                            effectFields.card,
                            cardId,
                        ),
                    ),
                ),
                wordIds.searchCard,
            );
        },
    );
}

function pileButton(binding, row, part)
{
    const choices = triggersSection.piles.map((pile) => (
        {
            value: pile,
            label: StudioText([
                triggersSection.textPath,
                subPaths.piles,
                pile,
            ].join(pathSeparator)),
        }
    ));
    return styledValueButton(
        labelOf(choices, part.pile),
        triggerWords(wordIds.pileTip),
        (anchor) => pickValue(
            anchor,
            choices,
            part.pile,
            (pile) => changeValue(
                binding,
                part.name,
                part.pile,
                {
                    value: pile,
                    shown: labelOf(choices, pile),
                },
                () => binding.edit(
                    (def) => SetTriggerEffectField(
                        def,
                        row.index,
                        part.doIndex,
                        effectFields.pile,
                        pile,
                    ),
                ),
            ),
            wordIds.searchPile,
            { searchable: false },
        ),
    );
}

function targetButton(binding, row, part)
{
    const choices = TriggerTargetChoices(row.eventId);
    return styledValueButton(
        part.targetText,
        triggerWords(wordIds.targetTip),
        (anchor) => pickValue(
            anchor,
            choices,
            part.target,
            (target) => changeValue(
                binding,
                part.name,
                part.target,
                {
                    value: target,
                    shown: labelOf(choices, target),
                },
                () => binding.edit((def) => SetTriggerTarget(def, row.index, part.doIndex, target)),
            ),
            wordIds.searchTarget,
        ),
        triggerClasses.targetPick,
    );
}

function exhaustModeChoices()
{
    return [
        { value: exhaustModes.hand, label: triggerWords(wordIds.exhaustModeHand) },
        { value: exhaustModes.random, label: triggerWords(wordIds.exhaustModeRandom) },
        { value: exhaustModes.self, label: triggerWords(wordIds.exhaustModeSelf) },
    ];
}

function exhaustModeButton(binding, row, part)
{
    const choices = exhaustModeChoices();
    const button = styledValueButton(
        labelOf(choices, part.exhaustMode),
        triggerWords(wordIds.exhaustModeTip),
        (anchor) => pickValue(
            anchor,
            choices,
            part.exhaustMode,
            (mode) => changeValue(
                binding,
                part.name,
                part.exhaustMode,
                {
                    value: mode,
                    shown: labelOf(choices, mode),
                },
                () => binding.edit(
                    (def) => SetTriggerExhaustMode(def, row.index, part.doIndex, mode),
                ),
            ),
            wordIds.searchExhaustMode,
            { searchable: false },
        ),
        triggerClasses.exhaustModePick,
    );
    button.classList.toggle(triggersSection.onClass, part.exhaustMode === exhaustModes.self);
    return button;
}

function randomToggleButton(binding, row, part)
{
    const isRandom = Boolean(part.random);
    const label = isRandom
        ? triggerWords(wordIds.randomOn)
        : triggerWords(wordIds.randomOff);
    const button = ValueButton(
        label,
        triggerWords(wordIds.randomTip),
        () => binding.edit(
            (def) => SetTriggerEffectField(
                def,
                row.index,
                part.doIndex,
                effectFields.random,
                !isRandom,
            ),
        ),
    );
    button.classList.add(triggerClasses.ctl);
    button.classList.toggle(triggersSection.onClass, isRandom);
    return button;
}

function actionIconButton(glyph, title, onClick, extraClass = '', disabled = false)
{
    const btnClass = [triggerClasses.iconBtn, extraClass].filter(Boolean).join(SPACE);
    const button = El(DomTag.Button, btnClass, glyph);
    button.type = effects.buttonType;
    button.title = title;
    button.disabled = disabled;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick();
    });
    return button;
}

function paramControls(binding, row, part)
{
    const nodes = [];
    if (part.modifies !== null)
    {
        nodes.push(modifiesButton(binding, row, part));
    }
    if (part.attribute !== null)
    {
        nodes.push(attributeButton(binding, row, part));
    }
    if (part.statusParam !== null)
    {
        nodes.push(statusParamButton(binding, row, part));
    }
    if (part.stance !== null)
    {
        nodes.push(stanceButton(binding, row, part));
    }
    if (part.card !== null)
    {
        nodes.push(cardButton(binding, row, part));
    }
    if (part.count)
    {
        nodes.push(...countNodes(binding, row, part));
    }
    if (part.pile !== null)
    {
        nodes.push(pileButton(binding, row, part));
    }
    if (part.target !== null)
    {
        nodes.push(targetButton(binding, row, part));
    }
    if (part.thisTurn !== null)
    {
        nodes.push(durationButton(binding, row, part));
    }
    if (part.exhaustMode !== null)
    {
        nodes.push(exhaustModeButton(binding, row, part));
    }
    if (part.random !== null)
    {
        nodes.push(randomToggleButton(binding, row, part));
    }
    nodes.push(...ComposeControls(binding, row, part));
    return nodes;
}

/** Renders one editable effect row inside a trigger's THEN (DO) sub-list. */
export function TriggerEffectRowNode(binding, row, part, totalEffects)
{
    const line = El(DomTag.Div, triggerClasses.effectRow);
    line.dataset[dataKeys.triggerEffect] = String(part.doIndex);
    const controls = El(DomTag.Div, triggerClasses.effectParams);
    controls.append(
        effectTypeButton(binding, row, part),
        ...paramControls(binding, row, part),
    );
    if (part.count)
    {
        const amount = TriggerAmountButton(line, binding, row, part);
        if (amount)
        {
            controls.append(amount);
        }
    }
    const actions = El(DomTag.Div, triggerClasses.rowActions);
    if ((part.siblings ?? totalEffects) > 1)
    {
        actions.append(
            actionIconButton(
                MOVE_UP_GLYPH,
                triggerWords(wordIds.moveUpTip),
                () => binding.edit((def) => MoveTriggerEffect(def, row.index, part.doIndex, -1)),
                '',
                part.position === 0,
            ),
            actionIconButton(
                MOVE_DOWN_GLYPH,
                triggerWords(wordIds.moveDownTip),
                () => binding.edit((def) => MoveTriggerEffect(def, row.index, part.doIndex, 1)),
                '',
                part.position === (part.siblings ?? totalEffects) - 1,
            ),
        );
    }
    actions.append(
        actionIconButton(
            DUPLICATE_GLYPH,
            triggerWords(wordIds.duplicateEffectTip),
            () => binding.edit((def) => DuplicateTriggerEffect(def, row.index, part.doIndex)),
        ),
        actionIconButton(
            glyphs.remove,
            triggerWords(wordIds.removeEffectTip),
            () =>
            {
                binding.edit((def) => RemoveTriggerEffect(def, row.index, part.doIndex));
                binding.announce(triggerWords(wordIds.effectRemoved, { [tokens.name]: part.name }));
            },
            triggerClasses.danger,
        ),
    );
    line.append(controls, actions);
    const nested = ComposeChildren(binding, row, part, TriggerEffectRowNode);
    if (!nested)
    {
        return line;
    }
    const group = El(DomTag.Div, triggersSection.compose.classes.group);
    group.append(line, nested);
    return group;
}
