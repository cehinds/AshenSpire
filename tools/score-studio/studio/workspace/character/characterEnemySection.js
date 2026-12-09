// Section 6 of the Character Inspector (shown only when kind === "enemy"): Enemy Profile,
// editable AI Moves list, Weaknesses list, and Arcane Exposure settings.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { ComputeEnemyCR } from '../../../../../src/model/enemyCR.js';
import { SelectStudioCard } from '../../cardGallery.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { registries, studioRegistries } from '../../studioCore.js';
import { RevealPane } from '../hosted/revealPane.js';
import { El } from '../kit/el.js';
import { PatchCharacter } from './characterModel.js';
import {
    ActionButton,
    SearchablePicker,
    SectionCard,
    TextOf,
} from './characterUiHelpers.js';

const {
    numbers: ciNums,
    flags: ciFlags,
    classes,
    glyphs,
    panes,
    tiers,
    enemyIntents,
    enemyWeaknessTypes,
    enemyWeaknessEffects,
    cardEffectTypes,
    arcaneModes,
    defaults,
    separators,
    strings,
} = config;
const { enemy: eKeys, sections: secKeys } = textKeys;

function findCardDef(cardId)
{
    return cardId && registries.cards?.has?.(cardId)
        ? registries.cards.get(cardId)
        : null;
}

function cardChoices()
{
    const cards = registries.cards?.all?.() ?? [];
    return cards.map((card) => ({
        id: card.id,
        label: card.name || card.id,
        sub: card.id,
    }));
}

function cardEffectTotal(card, effectType)
{
    if (!card)
    {
        return ciNums.zero;
    }
    const direct = Number(card[effectType]);
    if (Number.isFinite(direct) && direct > ciNums.zero)
    {
        return direct;
    }
    return (card.effects ?? []).reduce((sum, effect) =>
    {
        if (effect?.op === effectType || effect?.type === effectType)
        {
            return sum + (Number(effect.amount ?? effect.value) || ciNums.zero);
        }
        return sum;
    }, ciNums.zero);
}

function optionsWithCurrent(baseList, current)
{
    if (!current || baseList.includes(current))
    {
        return baseList;
    }
    return [...baseList, current];
}

function numberField(labelText, value, onChange)
{
    const wrap = El(DomTag.Div, classes.field);
    const input = El(DomTag.Input, classes.input);
    input.type = InputType.number;
    input.value = String(value ?? ciNums.zero);
    input.setAttribute(DomAttr.ariaLabel, labelText);
    input.addEventListener(DomEvent.Change, () => onChange(Number(input.value) || ciNums.zero));
    wrap.append(El(DomTag.Label, classes.fieldLabel, labelText), input);
    return wrap;
}

function selectField(
    labelText,
    values,
    current,
    onChange,
)
{
    const wrap = El(DomTag.Div, classes.field);
    const select = El(DomTag.Select, classes.select);
    select.setAttribute(DomAttr.ariaLabel, labelText);
    for (const val of values)
    {
        const opt = El(DomTag.Option, strings.empty, val || glyphs.minus);
        opt.value = val;
        opt.selected = val === current;
        select.append(opt);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    wrap.append(El(DomTag.Label, classes.fieldLabel, labelText), select);
    return wrap;
}

function textInput(value, placeholder, onChange)
{
    const input = El(DomTag.Input, classes.input);
    input.type = InputType.text;
    input.value = value ?? strings.empty;
    input.placeholder = placeholder;
    input.addEventListener(DomEvent.Change, () => onChange(input.value.trim()));
    return input;
}

function buildProfileBlock(character)
{
    const profile = character.enemyProfile;
    const grid = El(DomTag.Div, classes.fieldGrid);
    grid.append(
        selectField(
            TextOf(eKeys.tier),
            tiers,
            profile.tier,
            (val) =>
            {
                PatchCharacter(character.id, (d) =>
                {
                    d.enemyProfile.tier = val;
                    d.tier = val;
                });
            },
        ),
        numberField(TextOf(eKeys.poiseMax), profile.poiseMax, (val) =>
        {
            PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.poiseMax = Math.max(ciNums.zero, val);
            });
        }),
        numberField(TextOf(eKeys.equipmentSp), profile.equipmentSp, (val) =>
        {
            PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.equipmentSp = Math.max(ciNums.zero, val);
            });
        }),
        numberField(TextOf(eKeys.equipmentPower), profile.equipmentPower, (val) =>
        {
            PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.equipmentPower = Math.max(ciNums.zero, val);
            });
        }),
    );
    return grid;
}

function buildMoveRow(
    characterId,
    move,
    index,
    choices,
)
{
    const card = El(DomTag.Div, [classes.enemyMoveCard, classes.enemyRow].join(separators.space));
    const updateMove = (mutator) => PatchCharacter(characterId, (draft) =>
    {
        const target = draft.enemyProfile.moves[index];
        if (target)
        {
            mutator(target);
        }
    });
    const cardDef = findCardDef(move.cardId);
    const cardDmg = cardEffectTotal(cardDef, cardEffectTypes.damage);
    const cardBlk = cardEffectTotal(cardDef, cardEffectTypes.block);
    const top = El(DomTag.Div, classes.enemyMoveTop);
    const picker = SearchablePicker({
        placeholder: TextOf(eKeys.moveCardPlaceholder),
        ariaLabel: TextOf(eKeys.moveCard),
        items: choices,
        value: move.cardId,
        onPick: (picked) => updateMove((m) =>
        {
            m.cardId = picked;
            const nextDef = findCardDef(picked);
            if (nextDef?.type && enemyIntents.includes(nextDef.type))
            {
                m.intent = nextDef.type;
            }
        }),
    });
    top.append(picker);
    if (cardDef)
    {
        top.append(ActionButton(
            glyphs.inspect,
            classes.iconBtn,
            () => SelectStudioCard(cardDef.id),
            TextOf(eKeys.inspectMoveCard),
        ));
    }
    top.append(ActionButton(glyphs.remove, classes.iconBtn, () => PatchCharacter(characterId, (d) =>
    {
        d.enemyProfile.moves.splice(index, ciNums.one);
    }), TextOf(eKeys.remove)));
    const nums = El(DomTag.Div, classes.enemyMoveNums);
    const intentSelect = El(DomTag.Select, classes.select);
    for (const intent of enemyIntents)
    {
        const opt = El(DomTag.Option, strings.empty, intent);
        opt.value = intent;
        opt.selected = intent === move.intent;
        intentSelect.append(opt);
    }
    intentSelect.addEventListener(DomEvent.Change, () => updateMove((m) =>
    {
        m.intent = intentSelect.value;
    }));
    const dmgInput = El(DomTag.Input, classes.input);
    dmgInput.type = InputType.number;
    dmgInput.value = String(move.damage || cardDmg || ciNums.zero);
    dmgInput.title = TextOf(eKeys.moveDamage);
    dmgInput.addEventListener(DomEvent.Change, () => updateMove((m) =>
    {
        m.damage = Number(dmgInput.value) || ciNums.zero;
    }));
    const weightInput = El(DomTag.Input, classes.input);
    weightInput.type = InputType.number;
    weightInput.value = String(move.weight ?? defaults.moveWeight);
    weightInput.title = TextOf(eKeys.moveWeight);
    weightInput.addEventListener(DomEvent.Change, () => updateMove((m) =>
    {
        m.weight = Math.max(ciNums.one, Number(weightInput.value) || ciNums.one);
    }));
    const streakInput = El(DomTag.Input, classes.input);
    streakInput.type = InputType.number;
    streakInput.value = String(move.maxConsecutive ?? defaults.moveMaxConsecutive);
    streakInput.title = TextOf(eKeys.moveMaxConsecutive);
    streakInput.addEventListener(DomEvent.Change, () => updateMove((m) =>
    {
        m.maxConsecutive = Math.max(ciNums.one, Number(streakInput.value) || ciNums.one);
    }));
    nums.append(
        intentSelect,
        dmgInput,
        weightInput,
        streakInput,
    );
    card.append(top, nums);
    if (cardDef)
    {
        card.append(El(DomTag.Div, classes.enemyMoveMeta, TextOf(eKeys.moveCardMeta, {
            intent: cardDef.type || move.intent,
            dmg: cardDmg,
            blk: cardBlk,
        })));
    }
    return card;
}

function buildMovesBlock(character)
{
    const wrap = El(DomTag.Div, classes.statGroup);
    const head = El(DomTag.Div, classes.statGroupHead);
    head.append(
        El(DomTag.Span, classes.fieldLabel, TextOf(eKeys.movesTitle)),
        ActionButton(
            TextOf(eKeys.addMove),
            classes.ctlBtn,
            () => PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.moves.push({
                    cardId: strings.empty,
                    intent: strings.defaultIntent,
                    damage: ciNums.zero,
                    block: ciNums.zero,
                    effects: strings.empty,
                    weight: defaults.moveWeight,
                    maxConsecutive: defaults.moveMaxConsecutive,
                });
            }),
        ),
    );
    const table = El(DomTag.Div, classes.enemyTable);
    const moves = character.enemyProfile.moves ?? [];
    if (!moves.length)
    {
        table.append(El(DomTag.Div, classes.muted, TextOf(eKeys.noMoves)));
    }
    else
    {
        const choices = cardChoices();
        const colHead = El(DomTag.Div, classes.enemyTableHead);
        colHead.append(
            El(DomTag.Span, classes.fieldLabel, TextOf(eKeys.moveIntent)),
            El(DomTag.Span, classes.fieldLabel, TextOf(eKeys.moveDamage)),
            El(DomTag.Span, classes.fieldLabel, TextOf(eKeys.moveWeight)),
            El(DomTag.Span, classes.fieldLabel, TextOf(eKeys.moveMaxConsecutive)),
        );
        table.append(colHead);
        moves.forEach((move, idx) =>
        {
            table.append(buildMoveRow(
                character.id,
                move,
                idx,
                choices,
            ));
        });
    }
    wrap.append(head, table);
    return wrap;
}

function inlineSelect(
    values,
    current,
    labelText,
    onChange,
)
{
    const select = El(DomTag.Select, classes.select);
    select.setAttribute(DomAttr.ariaLabel, labelText);
    for (const val of optionsWithCurrent(values, current))
    {
        const opt = El(DomTag.Option, strings.empty, val || glyphs.minus);
        opt.value = val;
        opt.selected = val === current;
        select.append(opt);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    return select;
}

function buildWeaknessesBlock(character)
{
    const wrap = El(DomTag.Div, classes.statGroup);
    const head = El(DomTag.Div, classes.statGroupHead);
    head.append(
        El(DomTag.Span, classes.fieldLabel, TextOf(eKeys.weaknessesTitle)),
        ActionButton(
            TextOf(eKeys.addWeakness),
            classes.ctlBtn,
            () => PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.weaknesses.push({
                    to: strings.empty,
                    effect: strings.empty,
                });
            }),
        ),
    );
    const list = El(DomTag.Div, classes.enemyTable);
    const items = character.enemyProfile.weaknesses ?? [];
    if (!items.length)
    {
        list.append(El(DomTag.Div, classes.muted, TextOf(eKeys.noWeaknesses)));
    }
    else
    {
        const colHead = El(DomTag.Div, classes.enemyWeakHead);
        colHead.append(
            El(DomTag.Span, classes.fieldLabel, TextOf(eKeys.weaknessTo)),
            El(DomTag.Span, classes.fieldLabel, TextOf(eKeys.weaknessEffect)),
            El(DomTag.Span, classes.fieldLabel, strings.empty),
        );
        list.append(colHead);
    }
    items.forEach((item, index) =>
    {
        const row = El(DomTag.Div, classes.enemyWeakRow);
        row.append(
            inlineSelect(
                enemyWeaknessTypes,
                item.to,
                TextOf(eKeys.weaknessTo),
                (val) => PatchCharacter(character.id, (d) =>
                {
                    d.enemyProfile.weaknesses[index].to = val;
                }),
            ),
            inlineSelect(
                enemyWeaknessEffects,
                item.effect,
                TextOf(eKeys.weaknessEffect),
                (val) => PatchCharacter(character.id, (d) =>
                {
                    d.enemyProfile.weaknesses[index].effect = val;
                }),
            ),
            ActionButton(
                glyphs.remove,
                classes.iconBtn,
                () => PatchCharacter(character.id, (d) =>
                {
                    d.enemyProfile.weaknesses.splice(index, ciNums.one);
                }),
                TextOf(eKeys.remove),
            ),
        );
        list.append(row);
    });
    wrap.append(head, list);
    return wrap;
}

function buildArcaneBlock(character)
{
    const arcane = character.enemyProfile.arcaneExposure;
    const wrap = El(DomTag.Div, classes.statGroup);
    wrap.append(El(DomTag.Div, classes.fieldLabel, TextOf(eKeys.arcaneTitle)));
    const grid = El(DomTag.Div, classes.fieldGrid);
    const onBreakField = El(DomTag.Div, classes.fieldFull);
    onBreakField.append(
        El(DomTag.Label, classes.fieldLabel, TextOf(eKeys.arcaneOnBreak)),
        textInput(
            arcane.onBreak,
            TextOf(eKeys.arcaneOnBreak),
            (val) => PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.arcaneExposure.onBreak = val;
            }),
        ),
    );
    grid.append(
        numberField(
            TextOf(eKeys.arcaneThreshold),
            arcane.threshold,
            (val) => PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.arcaneExposure.threshold = Math.max(ciNums.zero, val);
            }),
        ),
        selectField(
            TextOf(eKeys.arcaneMode),
            arcaneModes,
            arcane.mode,
            (val) => PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.arcaneExposure.mode = val;
            }),
        ),
        onBreakField,
    );
    wrap.append(grid);
    return wrap;
}

function buildEnemyCrCard(character)
{
    const levelsCfg = studioRegistries.balance?.levels || {};
    const hpPerLevel = defaults.fallbackEnemyHpPerLevel;
    const hpMin = character.level * hpPerLevel + defaults.fallbackEnemyHpBaseMin;
    const hpMax = character.level * hpPerLevel + defaults.fallbackEnemyHpBaseMax;
    const enemyDef = studioRegistries.enemies?.has?.(character.id)
        ? studioRegistries.enemies.get(character.id)
        : {
            id: character.id,
            hp: [hpMin, hpMax],
            poiseMax: character.enemyProfile?.poiseMax ?? ciNums.zero,
            attributes: character.attributes || {},
            moves: {},
        };
    const cr = ComputeEnemyCR(enemyDef, levelsCfg, { level: character.level });
    const card = El(DomTag.Div, classes.liveCard);
    const head = El(DomTag.Div, classes.liveCardHead);
    const crTitle = TextOf(eKeys.crTitle, {
        cr: cr.cr,
        band: cr.band,
    });
    head.append(
        El(DomTag.Span, classes.fieldLabel, crTitle),
        ActionButton(
            TextOf(eKeys.editInCr),
            classes.ctlBtn,
            () => RevealPane(panes.progression),
        ),
    );
    const summaryText = TextOf(eKeys.crSummary, {
        rawCr: cr.rawCr,
        hp: cr.effectiveHp,
        dmg: cr.avgDamage,
    }) + (cr.manualOverride !== null
        ? TextOf(eKeys.crOverrideSuffix, { override: cr.manualOverride })
        : strings.empty);
    card.append(head, El(DomTag.Span, classes.muted, summaryText));
    return card;
}

function buildEnemyDropsCard(character)
{
    const rewardsCfg = studioRegistries.balance?.rewards || {};
    const drops = rewardsCfg.enemyDrops?.[character.id] || null;
    const card = El(DomTag.Div, classes.liveCard);
    const head = El(DomTag.Div, classes.liveCardHead);
    head.append(
        El(DomTag.Span, classes.fieldLabel, TextOf(eKeys.dropsTitle)),
        ActionButton(TextOf(eKeys.editInRewards), classes.ctlBtn, () => RevealPane(panes.rewards)),
    );
    if (!drops)
    {
        card.append(head, El(DomTag.Span, classes.muted, TextOf(eKeys.dropsDefault)));
        return card;
    }
    const parts = [];
    if (Array.isArray(drops.cinders) && drops.cinders.length === defaults.rangePairLength)
    {
        parts.push(TextOf(eKeys.dropsCinders, {
            min: drops.cinders[ciNums.zero],
            max: drops.cinders[ciNums.one],
        }));
    }
    if (Array.isArray(drops.guaranteed) && drops.guaranteed.length)
    {
        parts.push(TextOf(eKeys.dropsGuaranteed, { count: drops.guaranteed.length }));
    }
    if (Array.isArray(drops.bonus) && drops.bonus.length)
    {
        parts.push(TextOf(eKeys.dropsBonus, { count: drops.bonus.length }));
    }
    const summaryText = parts.join(separators.middleDot) || TextOf(eKeys.dropsCustom);
    card.append(
        head,
        El(DomTag.Span, classes.muted, summaryText),
    );
    return card;
}

/** Builds Section 6 (Enemy Profile, CR, Drops, AI Moves, Weaknesses & Arcane Exposure). */
export function BuildEnemySection(character)
{
    const meta = [character.enemyProfile.tier, character.enemyProfile.size]
        .filter(Boolean)
        .join(separators.comma);
    return SectionCard(
        secKeys.enemy,
        TextOf(secKeys.enemy),
        meta,
        [
            buildEnemyCrCard(character),
            buildEnemyDropsCard(character),
            buildProfileBlock(character),
            buildMovesBlock(character),
            buildWeaknessesBlock(character),
            buildArcaneBlock(character),
        ],
    );
}
