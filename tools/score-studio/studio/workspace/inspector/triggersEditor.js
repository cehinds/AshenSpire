// The structured Triggers editor, bound to whichever record it edits (a card or a custom tag).
// Separates every trigger cleanly into WHEN (event + CP badge + collapse), IF (conditions, tag
// filters, ALL/ANY combinator, per-chip NOT), LIMIT (cadence + numeric caps + optional Advanced),
// THEN (editable multi-effect list), and a live auto-text preview footer.
import { StudioText } from '../../../studioText.js';
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import triggerConfig from '../../config/cardTriggers.json' with { type: 'json' };
import { CombatStanceChoices, CombatStanceLabel } from '../../dynamicChoices.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { StatusChoices } from './effectsViewModel.js';
import { InlineNumberStepper } from './inlineNumberStepper.js';
import { AddLink, MutedLine, ValueButton } from './inspectorUi.js';
import { IsAutoText, SetAutoText } from './cardFieldEdits.js';
import { RuleActionOptions, RulePickerIds } from './ruleLinkAction.js';
import { TriggerEffectChoices } from './triggerEffectChoices.js';
import { TriggerEffectRowNode } from './triggerEffectRow.js';
import {
    AddConditionPredicate,
    AddTagFilter,
    AddTriggerEffect,
    AddTriggerTemplateTo,
    AddTriggerTo,
    ClampTriggerCount,
    DuplicateTriggerIn,
    MoveTriggerIn,
    RemoveIfPredicate,
    RemoveTriggerFrom,
    SetIfCombinator,
    SetTriggerAdvancedField,
    SetTriggerCadence,
    SetTriggerEffectField,
    SetTriggerEvent,
    SetTriggerLimitCount,
    SetTriggerTarget,
    ToggleIfPredicateNegation,
    TriggerTemplateChoices,
    UpdateIfPredicateField,
} from './triggersEdits.js';
import { TriggerEventChoices, TriggerRows } from './triggersModel.js';
import { UnwrapPredicate } from '../../triggerWords.js';

const {
    glyphs,
    attributes,
    effects,
    triggersSection,
} = inspector;
const {
    wordIds,
    tokens,
    pathSeparator,
    subPaths,
    chipUiIds,
    advancedUiIds,
    conditionGroupIds,
    conditionPlaceholderIds,
    filterKindWordIds,
    filterLabelJoin,
    glyphs: triggerGlyphs,
    presetChoices,
    cardTypes,
    conditionPrefixes,
    conditionPredicates,
    conditionBuilders,
    conditionRanges,
    combinatorMinConditions,
    limitInput,
    advancedControls,
    fallbackRecordId,
    onClass,
    warningConfig,
    classes: triggerClasses,
} = triggersSection;
const {
    text,
    cadenceModes,
    flags,
    advanced,
    filterPredicates,
} = triggerConfig;
const SPACE = effects.stepper.space;
const STRING_TYPE = text.types.string;
const MOVE_UP_GLYPH = triggerGlyphs.moveUp;
const MOVE_DOWN_GLYPH = triggerGlyphs.moveDown;
const DUPLICATE_GLYPH = triggerGlyphs.duplicate;
const COLLAPSED_GLYPH = triggerGlyphs.collapsed;
const EXPANDED_GLYPH = triggerGlyphs.expanded;
const WARNING_GLYPH = triggerGlyphs.warning;
const ADVANCED_GLYPH = triggerGlyphs.advanced;
const FULL_CHANCE_PCT = advanced.chance.fullPct;
const collapsedTriggers = new Set();
const openAdvancedTriggers = new Set();

const HP_PCT_CHOICES = Object.freeze(
    presetChoices.hpPct.map((pct) => (
        {
            value: pct,
            label: triggerWords(wordIds.pctLabel, { pct }),
        }
    )),
);
const EVERY_NTH_CHOICES = Object.freeze(
    presetChoices.everyNth.map((n) => (
        {
            value: n,
            label: triggerWords(wordIds.everyNthLabel, { n }),
        }
    )),
);
const CARD_TYPE_CHOICES = Object.freeze(
    cardTypes.map((type) => (
        {
            value: type,
            label: triggerSubWord(subPaths.cardTypes, type),
        }
    )),
);
const STACK_MIN_CHOICES = Object.freeze(
    presetChoices.stackMin.map((n) => (
        {
            value: n,
            label: triggerWords(wordIds.stackMinLabel, { n }),
        }
    )),
);

function joinClasses(...parts)
{
    return parts.filter(Boolean).join(SPACE);
}

function triggerWords(wordId, wordTokens)
{
    return StudioText([triggersSection.textPath, wordId].join(pathSeparator), wordTokens);
}

function triggerSubWord(subPath, wordId, wordTokens)
{
    const fullKey = [
        triggersSection.textPath,
        subPath,
        wordId,
    ].join(pathSeparator);
    return StudioText(fullKey, wordTokens);
}

function labelOf(choices, value)
{
    return choices.find((choice) => choice.value === value)?.label ?? String(value);
}

function triggerUiKey(binding, index)
{
    return `${binding.record?.id || fallbackRecordId}${effects.kindSeparator}${index}`;
}

function pick(anchor, choices, current, onPick, placeholderId, extraOptions = {})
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

function change(binding, name, current, picked, run)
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

function addTrigger(binding, eventId, featureValue)
{
    const eventLabel = labelOf(TriggerEventChoices(), eventId);
    binding.edit((def) => AddTriggerTo(def, eventId, featureValue));
    binding.announce(triggerWords(wordIds.added, { [tokens.name]: eventLabel }));
}

function pickEffectForNewTrigger(anchor, binding, eventId)
{
    const choices = TriggerEffectChoices();
    pick(
        anchor,
        choices,
        null,
        (featureValue) => addTrigger(binding, eventId, featureValue),
        wordIds.searchEffect,
        {
            grouped: true,
            rank: RankFeatureChoices,
        },
    );
}

function openAddTriggerPicker(anchor, binding)
{
    pick(
        anchor,
        TriggerEventChoices(),
        null,
        (eventId) => pickEffectForNewTrigger(anchor, binding, eventId),
        wordIds.searchEvent,
    );
}

function badge(labelId, toneClass)
{
    return El(DomTag.Span, joinClasses(triggerClasses.badge, toneClass), triggerWords(labelId));
}

function actionIconButton(glyph, title, onClick, extraClass = '', disabled = false)
{
    const button = El(DomTag.Button, joinClasses(triggerClasses.iconBtn, extraClass), glyph);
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

function limitSummaryText(row)
{
    const {
        mode,
        perTurn,
        perCombat,
    } = row.limit;
    if (mode === cadenceModes.perTurn)
    {
        return triggerWords(wordIds.summaryPerTurn, { count: perTurn });
    }
    if (mode === cadenceModes.perCombat)
    {
        return triggerWords(wordIds.summaryPerCombat, { count: perCombat });
    }
    if (mode === cadenceModes.both)
    {
        return triggerWords(wordIds.summaryBoth, {
            turn: perTurn,
            combat: perCombat,
        });
    }
    return triggerWords(wordIds.summaryUnlimited);
}

function cpBadge(row)
{
    if (row.cpDelta === null)
    {
        return null;
    }
    const sign = row.cpDelta > 0
        ? triggerGlyphs.plus
        : '';
    const text = triggerWords(wordIds.cpBadgeText, {
        sign,
        cp: row.cpDelta,
    });
    const node = El(DomTag.Span, triggerClasses.cpBadge, text);
    node.title = triggerWords(wordIds.cpBadgeTip);
    return node;
}

function eventButton(binding, row)
{
    const choices = TriggerEventChoices();
    const button = ValueButton(
        row.eventText,
        triggerWords(wordIds.eventTip),
        (anchor) => pick(
            anchor,
            choices,
            row.eventId,
            (eventId) => change(
                binding,
                row.eventText,
                row.eventId,
                {
                    value: eventId,
                    shown: labelOf(choices, eventId),
                },
                () => binding.edit((def) => SetTriggerEvent(def, row.index, eventId)),
            ),
            wordIds.searchEvent,
        ),
        true,
    );
    button.classList.add(triggerClasses.ctl, triggerClasses.eventPick);
    return button;
}

function triggerHeaderActions(binding, row, totalTriggers)
{
    const actions = El(DomTag.Div, triggerClasses.rowActions);
    const cp = cpBadge(row);
    if (cp)
    {
        actions.append(cp);
    }
    if (totalTriggers > 1)
    {
        actions.append(
            actionIconButton(
                MOVE_UP_GLYPH,
                triggerWords(wordIds.moveUpTip),
                () =>
                {
                    binding.edit((def) => MoveTriggerIn(def, row.index, -1));
                    binding.announce(triggerWords(
                        wordIds.reordered,
                        { [tokens.name]: row.eventText },
                    ));
                },
                '',
                row.index === 0,
            ),
            actionIconButton(
                MOVE_DOWN_GLYPH,
                triggerWords(wordIds.moveDownTip),
                () =>
                {
                    binding.edit((def) => MoveTriggerIn(def, row.index, 1));
                    binding.announce(triggerWords(
                        wordIds.reordered,
                        { [tokens.name]: row.eventText },
                    ));
                },
                '',
                row.index === totalTriggers - 1,
            ),
        );
    }
    actions.append(
        actionIconButton(
            DUPLICATE_GLYPH,
            triggerWords(wordIds.duplicateTip),
            () =>
            {
                binding.edit((def) => DuplicateTriggerIn(def, row.index));
                binding.announce(triggerWords(
                    wordIds.duplicated,
                    { [tokens.name]: row.eventText },
                ));
            },
        ),
        actionIconButton(
            glyphs.remove,
            triggerWords(wordIds.removeTip),
            () =>
            {
                binding.edit((def) => RemoveTriggerFrom(def, row.index));
                binding.announce(triggerWords(wordIds.removed, { [tokens.name]: row.eventText }));
            },
            triggerClasses.danger,
        ),
    );
    return actions;
}

function whenSection(binding, row, totalTriggers, isCollapsed, toggleCollapse)
{
    const section = El(DomTag.Div, triggerClasses.sectionWhen);
    const leftGroup = El(DomTag.Div, triggerClasses.whenLead);
    const collapseBtn = actionIconButton(
        isCollapsed
            ? COLLAPSED_GLYPH
            : EXPANDED_GLYPH,
        isCollapsed
            ? triggerWords(wordIds.expandTrigger)
            : triggerWords(wordIds.collapseTrigger),
        toggleCollapse,
        triggerClasses.collapseBtn,
    );
    leftGroup.append(collapseBtn, badge(wordIds.whenLabel, triggerClasses.toneWhen));
    const center = El(DomTag.Div, triggerClasses.whenMain);
    center.append(eventButton(binding, row));
    if (isCollapsed)
    {
        const countWord = row.effects.length === 1
            ? triggerWords(wordIds.effectCountOne)
            : triggerWords(wordIds.effectCountMany, { count: row.effects.length });
        const metaParts = [countWord];
        if (row.conditions?.length)
        {
            const combo = row.conditions.length > 1
                ? (row.combinator === filterPredicates.any
                    ? triggerWords(wordIds.summaryAny)
                    : triggerWords(wordIds.summaryAll))
                : '';
            metaParts.push(triggerWords(wordIds.summaryIf, {
                count: row.conditions.length,
                combo,
            }));
        }
        if (row.advanced?.chancePct < FULL_CHANCE_PCT)
        {
            metaParts.push(triggerWords(wordIds.summaryChance, { pct: row.advanced.chancePct }));
        }
        metaParts.push(limitSummaryText(row));
        const sep = triggerWords(wordIds.summarySeparator);
        center.append(El(DomTag.Span, triggerClasses.collapsedMeta, metaParts.join(sep)));
    }
    section.append(
        leftGroup,
        center,
        triggerHeaderActions(binding, row, totalTriggers),
    );
    return section;
}

function filterKindChoices()
{
    return Object.keys(filterKindWordIds).map((kind) => (
        {
            value: kind,
            label: triggerWords(filterKindWordIds[kind]),
        }
    ));
}

function pickFilterTag(anchor, binding, row, kind)
{
    pick(
        anchor,
        binding.tagChoices(),
        null,
        (tag) => binding.edit((def) => AddTagFilter(def, row.index, kind, tag)),
        wordIds.searchTag,
        RuleActionOptions(RulePickerIds.tag, null),
    );
}

function clampConditionValue(range, raw)
{
    return Math.max(
        range.min,
        Math.min(range.max, Math.round(Number(raw) || range.default)),
    );
}

function conditionPickerChoices()
{
    const quickGroup = triggerSubWord(subPaths.conditionGroups, conditionGroupIds.quick);
    const paramGroup = triggerSubWord(subPaths.conditionGroups, conditionGroupIds.parameterized);
    const presets = (triggersSection.conditionPresets || []).map((preset) => (
        {
            value: `${conditionPrefixes.preset}${preset.id}`,
            label: triggerSubWord(subPaths.conditions, preset.id),
            group: quickGroup,
            predicate: preset.predicate,
        }
    ));
    const builders = conditionBuilders.map((entry) => (
        {
            value: `${conditionPrefixes.builder}${entry.id}`,
            label: triggerSubWord(subPaths.conditionBuilders, entry.id),
            group: paramGroup,
        }
    ));
    return [...builders, ...presets];
}

function handleConditionBuilder(anchor, binding, row, builderId)
{
    const spec = conditionBuilders.find((entry) => entry.id === builderId);
    if (!spec)
    {
        return;
    }
    if (spec.predicate === conditionPredicates.hasStatus)
    {
        pick(
            anchor,
            StatusChoices(),
            null,
            (status) => binding.edit((def) => AddConditionPredicate(def, row.index, {
                p: spec.predicate,
                of: spec.of,
                status,
            })),
            wordIds.searchStatus,
            RuleActionOptions(RulePickerIds.status, null),
        );
        return;
    }
    if (spec.predicate === conditionPredicates.inStance)
    {
        pick(
            anchor,
            CombatStanceChoices(),
            null,
            (stance) => binding.edit((def) => AddConditionPredicate(def, row.index, {
                p: spec.predicate,
                stance,
                of: spec.of,
            })),
            wordIds.searchStance,
            RuleActionOptions(RulePickerIds.stance, null),
        );
        return;
    }
    if (spec.predicate === conditionPredicates.hpBelowPct)
    {
        const range = conditionRanges.hpPct;
        ValuePicker(
            anchor,
            HP_PCT_CHOICES,
            range.default,
            (pct) => binding.edit((def) => AddConditionPredicate(def, row.index, {
                p: spec.predicate,
                of: spec.of,
                pct: clampConditionValue(range, pct),
            })),
            {
                allowNumber: true,
                range,
                placeholder: triggerSubWord(
                    subPaths.conditionPlaceholders,
                    conditionPlaceholderIds.hpPct,
                    range,
                ),
            },
        );
        return;
    }
    if (spec.predicate === conditionPredicates.everyNthCardThisCombat)
    {
        const range = conditionRanges.everyNth;
        ValuePicker(
            anchor,
            EVERY_NTH_CHOICES,
            range.default,
            (n) => binding.edit((def) => AddConditionPredicate(def, row.index, {
                p: spec.predicate,
                n: clampConditionValue(range, n),
            })),
            {
                allowNumber: true,
                range,
                placeholder: triggerSubWord(
                    subPaths.conditionPlaceholders,
                    conditionPlaceholderIds.everyNth,
                    range,
                ),
            },
        );
    }
}

function chipParamButton(text, title, onOpen)
{
    const btn = El(DomTag.Button, triggerClasses.chipParam, text);
    btn.type = effects.buttonType;
    btn.title = title;
    btn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onOpen(btn);
    });
    return btn;
}

function chipWord(id)
{
    return triggerSubWord(subPaths.chipUi, id);
}

function chipBodyNodes(binding, row, item)
{
    const { inner } = UnwrapPredicate(item.predicate);
    if (item.isTagFilter)
    {
        return [
            El(
                DomTag.Span,
                triggerClasses.chipPrefix,
                `${triggerWords(filterKindWordIds[item.kind])}${filterLabelJoin}`,
            ),
            chipParamButton(item.tag, chipWord(chipUiIds.changeTagTip), (anchor) => pick(
                anchor,
                binding.tagChoices(),
                item.tag,
                (tag) => binding.edit(
                    (def) => UpdateIfPredicateField(def, row.index, item.position, { tag }),
                ),
                wordIds.searchTag,
                RuleActionOptions(RulePickerIds.tag, item.tag),
            )),
        ];
    }
    if (inner?.p === conditionPredicates.hasStatus && inner.status)
    {
        const subject = inner.of === conditionPredicates.target
            ? chipWord(chipUiIds.targetHas)
            : chipWord(chipUiIds.youHave);
        const statusChoices = StatusChoices();
        const statusText = labelOf(statusChoices, inner.status);
        const minRange = conditionRanges.minStacks;
        const minVal = Number.isInteger(inner.atLeast) && inner.atLeast > minRange.default
            ? inner.atLeast
            : minRange.default;
        return [
            El(DomTag.Span, triggerClasses.chipPrefix, subject),
            chipParamButton(statusText, chipWord(chipUiIds.changeStatusTip), (anchor) => pick(
                anchor,
                statusChoices,
                inner.status,
                (status) => binding.edit(
                    (def) => UpdateIfPredicateField(def, row.index, item.position, { status }),
                ),
                wordIds.searchStatus,
                RuleActionOptions(RulePickerIds.status, inner.status),
            )),
            chipParamButton(
                triggerWords(wordIds.stackMinCompact, { n: minVal }),
                chipWord(chipUiIds.changeMinStacksTip),
                (anchor) => ValuePicker(
                    anchor,
                    STACK_MIN_CHOICES,
                    minVal,
                    (val) => binding.edit((def) => UpdateIfPredicateField(
                        def,
                        row.index,
                        item.position,
                        { atLeast: clampConditionValue(minRange, val) },
                    )),
                    {
                        allowNumber: true,
                        range: minRange,
                        placeholder: triggerSubWord(
                            subPaths.conditionPlaceholders,
                            conditionPlaceholderIds.minStacks,
                        ),
                    },
                ),
            ),
        ];
    }
    if (inner?.p === conditionPredicates.inStance && inner.stance)
    {
        return [
            El(DomTag.Span, triggerClasses.chipPrefix, chipWord(chipUiIds.inPrefix)),
            chipParamButton(
                CombatStanceLabel(inner.stance),
                chipWord(chipUiIds.changeStanceTip),
                (anchor) => pick(
                    anchor,
                    CombatStanceChoices(),
                    inner.stance,
                    (stance) => binding.edit(
                        (def) => UpdateIfPredicateField(def, row.index, item.position, { stance }),
                    ),
                    wordIds.searchStance,
                    RuleActionOptions(RulePickerIds.stance, inner.stance),
                ),
            ),
        ];
    }
    if (inner?.p === conditionPredicates.hpBelowPct && Number.isFinite(inner.pct))
    {
        const range = conditionRanges.hpPct;
        const subject = inner.of === conditionPredicates.target
            ? chipWord(chipUiIds.targetHpPrefix)
            : chipWord(chipUiIds.yourHpPrefix);
        return [
            El(DomTag.Span, triggerClasses.chipPrefix, subject),
            chipParamButton(
                triggerWords(wordIds.pctLabel, { pct: inner.pct }),
                chipWord(chipUiIds.changeHpPctTip),
                (anchor) => ValuePicker(
                    anchor,
                    HP_PCT_CHOICES,
                    inner.pct,
                    (pct) => binding.edit((def) => UpdateIfPredicateField(
                        def,
                        row.index,
                        item.position,
                        { pct: clampConditionValue(range, pct) },
                    )),
                    {
                        allowNumber: true,
                        range,
                        placeholder: triggerSubWord(
                            subPaths.conditionPlaceholders,
                            conditionPlaceholderIds.hpPctShort,
                            range,
                        ),
                    },
                ),
            ),
        ];
    }
    if (inner?.p === conditionPredicates.everyNthCardThisCombat && Number.isFinite(inner.n))
    {
        const range = conditionRanges.everyNth;
        return [
            El(DomTag.Span, triggerClasses.chipPrefix, chipWord(chipUiIds.everyPrefix)),
            chipParamButton(
                `${inner.n}`,
                chipWord(chipUiIds.changeIntervalTip),
                (anchor) => ValuePicker(
                anchor,
                EVERY_NTH_CHOICES,
                inner.n,
                (n) => binding.edit((def) => UpdateIfPredicateField(
                    def,
                    row.index,
                    item.position,
                    { n: clampConditionValue(range, n) },
                )),
                {
                    allowNumber: true,
                    range,
                    placeholder: triggerSubWord(
                        subPaths.conditionPlaceholders,
                        conditionPlaceholderIds.everyNthShort,
                    ),
                },
            )),
            El(DomTag.Span, triggerClasses.chipPrefix, chipWord(chipUiIds.cardsSuffix)),
        ];
    }
    if (inner?.p === conditionPredicates.cardTypeIs && inner.type)
    {
        return [
            El(DomTag.Span, triggerClasses.chipPrefix, chipWord(chipUiIds.cardIsPrefix)),
            chipParamButton(
                labelOf(CARD_TYPE_CHOICES, inner.type),
                chipWord(chipUiIds.changeCardTypeTip),
                (anchor) => pick(
                    anchor,
                    CARD_TYPE_CHOICES,
                    inner.type,
                    (type) => binding.edit(
                        (def) => UpdateIfPredicateField(def, row.index, item.position, { type }),
                    ),
                    wordIds.searchCondition,
                    { searchable: false },
                ),
            ),
        ];
    }
    return [El(DomTag.Span, triggerClasses.chipLabel, item.label)];
}

function conditionChip(binding, row, item)
{
    const chipClass = item.negated
        ? joinClasses(triggerClasses.chip, triggerClasses.chipNegated)
        : triggerClasses.chip;
    const chip = El(DomTag.Span, chipClass);
    const notClass = item.negated
        ? joinClasses(triggerClasses.chipNot, onClass)
        : triggerClasses.chipNot;
    const notBtn = El(DomTag.Button, notClass, chipWord(chipUiIds.notLabel));
    notBtn.type = effects.buttonType;
    notBtn.title = item.negated
        ? chipWord(chipUiIds.notOnTip)
        : chipWord(chipUiIds.notOffTip);
    notBtn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        binding.edit((def) => ToggleIfPredicateNegation(def, row.index, item.position));
    });
    chip.append(notBtn, ...chipBodyNodes(binding, row, item));
    const remove = El(DomTag.Button, triggerClasses.chipRemove, glyphs.remove);
    remove.type = effects.buttonType;
    remove.title = item.isTagFilter
        ? triggerWords(wordIds.removeFilterTip)
        : triggerWords(wordIds.removeConditionTip);
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        binding.edit((def) => RemoveIfPredicate(def, row.index, item.position));
    });
    chip.append(remove);
    return chip;
}

function addFilterButton(binding, row)
{
    const button = ValueButton(
        triggerWords(wordIds.addFilter),
        triggerWords(wordIds.addFilterTip),
        (anchor) => pick(
            anchor,
            filterKindChoices(),
            null,
            (kind) => pickFilterTag(anchor, binding, row, kind),
            wordIds.searchFilterKind,
        ),
    );
    button.classList.add(triggerClasses.ctl, triggerClasses.addChip);
    return button;
}

function addConditionButton(binding, row)
{
    const choices = conditionPickerChoices();
    const button = ValueButton(
        triggerWords(wordIds.addCondition),
        triggerWords(wordIds.addConditionTip),
        (anchor) => pick(
            anchor,
            choices,
            null,
            (pickedValue) =>
            {
                if (pickedValue.startsWith(conditionPrefixes.builder))
                {
                    handleConditionBuilder(
                        anchor,
                        binding,
                        row,
                        pickedValue.slice(conditionPrefixes.builder.length),
                    );
                    return;
                }
                const preset = choices.find((choice) => choice.value === pickedValue);
                if (preset?.predicate)
                {
                    binding.edit((def) => AddConditionPredicate(def, row.index, preset.predicate));
                }
            },
            wordIds.searchCondition,
            { grouped: true },
        ),
    );
    button.classList.add(triggerClasses.ctl, triggerClasses.addChip);
    return button;
}

function combinatorToggleButton(binding, row)
{
    const isAny = row.combinator === filterPredicates.any;
    const nextCombinator = isAny
        ? filterPredicates.join
        : filterPredicates.any;
    const button = ValueButton(
        isAny
            ? chipWord(chipUiIds.matchAny)
            : chipWord(chipUiIds.matchAll),
        chipWord(chipUiIds.combinatorTip),
        () => binding.edit((def) => SetIfCombinator(def, row.index, nextCombinator)),
    );
    button.classList.add(triggerClasses.ctl, triggerClasses.combinatorBtn);
    if (isAny)
    {
        button.classList.add(onClass);
    }
    return button;
}

function ifSection(binding, row)
{
    const section = El(DomTag.Div, triggerClasses.sectionIf);
    const items = El(DomTag.Div, triggerClasses.chipList);
    if (row.conditions.length >= combinatorMinConditions)
    {
        items.append(combinatorToggleButton(binding, row));
    }
    items.append(
        ...row.conditions.map((item) => conditionChip(binding, row, item)),
        addFilterButton(binding, row),
        addConditionButton(binding, row),
    );
    section.append(
        badge(wordIds.ifLabel, triggerClasses.toneIf),
        items,
    );
    return section;
}

function cadenceChoices()
{
    return [
        { value: cadenceModes.unlimited, label: triggerWords(wordIds.cadenceUnlimited) },
        { value: cadenceModes.perTurn, label: triggerWords(wordIds.cadencePerTurn) },
        { value: cadenceModes.perCombat, label: triggerWords(wordIds.cadencePerCombat) },
        { value: cadenceModes.both, label: triggerWords(wordIds.cadenceBoth) },
    ];
}

function limitNumberControl(binding, row, field, currentValue, prefixId, suffixId, ariaId)
{
    const wrap = El(DomTag.Span, triggerClasses.limitField);
    const input = El(DomTag.Input, triggerClasses.limitInput);
    const limitRange = triggersSection.ranges[limitInput.rangeKey];
    input.type = limitInput.type;
    input.min = String(limitRange.min);
    input.max = String(limitRange.max);
    input.step = limitInput.step;
    input.value = String(currentValue);
    input.dataset[limitInput.dataField] = field;
    input.setAttribute(DomAttr.ariaLabel, triggerWords(ariaId));
    let committed = false;
    const commit = () =>
    {
        if (committed)
        {
            return;
        }
        const next = ClampTriggerCount(limitInput.rangeKey, input.value);
        input.value = String(next);
        if (next === currentValue)
        {
            return;
        }
        committed = true;
        binding.edit((def) => SetTriggerLimitCount(def, row.index, field, next));
        binding.announce(triggerWords(wordIds.changed, {
            [tokens.name]: triggerWords(ariaId),
            [tokens.value]: String(next),
        }));
    };
    input.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
    input.addEventListener(DomEvent.Change, commit);
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            commit();
        }
    });
    wrap.append(
        El(DomTag.Span, triggerClasses.limitText, triggerWords(prefixId)),
        input,
        El(DomTag.Span, triggerClasses.limitText, triggerWords(suffixId)),
    );
    return wrap;
}

function advWord(id)
{
    return triggerSubWord(subPaths.advancedUi, id);
}

function highlightToggle(binding, row)
{
    const toggle = ValueButton(
        advWord(advancedUiIds.highlightLabel),
        advWord(advancedUiIds.highlightTip),
        () => binding.edit(
            (def) => SetTriggerAdvancedField(
                def,
                row.index,
                advancedControls.highlight.field,
                !row.advanced.highlight,
            ),
        ),
    );
    toggle.classList.add(triggerClasses.ctl);
    if (row.advanced.highlight)
    {
        toggle.classList.add(onClass);
    }
    return toggle;
}

function advancedTextField(binding, row, control, labelId, tipId, current)
{
    const field = El(DomTag.Span, triggerClasses.advField);
    const input = El(DomTag.Input, triggerClasses.advText);
    input.type = advancedControls.textInputType;
    input.value = current;
    input.title = advWord(tipId);
    input.setAttribute(DomAttr.ariaLabel, advWord(labelId));
    input.addEventListener(
        DomEvent.Change,
        () => binding.edit(
            (def) => SetTriggerAdvancedField(def, row.index, control.field, input.value),
        ),
    );
    field.append(
        El(DomTag.Span, triggerClasses.limitText, advWord(labelId)),
        input,
    );
    return field;
}

function advancedDrawer(binding, row)
{
    const drawer = El(DomTag.Div, triggerClasses.advancedDrawer);
    const {
        chance,
        limitPerAction,
        priority,
    } = advancedControls;
    const chanceField = El(DomTag.Span, triggerClasses.advField);
    chanceField.append(
        El(DomTag.Span, triggerClasses.limitText, advWord(advancedUiIds.chanceLabel)),
        InlineNumberStepper({
            value: row.advanced.chancePct,
            range: { min: chance.min, max: chance.max },
            title: advWord(advancedUiIds.chanceTip),
            ariaLabel: advWord(advancedUiIds.chanceAria),
            onChange: (pct) => binding.edit(
                (def) => SetTriggerAdvancedField(def, row.index, chance.field, pct),
            ),
        }),
    );
    const perActionField = El(DomTag.Span, triggerClasses.advField);
    perActionField.append(
        El(DomTag.Span, triggerClasses.limitText, advWord(advancedUiIds.perActionLabel)),
        InlineNumberStepper({
            value: row.advanced.limitPerAction ?? limitPerAction.default,
            range: { min: limitPerAction.min, max: limitPerAction.max },
            title: advWord(advancedUiIds.perActionTip),
            ariaLabel: advWord(advancedUiIds.perActionAria),
            onChange: (val) => binding.edit(
                (def) => SetTriggerAdvancedField(def, row.index, limitPerAction.field, val),
            ),
        }),
    );
    const priorityField = El(DomTag.Span, triggerClasses.advField);
    priorityField.append(
        El(DomTag.Span, triggerClasses.limitText, advWord(advancedUiIds.priorityLabel)),
        InlineNumberStepper({
            value: row.advanced.priority,
            range: { min: priority.min, max: priority.max },
            signed: true,
            title: advWord(advancedUiIds.priorityTip),
            ariaLabel: advWord(advancedUiIds.priorityAria),
            onChange: (val) => binding.edit(
                (def) => SetTriggerAdvancedField(def, row.index, priority.field, val),
            ),
        }),
    );
    drawer.append(
        advancedTextField(
            binding,
            row,
            advancedControls.name,
            advancedUiIds.nameLabel,
            advancedUiIds.nameTip,
            row.advanced.name,
        ),
        advancedTextField(
            binding,
            row,
            advancedControls.text,
            advancedUiIds.textLabel,
            advancedUiIds.textTip,
            row.advanced.textTemplate,
        ),
        chanceField,
        perActionField,
        priorityField,
        highlightToggle(binding, row),
    );
    return drawer;
}

function limitSection(binding, row, advOpen, toggleAdv)
{
    const section = El(DomTag.Div, triggerClasses.sectionLimit);
    const choices = cadenceChoices();
    const {
        mode,
        perTurn,
        perCombat,
    } = row.limit;
    const cadenceBtn = ValueButton(
        labelOf(choices, mode),
        triggerWords(wordIds.cadenceTip),
        (anchor) => pick(
            anchor,
            choices,
            mode,
            (nextMode) => change(
                binding,
                triggerWords(wordIds.limitLabel),
                mode,
                {
                    value: nextMode,
                    shown: labelOf(choices, nextMode),
                },
                () => binding.edit((def) => SetTriggerCadence(def, row.index, nextMode)),
            ),
            wordIds.searchCadence,
            { searchable: false },
        ),
        true,
    );
    cadenceBtn.classList.add(triggerClasses.ctl, triggerClasses.cadencePick);
    const controls = El(DomTag.Div, triggerClasses.limitControls);
    controls.append(cadenceBtn);
    if (perTurn !== null)
    {
        controls.append(limitNumberControl(
            binding,
            row,
            flags.perTurn,
            perTurn,
            wordIds.maxPerTurnPrefix,
            wordIds.maxPerTurnSuffix,
            wordIds.limitPerTurnAria,
        ));
    }
    if (perCombat !== null)
    {
        controls.append(limitNumberControl(
            binding,
            row,
            flags.perCombat,
            perCombat,
            wordIds.maxPerCombatPrefix,
            wordIds.maxPerCombatSuffix,
            wordIds.limitPerCombatAria,
        ));
    }
    const advDetail = row.advanced.chancePct < FULL_CHANCE_PCT
        ? triggerWords(wordIds.pctLabel, { pct: row.advanced.chancePct })
        : advWord(advancedUiIds.toggleShort);
    const advLabel = row.advanced.hasAny
        ? joinClasses(ADVANCED_GLYPH, advDetail)
        : ADVANCED_GLYPH;
    const advBtn = ValueButton(
        advLabel,
        advWord(advancedUiIds.toggleTip),
        toggleAdv,
    );
    advBtn.classList.add(triggerClasses.ctl, triggerClasses.advToggle);
    if (advOpen || row.advanced.hasAny)
    {
        advBtn.classList.add(onClass);
    }
    controls.append(advBtn);
    const body = El(DomTag.Div, triggerClasses.limitBody);
    body.append(controls);
    if (advOpen)
    {
        body.append(advancedDrawer(binding, row));
    }
    section.append(
        badge(wordIds.limitLabel, triggerClasses.toneLimit),
        body,
    );
    return section;
}

function addEffectButton(binding, row)
{
    const button = ValueButton(
        triggerWords(wordIds.addEffect),
        triggerWords(wordIds.addEffectTip),
        (anchor) =>
        {
            const choices = TriggerEffectChoices();
            pick(
                anchor,
                choices,
                null,
                (featureValue) =>
                {
                    binding.edit((def) => AddTriggerEffect(def, row.index, featureValue));
                    binding.announce(triggerWords(wordIds.effectAdded, {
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
    );
    button.classList.add(triggerClasses.ctl, triggerClasses.addEffect);
    return button;
}

function doSection(binding, row)
{
    const section = El(DomTag.Div, triggerClasses.sectionDo);
    const header = El(DomTag.Div, triggerClasses.doHead);
    header.append(
        badge(wordIds.doLabel, triggerClasses.toneDo),
        addEffectButton(binding, row),
    );
    const list = El(DomTag.Div, triggerClasses.effectsList);
    if (row.effects.length)
    {
        list.append(...row.effects.map(
            (part) => TriggerEffectRowNode(binding, row, part, row.effects.length),
        ));
    }
    else
    {
        list.append(MutedLine(triggerWords(wordIds.noEffects)));
    }
    section.append(header, list);
    return section;
}

function runWarningFix(binding, row, fix)
{
    if (!fix)
    {
        return;
    }
    const { actions } = warningConfig;
    if (fix.action === actions.addEffect)
    {
        binding.edit((def) => AddTriggerEffect(def, row.index, fix.featureValue));
        return;
    }
    if (fix.action === actions.setTarget)
    {
        binding.edit((def) => SetTriggerTarget(def, row.index, fix.doIndex, fix.target));
        return;
    }
    if (fix.action === actions.setField)
    {
        binding.edit((def) => SetTriggerEffectField(
            def,
            row.index,
            fix.doIndex,
            fix.field,
            fix.value,
        ));
    }
}

function warningsBanner(binding, row)
{
    if (!row.warnings?.length)
    {
        return null;
    }
    const wrap = El(DomTag.Div, triggerClasses.warnings);
    for (const warning of row.warnings)
    {
        const line = El(DomTag.Div, triggerClasses.warningRow);
        const warnText = joinClasses(WARNING_GLYPH, warning.message);
        line.append(El(DomTag.Span, triggerClasses.warningText, warnText));
        if (warning.fixLabel && warning.fix)
        {
            const fixBtn = El(DomTag.Button, triggerClasses.warningFix, warning.fixLabel);
            fixBtn.type = effects.buttonType;
            fixBtn.addEventListener(DomEvent.Click, (event) =>
            {
                event.stopPropagation();
                runWarningFix(binding, row, warning.fix);
            });
            line.append(fixBtn);
        }
        wrap.append(line);
    }
    return wrap;
}

function previewFooter(row)
{
    if (!row.previewText)
    {
        return null;
    }
    const footer = El(DomTag.Div, triggerClasses.previewLine, row.previewText);
    footer.title = triggerWords(wordIds.previewFooterTip);
    return footer;
}

function triggerBlock(binding, row, totalTriggers)
{
    const block = El(DomTag.Div, triggerClasses.block);
    block.dataset[attributes.trigger] = String(row.index);
    const key = triggerUiKey(binding, row.index);
    const renderInside = () =>
    {
        const isCollapsed = collapsedTriggers.has(key);
        const advOpen = openAdvancedTriggers.has(key);
        block.classList.toggle(triggerClasses.collapsed, isCollapsed);
        const parts = [
            whenSection(binding, row, totalTriggers, isCollapsed, () =>
            {
                if (collapsedTriggers.has(key))
                {
                    collapsedTriggers.delete(key);
                }
                else
                {
                    collapsedTriggers.add(key);
                }
                renderInside();
            }),
        ];
        if (!isCollapsed)
        {
            parts.push(
                ifSection(binding, row),
                limitSection(binding, row, advOpen, () =>
                {
                    if (openAdvancedTriggers.has(key))
                    {
                        openAdvancedTriggers.delete(key);
                    }
                    else
                    {
                        openAdvancedTriggers.add(key);
                    }
                    renderInside();
                }),
                doSection(binding, row),
            );
            const warn = warningsBanner(binding, row);
            if (warn)
            {
                parts.push(warn);
            }
            const preview = previewFooter(row);
            if (preview)
            {
                parts.push(preview);
            }
        }
        block.replaceChildren(...parts);
    };
    renderInside();
    return block;
}

function openTemplatesPicker(anchor, binding)
{
    const choices = TriggerTemplateChoices();
    ValuePicker(
        anchor,
        choices,
        null,
        (templateId) =>
        {
            const picked = choices.find((choice) => choice.value === templateId);
            binding.edit((def) => AddTriggerTemplateTo(def, templateId));
            binding.announce(triggerWords(wordIds.added, {
                [tokens.name]: picked?.label || templateId,
            }));
        },
        { placeholder: triggerWords(wordIds.searchTemplates) },
    );
}

function customTextSyncNotice(binding)
{
    const record = binding.record;
    if (!record || typeof record.textTemplate !== STRING_TYPE || !record.id)
    {
        return null;
    }
    if (IsAutoText(record))
    {
        return null;
    }
    const bar = El(DomTag.Div, triggerClasses.customTextNotice);
    bar.append(El(
        DomTag.Span,
        triggerClasses.customTextMsg,
        triggerWords(wordIds.customTextNotice),
    ));
    const btn = El(DomTag.Button, triggerClasses.customTextBtn, triggerWords(wordIds.switchToAuto));
    btn.type = effects.buttonType;
    btn.title = triggerWords(wordIds.switchToAutoTip);
    btn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        SetAutoText(record.id, true);
        binding.announce(triggerWords(wordIds.switchedToAuto));
    });
    bar.append(btn);
    return bar;
}

function footerAddBar(binding)
{
    const bar = El(DomTag.Div, triggerClasses.footerBar);
    const addBtn = ValueButton(
        triggerWords(wordIds.add),
        triggerWords(wordIds.addTip),
        (anchor) => openAddTriggerPicker(anchor, binding),
    );
    addBtn.classList.add(triggerClasses.ctl, triggerClasses.addFooter);
    const tplBtn = ValueButton(
        triggerWords(wordIds.templatesLabel),
        triggerWords(wordIds.templatesTip),
        (anchor) => openTemplatesPicker(anchor, binding),
        true,
    );
    tplBtn.classList.add(triggerClasses.ctl, triggerClasses.templatesBtn);
    bar.append(addBtn, tplBtn);
    return bar;
}

/** The + Add trigger link of a Triggers section header for the binding. */
export function TriggersAddLink(binding)
{
    return AddLink(
        triggerWords(wordIds.add),
        triggerWords(wordIds.addTip),
        (anchor) => openAddTriggerPicker(anchor, binding),
    );
}

/** The hover text and the action of the add-trigger control, for a header with its own button. */
export function TriggersAddAction(binding)
{
    return {
        tip: triggerWords(wordIds.addTip),
        run: (anchor) => openAddTriggerPicker(anchor, binding),
    };
}

/** The Templates picker button, for a header that holds Add and Templates itself. */
export function TriggersTemplatesButton(binding)
{
    const button = ValueButton(
        triggerWords(wordIds.templatesLabel),
        triggerWords(wordIds.templatesTip),
        (anchor) => openTemplatesPicker(anchor, binding),
        true,
    );
    button.classList.add(triggerClasses.ctl, triggerClasses.templatesBtn);
    return button;
}

/**
 * Structured WHEN / IF / LIMIT / THEN trigger blocks for the bound record. `footer: false`
 * leaves out the empty line and the Add / Templates bar, for a header that holds them.
 */
export function TriggerRowNodes(binding, { footer = true } = {})
{
    const list = TriggerRows(binding.record);
    if (!list.length)
    {
        return footer
            ? [
                MutedLine(triggerWords(wordIds.none)),
                footerAddBar(binding),
            ]
            : [];
    }
    const notice = customTextSyncNotice(binding);
    const nodes = list.map((row) => triggerBlock(binding, row, list.length));
    if (notice)
    {
        nodes.push(notice);
    }
    if (footer)
    {
        nodes.push(footerAddBar(binding));
    }
    return nodes;
}
