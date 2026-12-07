// Section 3 of the Character Inspector: Starting Level (and Enemy Level Range), editable
// STR/DEX/CON/WIS/INT attributes with budget readout, and live Derived Stats + formula breakdown.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { ComputeCharacterDerivedStats } from './characterDerivedStats.js';
import { PatchCharacter } from './characterModel.js';
import { ActionButton, SectionCard, TextOf } from './characterUiHelpers.js';

const {
    tags,
    inputTypes,
    attributes,
    classes,
    glyphs,
    attributeKeys,
    attributeShortKeys,
    derivedStatGroups,
    defaults,
    separators,
    strings,
} = config;
const { stats: sKeys, sections: secKeys } = textKeys;
let breakdownOpen = false;

function clamp(value, min, max)
{
    return Math.min(max, Math.max(min, Math.round(Number(value) || 0)));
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
    const grid = El(tags.div, classes.fieldGrid);
    const addNum = (labelText, value, onChange) =>
    {
        const wrap = El(tags.div, classes.field);
        const input = El(tags.input, classes.input);
        input.type = inputTypes.number;
        input.min = String(defaults.minLevel);
        input.max = String(defaults.maxLevel);
        input.value = String(value);
        input.setAttribute(attributes.ariaLabel, labelText);
        input.addEventListener(DomEvent.Change, () => onChange(
            clamp(input.value, defaults.minLevel, defaults.maxLevel),
        ));
        wrap.append(El(tags.label, classes.fieldLabel, labelText), input);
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

function buildAttributeCell(character, attrKey)
{
    const shortKey = attributeShortKeys[attrKey];
    const current = Number(character.attributes?.[attrKey]) || 0;
    const cell = El(tags.div, classes.attrCell);
    cell.dataset[attributes.attrData] = attrKey;
    const label = El(tags.span, classes.fieldLabel, TextOf(sKeys[shortKey]));
    const stepper = El(tags.div, classes.attrStepper);
    const input = El(tags.input, classes.input);
    input.type = inputTypes.number;
    input.min = String(defaults.attrMin);
    input.max = String(defaults.attrMax);
    input.value = String(current);
    input.setAttribute(attributes.ariaLabel, TextOf(sKeys[shortKey]));
    const commit = (val) => PatchCharacter(character.id, (draft) =>
    {
        draft.attributes[attrKey] = clamp(val, defaults.attrMin, defaults.attrMax);
    });
    input.addEventListener(DomEvent.Change, () => commit(input.value));
    const dec = ActionButton(glyphs.minus, classes.ctlBtn, () => commit(current - 1));
    const inc = ActionButton(glyphs.plus, classes.ctlBtn, () => commit(current + 1));
    stepper.append(dec, input, inc);
    cell.append(label, stepper);
    return cell;
}

function buildAttributesBlock(character, pointTotal)
{
    const block = El(tags.div, classes.statGroup);
    const head = El(tags.div, classes.statGroupHead);
    head.append(
        El(tags.span, classes.fieldLabel, TextOf(sKeys.attributesTitle)),
        El(tags.span, classes.muted, TextOf(sKeys.budget, { total: pointTotal })),
    );
    const grid = El(tags.div, classes.attrGrid);
    attributeKeys.forEach((key) => grid.append(buildAttributeCell(character, key)));
    block.append(head, grid);
    return block;
}

function buildStatCard(statId, entry, prefixPlus)
{
    const card = El(tags.div, classes.statCard);
    card.dataset[attributes.statData] = statId;
    card.title = formulaLine(entry);
    const shown = prefixPlus && entry.total >= 0
        ? [strings.plusSign, entry.total].join(strings.empty)
        : String(entry.total);
    card.append(
        El(tags.span, classes.statLabel, TextOf(sKeys[statId])),
        El(tags.span, classes.statValue, shown),
    );
    return card;
}

function buildStatGroup(titleKey, statIds, byId, prefixPlus = false)
{
    const wrap = El(tags.div, classes.statGroup);
    wrap.append(El(tags.div, classes.fieldLabel, TextOf(titleKey)));
    const cards = El(tags.div, classes.statCards);
    for (const id of statIds)
    {
        cards.append(buildStatCard(id, byId[id], prefixPlus));
    }
    wrap.append(cards);
    return wrap;
}

function buildBreakdownDrawer(byId)
{
    const wrap = El(tags.div, classes.statGroup);
    const box = El(tags.div, classes.breakdownBox);
    box.hidden = !breakdownOpen;
    for (const [statId, entry] of Object.entries(byId))
    {
        const row = El(tags.div, classes.breakdownRow);
        row.append(
            El(tags.span, classes.statLabel, TextOf(sKeys[statId])),
            El(tags.span, classes.muted, formulaLine(entry)),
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

/** Builds Section 3 (Starting Level, Attributes & Live Derived Stats) for the Character Inspector. */
export function BuildStatsSection(character)
{
    const derived = ComputeCharacterDerivedStats(character);
    const { byId, pointTotal } = derived;
    const meta = [
        [TextOf(sKeys.hp), byId.hp.total].join(separators.space),
        [TextOf(sKeys.sp), byId.sp.total].join(separators.space),
        [TextOf(sKeys.mp), byId.mp.total].join(separators.space),
    ].join(separators.comma);
    return SectionCard(secKeys.stats, TextOf(secKeys.stats), meta, [
        buildLevelControls(character),
        buildAttributesBlock(character, pointTotal),
        buildStatGroup(sKeys.primaryPools, derivedStatGroups.primary, byId),
        buildStatGroup(sKeys.secondaryStats, derivedStatGroups.secondary, byId),
        buildStatGroup(sKeys.combatBonuses, derivedStatGroups.combat, byId, true),
        buildBreakdownDrawer(byId),
    ]);
}
