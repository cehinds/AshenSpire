// The adapter: the selected Studio card as the shapes the mockup's inspector draws. It reads
// the card, the scoring and Studio's own option lists; it never changes them.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    CardKindOf,
    CardSchoolsOf,
    GetCardTarget,
    LiveCardIdFor,
    PickerKindOf,
    ScoreCardEntry,
} from '../../cardModel.js';
import {
    ChargedCardCosts,
    CostRuleLabels,
    CostRuleOf,
    IsPriceFixed,
    IsXCostCard,
} from '../../chargedCosts.js';
import { AvailableCardKinds, CardKindLabel } from '../../stanceTags.js';
import { CardTypeRows } from '../../liveCardTypes.js';
import {
    ActiveCampChoices,
    IsAreaTargetingActive,
    IsTagActiveInStudio,
} from '../../activeTags.js';
import { registries } from '../../studioCore.js';
import { FieldDiffers } from '../../fieldReset.js';
import { ShownWeightEntry } from '../../fieldWeightEdit.js';
import { WeightKey } from '../../weightRows.js';
import fieldMenuData from '../../fieldMenuData.json' with { type: 'json' };
import { gameBalance as balance } from '../../../engineAdapter.js';

const { basics } = inspector;
const FIELD_TEXT = 'workspaceInspector.fields';
const HP_COST_OP = 'loseHp';
const NUMBER_FIELD = 'number';
const [MARTIAL_SCHOOL, MAGIC_SCHOOL, BOTH_SCHOOLS] = basics.schools;
const FIRST_NUMBER = 0;
const COST_RULE_FIELD = 'costRule';
const { weightKinds } = fieldMenuData;
const POWER_RULES = balance.combatRules.power;

const FieldReaders = Object.freeze({
    class: (def) => def.class || basics.defaults.class,
    school: (def) => schoolOf(def),
    type: (def) => PickerKindOf(def),
    rarity: (def) => def.rarity || basics.defaults.rarity,
    target: (def) => GetCardTarget(def),
    spCost: (def, deps) => deps.costsOf(def).stamina,
    mpCost: (def, deps) => deps.costsOf(def).mana,
    hpCost: (def) => hpCostOf(def),
    costRule: (def) => CostRuleOf(def),
    powerDuration: (def) => def[POWER_RULES.durationField] || POWER_RULES.defaultDuration,
});

// A field with a showWhen rule appears only on the cards that rule accepts.
const ShowRules = Object.freeze({
    power: (def) => (def?.tags || []).includes(POWER_RULES.tag),
});

function isShownFor(spec, def)
{
    return !spec.showWhen || ShowRules[spec.showWhen](def);
}

function powerDurationChoices()
{
    return Object.values(POWER_RULES.durations).map((id) => (
        {
            value: id,
            label: POWER_RULES.durationLabels[id],
        }
    ));
}

const WeightKeyReaders = Object.freeze({
    cardKind: (def) => WeightKey(weightKinds.cardKind.group, CardKindOf(def)),
    rarity: (def) => WeightKey(
        weightKinds.rarity.group,
        def.rarity || basics.defaults.rarity,
    ),
    school: (def) => WeightKey(weightKinds.school.group, schoolWeightId(def)),
});

function schoolOf(def)
{
    const { martial, magic } = CardSchoolsOf(def);
    if (martial && magic)
    {
        return BOTH_SCHOOLS;
    }
    return magic
        ? MAGIC_SCHOOL
        : MARTIAL_SCHOOL;
}

function hpCostOf(def)
{
    const hpEffect = (def.effects || []).find((effect) => effect.op === HP_COST_OP);
    return hpEffect?.amount || FIRST_NUMBER;
}

function authoredCosts(def)
{
    return {
        stamina: def.staminaCost ?? def.cost ?? FIRST_NUMBER,
        mana: def.manaCost ?? FIRST_NUMBER,
    };
}

/** The SP and MP a fight charges for the card; an X card shows its authored costs. */
export function ShownCosts(def)
{
    if (IsXCostCard(def))
    {
        return authoredCosts(def);
    }
    return ChargedCardCosts(LiveCardIdFor(def)) ?? authoredCosts(def);
}

function optionsOfSelect(selectId)
{
    const select = typeof document === 'undefined'
        ? null
        : document.getElementById(selectId);
    if (!select)
    {
        return [];
    }
    return [...select.options].map((option) => (
        {
            value: option.value,
            label: option.textContent,
        }
    ));
}

// True when the field's value on the card is not the one the game card has.
function differsFromGame(def, fieldId)
{
    const spec = fieldMenuData.resets[basics.resetIds[fieldId]];
    if (!spec || !registries.cards.has(def.id))
    {
        return false;
    }
    return FieldDiffers(def, registries.cards.get(def.id), spec);
}

/** What the view model reads from outside the card: option lists, the score and the costs. */
export const DefaultDeps = Object.freeze({
    optionsOf: optionsOfSelect,
    scoreOf: (def) => ScoreCardEntry(def),
    costsOf: ShownCosts,
    differsOf: differsFromGame,
    weightEntryOf: ShownWeightEntry,
});

function textOf(path)
{
    return StudioText(`${FIELD_TEXT}.${path}`);
}

function listFromText(group, ids)
{
    return ids.map((id) => (
        {
            value: id,
            label: textOf(`${group}.${id}`),
        }
    ));
}

function schoolChoices(def)
{
    const active = new Set(ActiveCampChoices().map((entry) => entry.id));
    const current = def ? schoolOf(def) : '';
    const allowed = new Set();
    if (active.has('martial'))
    {
        allowed.add(MARTIAL_SCHOOL);
    }
    if (active.has('magic'))
    {
        allowed.add(MAGIC_SCHOOL);
    }
    if (active.has('hybrid'))
    {
        allowed.add(BOTH_SCHOOLS);
    }
    return listFromText('schools', basics.schools)
        .filter((choice) => allowed.has(choice.value) || choice.value === current);
}

function typeChoices(def)
{
    const current = def ? PickerKindOf(def) : '';
    const shown = AvailableCardKinds(CardTypeRows().map((row) => row.id))
        .filter((id) => id === 'skill'
            ? IsTagActiveInStudio('classification.skill')
            : IsTagActiveInStudio(`maneuver:${id}`));
    return CardTypeRows()
        .filter((row) => shown.includes(row.id) || row.id === current)
        .map((row) => (
            {
                value: row.id,
                label: CardKindLabel(row),
            }
        ));
}

function targetChoices(spec, def, deps)
{
    const options = deps.optionsOf(spec.select);
    if (IsAreaTargetingActive())
    {
        return options;
    }
    const current = def ? GetCardTarget(def) : '';
    return options.filter((choice) => choice.value !== 'allEnemies' || choice.value === current);
}

function numberChoices(spec)
{
    return Array.from(
        { length: spec.max - FIRST_NUMBER + 1 },
        (unused, index) => (
            {
                value: FIRST_NUMBER + index,
                label: String(FIRST_NUMBER + index),
            }
        ),
    );
}

function costRuleChoices(def, deps)
{
    const labels = CostRuleLabels(def, deps.costsOf(def));
    return basics.costRules.map((id) => (
        {
            value: id,
            label: labels[id] ?? textOf(`costRules.${id}`),
        }
    ));
}

/** The options a field offers: { value, label } rows, in the order the Studio lists them. */
export function FieldChoices(fieldId, def, deps = DefaultDeps)
{
    const spec = basics.fields.find((field) => field.id === fieldId);
    if (spec.kind === NUMBER_FIELD)
    {
        return numberChoices(spec);
    }
    const builders = {
        school: () => schoolChoices(def),
        type: () => typeChoices(def),
        target: () => targetChoices(spec, def, deps),
        costRule: () => costRuleChoices(def, deps),
        powerDuration: () => powerDurationChoices(),
    };
    return builders[fieldId]?.() ?? deps.optionsOf(spec.select);
}

function labelOfValue(choices, value)
{
    const found = choices.find((choice) => choice.value === String(value));
    return found?.label ?? String(value);
}

/** One card's value of a field: the value Studio holds and the words shown for it. */
export function FieldValue(fieldId, def, deps = DefaultDeps)
{
    const raw = FieldReaders[fieldId](def, deps);
    const spec = basics.fields.find((field) => field.id === fieldId);
    if (spec.kind === NUMBER_FIELD)
    {
        return {
            value: Number(raw),
            text: String(raw),
        };
    }
    return {
        value: String(raw),
        text: labelOfValue(FieldChoices(fieldId, def, deps), raw),
    };
}

function schoolWeightId(def)
{
    const school = schoolOf(def);
    return school === BOTH_SCHOOLS
        ? weightKinds.school.both
        : school;
}

/** The Weights row key a field's chip edits, or undefined when the field carries no weight. */
export function FieldWeightKey(fieldId, def)
{
    const kind = basics.weightKinds[fieldId];
    return kind
        ? WeightKeyReaders[kind](def)
        : basics.weightKeys[fieldId];
}

/** A weight as the chip prints it: +3, -2, ±0, or ×1.5 for a multiplier. */
export function WeightChipText(entry)
{
    const { zeroSign, plusSign, multiplierGlyph } = basics.weightChip;
    if (entry.mult?.value)
    {
        return `${multiplierGlyph}${entry.val}`;
    }
    if (entry.val === FIRST_NUMBER)
    {
        return `${zeroSign}${entry.val}`;
    }
    return entry.val > FIRST_NUMBER
        ? `${plusSign}${entry.val}`
        : String(entry.val);
}

function weightOf(spec, def, deps)
{
    const key = FieldWeightKey(spec.id, def);
    const entry = key && deps.weightEntryOf?.(key);
    return entry
        ? {
            key,
            text: WeightChipText(entry),
        }
        : null;
}

function sourceOf(spec, def, deps)
{
    if (!spec.keys.some((key) => def[key] !== undefined))
    {
        return basics.defaultSource;
    }
    return deps.differsOf?.(def, spec.id)
        ? basics.editedSource
        : basics.ownSource;
}

/** The configured field name, regardless of whether the current card supports it. */
export function CardFieldLabel(id)
{
    return textOf(`${id}.label`);
}

function rowOf(spec, def, deps)
{
    const own = FieldValue(spec.id, def, deps);
    return {
        id: spec.id,
        kind: spec.kind,
        label: CardFieldLabel(spec.id),
        tip: textOf(`${spec.id}.tip`),
        value: own.value,
        text: own.text,
        choices: FieldChoices(spec.id, def, deps),
        allowNumber: spec.kind === NUMBER_FIELD,
        range: spec.kind === NUMBER_FIELD
            ? basics.numberRange
            : null,
        source: sourceOf(spec, def, deps),
        weight: weightOf(spec, def, deps),
        locked: spec.id === COST_RULE_FIELD && IsPriceFixed(def),
    };
}

/** The Card basics rows for the shown field ids, in that order. */
export function BasicsRows(def, shownIds, deps = DefaultDeps)
{
    return shownIds
        .map((id) => basics.fields.find((field) => field.id === id))
        .filter(Boolean)
        .filter((spec) => isShownFor(spec, def))
        .map((spec) => rowOf(spec, def, deps));
}

/** The field ids the + Add menu can still offer. */
export function FreeFieldIds(shownIds, def)
{
    return basics.fields
        .filter((field) => isShownFor(field, def))
        .map((field) => field.id)
        .filter((id) => !shownIds.includes(id));
}

/** The header's and the sections' view of one card: name, CP, class and type words. */
export function CardViewModel(def, deps = DefaultDeps)
{
    if (!def)
    {
        return null;
    }
    const entry = deps.scoreOf(def);
    return {
        id: def.id,
        name: def.name || '',
        cp: entry
            ? Math.round(entry.cp)
            : null,
        className: FieldValue('class', def, deps),
        typeName: FieldValue('type', def, deps),
    };
}
