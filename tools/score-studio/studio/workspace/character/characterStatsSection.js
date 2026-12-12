// Section 3 of the Character Inspector: Starting Level (and Enemy Level Range), editable
// schema-driven attributes with budget readout, and live Derived Stats + formula breakdown.
import {
    BREAKDOWN_LINE_BREAK,
    BreakdownText,
} from './characterBreakdown.js';
import {
    AttributeStack,
    LoadoutModifiers,
} from './characterModifiers.js';
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { ActiveAttributes } from '../../../../../src/model/attributeCatalog.js';
import { ProjectAttributeSense } from '../../projectAttributeSense.js';
import { resolvedRuleRow, ruleWeights } from '../../../../../src/model/derivedStats.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { studioRegistries } from '../../studioCore.js';
import { RevealPane } from '../hosted/revealPane.js';
import { RuleGateOpen } from '../../../engineAdapter.js';
import { ProjectPreviewRegistries } from '../../projectItemPreview.js';
import { state } from '../../studioState.js';
import {
    OffFeatureKinds,
    OpenProjectHidden,
} from '../../features/offFeatureFilter.js';
import {
    ComputeCharacterDerivedStats,
    EffectiveCharacterAttributes,
} from './characterDerivedStats.js';
import { PatchCharacter, StockCharacterSnapshot } from './characterModel.js';
import { RedrawInspector } from '../inspector/inspectorRedraw.js';
import { ActionButton, SectionCard, TextOf } from './characterUiHelpers.js';

const {
    numbers: ciNums,
    flags: ciFlags,
    attributes,
    classes,
    glyphs,
    panes,
    combatScalingChannels,
    attributeKeys,
    attributeShortKeys,
    derivedStatGroups,
    derivedRuleIds,
    defaults,
    separators,
    strings,
} = config;
const { stats: sKeys, sections: secKeys } = textKeys;
const previewLevelByCharacter = new Map();
let breakdownOpen = ciFlags.no;

function clamp(value, min, max)
{
    return Math.min(max, Math.max(min, Math.round(Number(value) || ciNums.zero)));
}

function formulaLine(entry)
{
    return [
        TextOf(sKeys.formulaBase, { value: entry.base }),
        TextOf(sKeys.formulaAttr, { value: entry.attrBonus }),
        TextOf(sKeys.formulaLevel, { value: entry.levelBonus }),
        TextOf(sKeys.formulaGear, { value: entry.gearBonus }),
        TextOf(sKeys.formulaTotal, { value: entry.total }),
    ].join(separators.space + glyphs.plus + separators.space);
}

function buildLevelControls(character)
{
    const grid = El(DomTag.Div, classes.fieldGrid);
    const addNum = (labelText, value, onChange) =>
    {
        const wrap = El(DomTag.Div, classes.field);
        const input = El(DomTag.Input, classes.input);
        input.type = InputType.number;
        input.min = String(defaults.minLevel);
        input.max = String(defaults.maxLevel);
        input.value = String(value);
        input.setAttribute(DomAttr.ariaLabel, labelText);
        input.addEventListener(DomEvent.Change, () => onChange(
            clamp(input.value, defaults.minLevel, defaults.maxLevel),
        ));
        wrap.append(El(DomTag.Label, classes.fieldLabel, labelText), input);
        return wrap;
    };
    grid.append(addNum(TextOf(sKeys.level), character.level, (nextLevel) =>
    {
        PatchCharacter(character.id, (draft) =>
        {
            draft.level = nextLevel;
            if (!draft.enemy)
            {
                draft.levelProfile = {
                    min: nextLevel,
                    max: nextLevel,
                };
            }
        });
    }));
    if (character.enemy)
    {
        grid.append(
            addNum(TextOf(sKeys.levelMin), character.levelProfile.min, (min) =>
            {
                PatchCharacter(character.id, (draft) =>
                {
                    draft.levelProfile.min = min;
                    draft.levelProfile.max = Math.max(min, draft.levelProfile.max);
                    draft.level = min;
                });
            }),
            addNum(TextOf(sKeys.levelMax), character.levelProfile.max, (max) =>
            {
                PatchCharacter(character.id, (draft) =>
                {
                    draft.levelProfile.max = Math.max(draft.levelProfile.min, max);
                });
            }),
        );
    }
    return grid;
}

function buildAttributeCell(character, attrMeta, effectiveAttributes)
{
    const attrKey = attrMeta.id;
    const shortKey = attributeShortKeys?.[attrKey];
    const displayLabel = attrMeta.label
        || attrMeta.shortLabel
        || (shortKey ? TextOf(sKeys[shortKey]) : attrKey);
    const current = Number(character.attributes?.[attrKey]) || ciNums.zero;
    const cell = El(DomTag.Div, classes.attrCell);
    cell.dataset[attributes.attrData] = attrKey;
    const senseLine = ProjectAttributeSense(attrMeta);
    if (senseLine)
    {
        cell.title = `${attrMeta.label || displayLabel}: ${senseLine}`;
    }
    const stacked = BreakdownText(
        displayLabel,
        AttributeStack(LoadoutModifiers(character, studioRegistries), attrKey, current),
    );
    if (stacked)
    {
        cell.title = [cell.title, stacked].filter(Boolean).join(BREAKDOWN_LINE_BREAK);
    }
    const label = El(DomTag.Span, classes.fieldLabel, displayLabel);
    const effective = Number(effectiveAttributes?.[attrKey]) || ciNums.zero;
    if (effective !== current)
    {
        const tip = TextOf(sKeys.effectiveTip, {
            label: displayLabel,
            base: current,
            effective,
        });
        cell.title = [cell.title, tip].filter(Boolean).join(BREAKDOWN_LINE_BREAK);
        const badge = El(DomTag.Span, classes.muted, TextOf(sKeys.effectiveBadge, { effective }));
        label.append(separators.space, badge);
    }
    const stepper = El(DomTag.Div, classes.attrStepper);
    const input = El(DomTag.Input, classes.input);
    input.type = InputType.number;
    input.min = String(defaults.attrMin);
    input.max = String(defaults.attrMax);
    input.value = String(current);
    input.setAttribute(DomAttr.ariaLabel, attrMeta.label || displayLabel);
    const commit = (val) => PatchCharacter(character.id, (draft) =>
    {
        draft.attributes[attrKey] = clamp(val, defaults.attrMin, defaults.attrMax);
    });
    input.addEventListener(DomEvent.Change, () => commit(input.value));
    const dec = ActionButton(glyphs.minus, classes.ctlBtn, () => commit(current - ciNums.one));
    const inc = ActionButton(glyphs.plus, classes.ctlBtn, () => commit(current + ciNums.one));
    stepper.append(dec, input, inc);
    cell.append(label, stepper);
    return cell;
}

function buildAttributesBlock(character, pointTotal)
{
    const effectiveAttributes = EffectiveCharacterAttributes(character, studioRegistries);
    const block = El(DomTag.Div, classes.statGroup);
    const head = El(DomTag.Div, classes.statGroupHead);
    head.append(
        El(DomTag.Span, classes.fieldLabel, TextOf(sKeys.attributesTitle)),
        El(DomTag.Span, classes.muted, TextOf(sKeys.budget, { total: pointTotal })),
    );
    const grid = El(DomTag.Div, classes.attrGrid);
    const activeAttrs = ActiveAttributes(studioRegistries);
    const attrList = activeAttrs.length
        ? activeAttrs
        : attributeKeys.map((id) => ({ id }));
    attrList.forEach((meta) => grid.append(buildAttributeCell(character, meta, effectiveAttributes)));
    block.append(head, grid);
    return block;
}

function dynamicStatLabel(statId)
{
    const meta = combatScalingChannels[statId];
    if (meta)
    {
        const row = resolvedRuleRow(studioRegistries.derivedStatRules, meta.ruleId);
        const weights = row ? ruleWeights(row) : [];
        const attrs = ActiveAttributes(studioRegistries);
        const names = weights
            .map(([id]) =>
            {
                const found = attrs.find((a) => a.id === id);
                return found?.label || found?.shortLabel || id;
            });
        if (names.length)
        {
            const joined = names.join(separators.slash);
            const suffix = TextOf(sKeys[meta.suffixKey]);
            return [joined, suffix].join(separators.arrow);
        }
    }
    return TextOf(sKeys[statId]);
}

// A stat whose feature the open project switched off (poise, ward, combat ratings) is hidden.
function isStatShown(statId)
{
    const registries = ProjectPreviewRegistries(studioRegistries, state.gameContent);

    const ruleId = derivedRuleIds[statId] ?? statId;
    const switchedOff = OpenProjectHidden(OffFeatureKinds.statRows).has(ruleId);

    return !switchedOff && RuleGateOpen(ruleId, registries);
}

function buildStatCard(
    statId,
    entry,
    stockEntry,
    prefixPlus,
)
{
    const card = El(DomTag.Div, classes.statCard);
    card.dataset[attributes.statData] = statId;
    card.title = formulaLine(entry);
    const shown = prefixPlus && entry.total >= ciNums.zero
        ? [strings.plusSign, entry.total].join(strings.empty)
        : String(entry.total);
    const valRow = El(DomTag.Div, classes.statValueRow);
    valRow.append(El(DomTag.Span, classes.statValue, shown));
    const delta = stockEntry
        ? entry.total - stockEntry.total
        : ciNums.zero;
    if (delta !== ciNums.zero)
    {
        const sign = delta > ciNums.zero
            ? strings.plusSign
            : strings.empty;
        const deltaEl = El(
            DomTag.Span,
            [
                classes.statDelta,
                delta > ciNums.zero
                    ? classes.statDeltaPos
                    : classes.statDeltaNeg,
            ].join(separators.space),
            [sign, delta].join(strings.empty),
        );
        deltaEl.dataset[attributes.deltaData] = String(delta);
        valRow.append(deltaEl);
    }
    card.append(El(DomTag.Span, classes.statLabel, dynamicStatLabel(statId)), valRow);
    return card;
}

function buildStatGroup({
    titleKey,
    statIds,
    byId,
    stockById,
    prefixPlus = ciFlags.no,
})
{
    const wrap = El(DomTag.Div, classes.statGroup);
    wrap.append(El(DomTag.Div, classes.fieldLabel, TextOf(titleKey)));
    const cards = El(DomTag.Div, classes.statCards);
    for (const id of statIds.filter(isStatShown))
    {
        cards.append(buildStatCard(
            id,
            byId[id],
            stockById?.[id],
            prefixPlus,
        ));
    }
    wrap.append(cards);
    return wrap;
}

function buildLevelPreviewBar(character, activeLevel)
{
    const isPreviewing = previewLevelByCharacter.has(character.id)
        && activeLevel !== character.level;
    const bar = El(DomTag.Div, classes.levelPreview);
    bar.dataset[attributes.previewLevelData] = String(activeLevel);
    const head = El(DomTag.Div, classes.statGroupHead);
    const levelLabel = TextOf(sKeys.previewLevel, { level: activeLevel });
    head.append(El(DomTag.Span, classes.fieldLabel, levelLabel));
    if (isPreviewing)
    {
        head.append(ActionButton(TextOf(sKeys.previewReset), classes.ctlBtn, () =>
        {
            previewLevelByCharacter.delete(character.id);
            RedrawInspector();
        }));
    }
    const slider = El(DomTag.Input, classes.levelRange);
    slider.type = InputType.range;
    slider.min = String(defaults.minLevel);
    slider.max = String(defaults.maxLevel);
    slider.value = String(activeLevel);
    slider.setAttribute(DomAttr.ariaLabel, TextOf(sKeys.previewLevel, { level: activeLevel }));
    slider.addEventListener(DomEvent.Input, () =>
    {
        const nextLevel = clamp(slider.value, defaults.minLevel, defaults.maxLevel);
        if (nextLevel === character.level)
        {
            previewLevelByCharacter.delete(character.id);
        }
        else
        {
            previewLevelByCharacter.set(character.id, nextLevel);
        }
        RedrawInspector();
    });
    bar.append(head, slider);
    return bar;
}

function buildBreakdownDrawer(byId)
{
    const wrap = El(DomTag.Div, classes.statGroup);
    const box = El(DomTag.Div, classes.breakdownBox);
    box.hidden = !breakdownOpen;
    for (const [statId, entry] of Object.entries(byId).filter(([statId]) => isStatShown(statId)))
    {
        const row = El(DomTag.Div, classes.breakdownRow);
        row.append(
            El(DomTag.Span, classes.statLabel, dynamicStatLabel(statId)),
            El(DomTag.Span, classes.muted, formulaLine(entry)),
        );
        box.append(row);
    }
    const toggle = ActionButton(
        TextOf(breakdownOpen
            ? sKeys.hideBreakdown
            : sKeys.showBreakdown),
        classes.ctlBtn,
        () =>
        {
            breakdownOpen = !breakdownOpen;
            box.hidden = !breakdownOpen;
            toggle.textContent = TextOf(breakdownOpen
                ? sKeys.hideBreakdown
                : sKeys.showBreakdown);
        },
    );
    wrap.append(toggle, box);
    return wrap;
}

function buildAttributeTriggersBlock()
{
    const activeAttrs = ActiveAttributes(studioRegistries);
    const rules = [];
    for (const attr of activeAttrs)
    {
        for (const rule of attr.triggeredRules ?? [])
        {
            if (rule && rule.enabled !== ciFlags.no)
            {
                rules.push({ attr, rule });
            }
        }
    }
    const card = El(DomTag.Div, classes.liveCard);
    const head = El(DomTag.Div, classes.liveCardHead);
    const triggersTitle = TextOf(sKeys.triggeredRulesTitle, { count: rules.length });
    const editBtn = ActionButton(
        TextOf(sKeys.editInAttributes),
        classes.ctlBtn,
        () => RevealPane(panes.attributes),
    );
    head.append(
        El(DomTag.Span, classes.fieldLabel, triggersTitle),
        editBtn,
    );
    card.append(head);
    if (!rules.length)
    {
        card.append(El(DomTag.Span, classes.muted, TextOf(sKeys.noTriggeredRules)));
        return card;
    }
    for (const { attr, rule } of rules)
    {
        const row = El(DomTag.Div, classes.ruleRow);
        const label = attr.label || attr.shortLabel || attr.id;
        const summary = TextOf(sKeys.ruleSummary, {
            attr: label,
            name: rule.name || rule.id || TextOf(sKeys.defaultRuleName),
            when: rule.when || glyphs.missing,
        });
        row.append(El(DomTag.Span, strings.empty, summary));
        card.append(row);
    }
    return card;
}

/** Builds Section 3 (Starting Level, Attributes & Live Derived Stats) for the Character Inspector. */
export function BuildStatsSection(character)
{
    const previewLevel = previewLevelByCharacter.get(character.id) ?? character.level;
    const previewTarget = previewLevel === character.level
        ? character
        : {
            ...character,
            level: previewLevel,
        };
    const derived = ComputeCharacterDerivedStats(previewTarget, studioRegistries);
    const stock = StockCharacterSnapshot(character.id);
    const stockById = stock
        ? ComputeCharacterDerivedStats(stock, studioRegistries).byId
        : null;
    const { byId, pointTotal } = derived;
    const metaParts = [
        [TextOf(sKeys.hp), byId.hp.total].join(separators.space),
        [TextOf(sKeys.sp), byId.sp.total].join(separators.space),
        [TextOf(sKeys.mp), byId.mp.total].join(separators.space),
    ];
    if (previewLevel !== character.level)
    {
        metaParts.unshift(TextOf(sKeys.previewBadge, { level: previewLevel }));
    }
    const meta = metaParts.join(separators.comma);
    return SectionCard(
        secKeys.stats,
        TextOf(secKeys.stats),
        meta,
        [
            buildLevelControls(character),
            buildLevelPreviewBar(character, previewLevel),
            buildAttributesBlock(character, pointTotal),
            buildStatGroup({
                titleKey: sKeys.primaryPools,
                statIds: derivedStatGroups.primary,
                byId,
                stockById,
            }),
            buildStatGroup({
                titleKey: sKeys.secondaryStats,
                statIds: derivedStatGroups.secondary,
                byId,
                stockById,
            }),
            buildStatGroup({
                titleKey: sKeys.combatBonuses,
                statIds: derivedStatGroups.combat,
                byId,
                stockById,
                prefixPlus: ciFlags.yes,
            }),
            buildBreakdownDrawer(byId),
            buildAttributeTriggersBlock(),
        ],
    );
}
