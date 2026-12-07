// Section 6 of the Character Inspector (shown only when kind === "enemy"): Enemy Profile,
// editable AI Moves list, Weaknesses list, and Arcane Exposure settings.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { PatchCharacter } from './characterModel.js';
import { ActionButton, SectionCard, TextOf } from './characterUiHelpers.js';

const {
    tags,
    inputTypes,
    attributes,
    classes,
    glyphs,
    tiers,
    sizes,
    enemyIntents,
    arcaneModes,
    defaults,
    separators,
    strings,
} = config;
const { enemy: eKeys, sections: secKeys } = textKeys;

function numberField(labelText, value, onChange)
{
    const wrap = El(tags.div, classes.field);
    const input = El(tags.input, classes.input);
    input.type = inputTypes.number;
    input.value = String(value ?? 0);
    input.setAttribute(attributes.ariaLabel, labelText);
    input.addEventListener(DomEvent.Change, () => onChange(Number(input.value) || 0));
    wrap.append(El(tags.label, classes.fieldLabel, labelText), input);
    return wrap;
}

function selectField(labelText, values, current, onChange)
{
    const wrap = El(tags.div, classes.field);
    const select = El(tags.select, classes.select);
    select.setAttribute(attributes.ariaLabel, labelText);
    for (const val of values)
    {
        const opt = El(tags.option, strings.empty, val || glyphs.minus);
        opt.value = val;
        opt.selected = val === current;
        select.append(opt);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    wrap.append(El(tags.label, classes.fieldLabel, labelText), select);
    return wrap;
}

function textInput(value, placeholder, onChange)
{
    const input = El(tags.input, classes.input);
    input.type = inputTypes.text;
    input.value = value ?? strings.empty;
    input.placeholder = placeholder;
    input.addEventListener(DomEvent.Change, () => onChange(input.value.trim()));
    return input;
}

function buildProfileBlock(character)
{
    const profile = character.enemyProfile;
    const grid = El(tags.div, classes.fieldGrid);
    grid.append(
        selectField(TextOf(eKeys.tier), tiers, profile.tier, (val) =>
        {
            PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.tier = val;
                d.tier = val;
            });
        }),
        selectField(TextOf(eKeys.size), sizes, profile.size, (val) =>
        {
            PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.size = val;
                d.presentation.size = val;
            });
        }),
        numberField(TextOf(eKeys.poiseMax), profile.poiseMax, (val) =>
        {
            PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.poiseMax = Math.max(0, val);
            });
        }),
        numberField(TextOf(eKeys.equipmentSp), profile.equipmentSp, (val) =>
        {
            PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.equipmentSp = Math.max(0, val);
            });
        }),
        numberField(TextOf(eKeys.equipmentPower), profile.equipmentPower, (val) =>
        {
            PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.equipmentPower = Math.max(0, val);
            });
        }),
    );
    return grid;
}

function buildMoveRow(characterId, move, index)
{
    const row = El(tags.div, classes.enemyRow);
    const updateMove = (mutator) => PatchCharacter(characterId, (draft) =>
    {
        const target = draft.enemyProfile.moves[index];
        if (target)
        {
            mutator(target);
        }
    });
    const intentSelect = El(tags.select, classes.select);
    for (const intent of enemyIntents)
    {
        const opt = El(tags.option, strings.empty, intent);
        opt.value = intent;
        opt.selected = intent === move.intent;
        intentSelect.append(opt);
    }
    intentSelect.addEventListener(DomEvent.Change, () => updateMove((m) =>
    {
        m.intent = intentSelect.value;
    }));
    const dmgInput = El(tags.input, classes.input);
    dmgInput.type = inputTypes.number;
    dmgInput.value = String(move.damage ?? 0);
    dmgInput.title = TextOf(eKeys.moveDamage);
    dmgInput.addEventListener(DomEvent.Change, () => updateMove((m) =>
    {
        m.damage = Number(dmgInput.value) || 0;
    }));
    const weightInput = El(tags.input, classes.input);
    weightInput.type = inputTypes.number;
    weightInput.value = String(move.weight ?? defaults.moveWeight);
    weightInput.title = TextOf(eKeys.moveWeight);
    weightInput.addEventListener(DomEvent.Change, () => updateMove((m) =>
    {
        m.weight = Math.max(1, Number(weightInput.value) || 1);
    }));
    const streakInput = El(tags.input, classes.input);
    streakInput.type = inputTypes.number;
    streakInput.value = String(move.maxConsecutive ?? defaults.moveMaxConsecutive);
    streakInput.title = TextOf(eKeys.moveMaxConsecutive);
    streakInput.addEventListener(DomEvent.Change, () => updateMove((m) =>
    {
        m.maxConsecutive = Math.max(1, Number(streakInput.value) || 1);
    }));
    const removeBtn = ActionButton(glyphs.remove, classes.ctlBtn, () => PatchCharacter(characterId, (d) =>
    {
        d.enemyProfile.moves.splice(index, 1);
    }), TextOf(eKeys.remove));
    row.append(
        textInput(move.cardId, TextOf(eKeys.moveCard), (val) => updateMove((m) =>
        {
            m.cardId = val;
        })),
        intentSelect,
        dmgInput,
        weightInput,
        streakInput,
        removeBtn,
    );
    return row;
}

function buildMovesBlock(character)
{
    const wrap = El(tags.div, classes.statGroup);
    const head = El(tags.div, classes.statGroupHead);
    head.append(
        El(tags.span, classes.fieldLabel, TextOf(eKeys.movesTitle)),
        ActionButton(TextOf(eKeys.addMove), classes.ctlBtn, () => PatchCharacter(character.id, (d) =>
        {
            d.enemyProfile.moves.push({
                cardId: strings.empty,
                intent: strings.defaultIntent,
                damage: 0,
                block: 0,
                effects: strings.empty,
                weight: defaults.moveWeight,
                maxConsecutive: defaults.moveMaxConsecutive,
            });
        })),
    );
    const table = El(tags.div, classes.enemyTable);
    const moves = character.enemyProfile.moves ?? [];
    if (!moves.length)
    {
        table.append(El(tags.div, classes.muted, TextOf(eKeys.noMoves)));
    }
    else
    {
        const colHead = El(tags.div, classes.enemyTableHead);
        colHead.append(
            El(tags.span, classes.fieldLabel, TextOf(eKeys.moveCard)),
            El(tags.span, classes.fieldLabel, TextOf(eKeys.moveIntent)),
            El(tags.span, classes.fieldLabel, TextOf(eKeys.moveDamage)),
            El(tags.span, classes.fieldLabel, TextOf(eKeys.moveWeight)),
            El(tags.span, classes.fieldLabel, TextOf(eKeys.moveMaxConsecutive)),
            El(tags.span, classes.fieldLabel, strings.empty),
        );
        table.append(colHead);
        moves.forEach((move, idx) => table.append(buildMoveRow(character.id, move, idx)));
    }
    wrap.append(head, table);
    return wrap;
}

function buildWeaknessesBlock(character)
{
    const wrap = El(tags.div, classes.statGroup);
    const head = El(tags.div, classes.statGroupHead);
    head.append(
        El(tags.span, classes.fieldLabel, TextOf(eKeys.weaknessesTitle)),
        ActionButton(TextOf(eKeys.addWeakness), classes.ctlBtn, () => PatchCharacter(character.id, (d) =>
        {
            d.enemyProfile.weaknesses.push({
                to: strings.empty,
                effect: strings.empty,
            });
        })),
    );
    const list = El(tags.div, classes.enemyTable);
    const items = character.enemyProfile.weaknesses ?? [];
    if (!items.length)
    {
        list.append(El(tags.div, classes.muted, TextOf(eKeys.noWeaknesses)));
    }
    else
    {
        const colHead = El(tags.div, classes.enemyWeakHead);
        colHead.append(
            El(tags.span, classes.fieldLabel, TextOf(eKeys.weaknessTo)),
            El(tags.span, classes.fieldLabel, TextOf(eKeys.weaknessEffect)),
            El(tags.span, classes.fieldLabel, strings.empty),
        );
        list.append(colHead);
    }
    items.forEach((item, index) =>
    {
        const row = El(tags.div, classes.enemyWeakRow);
        row.append(
            textInput(item.to, TextOf(eKeys.weaknessTo), (val) => PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.weaknesses[index].to = val;
            })),
            textInput(item.effect, TextOf(eKeys.weaknessEffect), (val) => PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.weaknesses[index].effect = val;
            })),
            ActionButton(glyphs.remove, classes.ctlBtn, () => PatchCharacter(character.id, (d) =>
            {
                d.enemyProfile.weaknesses.splice(index, 1);
            })),
        );
        list.append(row);
    });
    wrap.append(head, list);
    return wrap;
}

function buildArcaneBlock(character)
{
    const arcane = character.enemyProfile.arcaneExposure;
    const wrap = El(tags.div, classes.statGroup);
    wrap.append(El(tags.div, classes.fieldLabel, TextOf(eKeys.arcaneTitle)));
    const grid = El(tags.div, classes.fieldGrid);
    const onBreakField = El(tags.div, classes.fieldFull);
    onBreakField.append(
        El(tags.label, classes.fieldLabel, TextOf(eKeys.arcaneOnBreak)),
        textInput(arcane.onBreak, TextOf(eKeys.arcaneOnBreak), (val) => PatchCharacter(character.id, (d) =>
        {
            d.enemyProfile.arcaneExposure.onBreak = val;
        })),
    );
    grid.append(
        numberField(TextOf(eKeys.arcaneThreshold), arcane.threshold, (val) => PatchCharacter(character.id, (d) =>
        {
            d.enemyProfile.arcaneExposure.threshold = Math.max(0, val);
        })),
        selectField(TextOf(eKeys.arcaneMode), arcaneModes, arcane.mode, (val) => PatchCharacter(character.id, (d) =>
        {
            d.enemyProfile.arcaneExposure.mode = val;
        })),
        onBreakField,
    );
    wrap.append(grid);
    return wrap;
}

/** Builds Section 6 (Enemy Profile, AI Moves, Weaknesses & Arcane Exposure). */
export function BuildEnemySection(character)
{
    const meta = [character.enemyProfile.tier, character.enemyProfile.size]
        .filter(Boolean)
        .join(separators.comma);
    return SectionCard(secKeys.enemy, TextOf(secKeys.enemy), meta, [
        buildProfileBlock(character),
        buildMovesBlock(character),
        buildWeaknessesBlock(character),
        buildArcaneBlock(character),
    ]);
}
