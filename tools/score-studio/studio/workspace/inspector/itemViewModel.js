// The adapter for equipment: the selected gear item as the shapes the inspector draws (header,
// item basics, traits, score override and breakdown). It reads the item, the scoring and the type
// tables; it never changes them. A row with choices is edited through the action id and
// arguments it names (itemFieldEdits.js); one without is a read-out.
import inspector from '../config/inspector.json' with { type: 'json' };
import editTable from '../../itemEdits.json' with { type: 'json' };
import { GEAR_TYPES } from '../../../../../src/content/gearTypes.js';
import { scoring as shippedScoring } from '../../../../../src/content/generated/scoring.js';
import { RankName } from '../../../../../src/model/combatPower.js';
import { StudioText } from '../../../studioText.js';
import {
    describeItemMod,
    formatModString,
    ITEM_QUICK_TRAITS,
    scoreItemEntry,
    typeModsForEntry,
} from '../../../itemStudio.js';
import { FindGalleryEntity, GalleryKind } from '../../../workingContext.js';
import { state } from '../../studioState.js';
import { FormatScore } from '../../inspectorScore.js';

const { item, basics } = inspector;
const ITEM_TEXT = 'workspaceInspector.item';
const CONVENTION_TRIMMED_TEXT = 'itemsTab.inspectorRows.trimmed';
const LIST_SEPARATOR_TEXT = 'itemsTab.inspectorRows.listSeparator';
const FIRST_NUMBER = 0;
const RELIC = item.kinds.relic;
const WEAPON = item.kinds.weapon;
const FIELD_ACTION = 'field';
const OVERRIDE_ACTION = 'override';
const TRAIT_ACTION = 'traitAmount';
const RARITY_FIELD = 'rarity';
const TYPE_FIELD = 'type';
const POISE_DAMAGE_FIELD = 'poiseDamage';
const RANGE_FIELD = 'range';
const POISE_FIELD = 'poise';
const TRAIT_ID_PREFIX = 'trait:';
const MOD_SEPARATOR = '=';
const CAMEL_BOUNDARY = /([a-z0-9])([A-Z])/g;
const SPLIT_WORDS = '$1 $2';
export const PART_ID_PREFIX = 'part:';
const PartId = Object.freeze({
    cp: 'cp',
    rank: 'rank',
    convention: 'convention',
});

/** What the rows read from outside the item: the roster, the scoring and the type tables. */
export const DefaultItemDeps = Object.freeze({
    itemOf: () => FindGalleryEntity(state, GalleryKind.Items, state.selectedItemKey) ?? null,
    scoreOf: (entry) => scoreItemEntry(entry, state.scoring, state.itemRules),
    weaponTypes: () => GEAR_TYPES.weaponTypes || {},
    armourGroups: () => GEAR_TYPES.armourGroups || {},
    describeMod: (raw) => describeItemMod(raw, state.scoring),
    typeModsOf: typeModsForEntry,
    gearFields: () => state.scoring.items?.gearFields
        || shippedScoring.items?.gearFields
        || {},
    quickTraits: () => ITEM_QUICK_TRAITS,
    overrideOf: (entry) => state.scoring.overrides?.[entry.key] || null,
    maxRank: () => state.scoring.rank?.maxRank ?? FIRST_NUMBER,
    rankNameOf: RankName,
    formatScore: FormatScore,
});

function itemWords(path, tokens)
{
    return StudioText(`${ITEM_TEXT}.${path}`, tokens);
}

function numberChoices(max, current)
{
    const choices = Array.from(
        { length: max + 1 },
        (unused, value) => (
            {
                value,
                label: String(value),
            }
        ),
    );
    return Number.isFinite(current) && !choices.some((choice) => choice.value === current)
        ? [...choices, { value: current, label: String(current) }]
        : choices;
}

function labelOfChoice(choices, value)
{
    return choices.find((choice) => choice.value === value)?.label ?? String(value);
}

function fieldRow(fieldId, textKey, values)
{
    return {
        id: fieldId,
        label: itemWords(`fields.${textKey}`),
        tip: itemWords(`fields.${textKey}Tip`),
        action: FIELD_ACTION,
        args: [fieldId],
        changed: 'fields.changed',
        typeNumber: itemWords('fields.typeNumber'),
        ...values,
    };
}

function listChoices(ids, prefix)
{
    return ids.map((id) => (
        {
            value: id,
            label: StudioText(`${prefix}.${id}`),
        }
    ));
}

function typeChoices(entry, deps)
{
    if (entry.kind === WEAPON)
    {
        return Object.entries(deps.weaponTypes()).map(([id, row]) => (
            {
                value: id,
                label: row.label || id,
                tip: itemWords('fields.typeOption', {
                    label: row.label || id,
                    poise: row.poiseDamage ?? editTable.fallbacks.poiseDamage,
                }),
            }
        ));
    }
    return Object.entries(deps.armourGroups()).map(([id, row]) => (
        {
            value: id,
            label: row.label || id,
        }
    ));
}

function textRow(fieldId, textKey, choices, value, extra = {})
{
    return fieldRow(fieldId, textKey, {
        value,
        choices,
        text: labelOfChoice(choices, value),
        ...extra,
    });
}

function typeRow(entry, deps)
{
    const choices = typeChoices(entry, deps);
    const value = entry.kind === WEAPON
        ? entry.gearType
        : entry.gearGroup;
    return textRow(TYPE_FIELD, item.typeFieldByKind[entry.kind], choices, value);
}

function numberRow(fieldId, current)
{
    const value = current ?? FIRST_NUMBER;
    return fieldRow(fieldId, fieldId, {
        value,
        text: String(value),
        choices: numberChoices(item.numberMax[fieldId], value),
        allowNumber: true,
    });
}

const BasicsBuilders = Object.freeze({
    [RARITY_FIELD]: (entry) => textRow(
        RARITY_FIELD,
        RARITY_FIELD,
        listChoices(item.rarities, item.rarityTextPrefix),
        entry.rarity || basics.defaults.rarity,
    ),
    [TYPE_FIELD]: typeRow,
    [POISE_DAMAGE_FIELD]: (entry) => numberRow(
        POISE_DAMAGE_FIELD,
        entry.poiseDamage ?? editTable.fallbacks.poiseDamage,
    ),
    [RANGE_FIELD]: (entry) => textRow(
        RANGE_FIELD,
        RANGE_FIELD,
        listChoices(item.ranges, item.rangeTextPrefix),
        entry.range || item.ranges[FIRST_NUMBER],
    ),
    [POISE_FIELD]: (entry) => numberRow(
        POISE_FIELD,
        entry.poise ?? editTable.fallbacks.poise,
    ),
});

/** The item's basics rows for its kind: rarity, type or group, poise damage, range, poise. */
export function ItemBasicsRows(entry, deps = DefaultItemDeps)
{
    return item.basicsByKind[entry.kind]
        .map((fieldId) => BasicsBuilders[fieldId](entry, deps));
}

/** The header: the name, the kind, the type row (none for a relic) and the CP with its rank. */
export function ItemHeader(entry, deps = DefaultItemDeps)
{
    const score = deps.scoreOf(entry);
    return {
        name: entry.name || '',
        kind: entry.kind,
        kindText: itemWords(`kinds.${entry.kind}`),
        typeRow: entry.kind === RELIC
            ? null
            : typeRow(entry, deps),
        cp: Math.round(score.cp),
        rankName: deps.rankNameOf(score.rank),
    };
}

// A property id such as ashenGrip reads as words: Ashen grip.
function propertyLabel(prop)
{
    const words = String(prop).replace(CAMEL_BOUNDARY, SPLIT_WORDS).toLowerCase();
    return words.charAt(FIRST_NUMBER).toUpperCase() + words.slice(FIRST_NUMBER + 1);
}

function baseTraitOf(raw, deps)
{
    const info = deps.describeMod(raw);
    return {
        text: itemWords('traits.base', {
            label: info.label,
            amount: deps.formatScore(info.value),
        }),
        tip: itemWords('traits.baseTip'),
        pointsText: deps.formatScore(info.pts),
    };
}

/** The traits the type or group gives (a relic's properties), as read-only chips. */
export function ItemBaseTraits(entry, deps = DefaultItemDeps)
{
    if (entry.kind === RELIC)
    {
        return (entry.props || []).map((prop) => (
            {
                text: itemWords('traits.property', { prop: propertyLabel(prop) }),
                tip: '',
                pointsText: '',
            }
        ));
    }
    return deps.typeModsOf(entry).map((raw) => baseTraitOf(raw, deps));
}

/** The editable traits of the item, one row each; a relic has none. */
export function ItemTraitRows(entry, deps = DefaultItemDeps)
{
    if (entry.kind === RELIC)
    {
        return [];
    }
    return (entry.mods || []).map((raw, index) =>
    {
        const info = deps.describeMod(raw);
        return {
            id: `${TRAIT_ID_PREFIX}${index}`,
            index,
            key: info.key,
            name: info.label,
            nameTip: itemWords('traits.nameTip', { name: info.label }),
            tip: itemWords('traits.amountTip', { name: info.label }),
            value: info.value,
            text: deps.formatScore(info.value),
            choices: numberChoices(item.numberMax.traitAmount, info.value),
            allowNumber: true,
            typeNumber: itemWords('traits.typeNumber'),
            action: TRAIT_ACTION,
            args: [index],
            changed: 'traits.changed',
            pointsText: itemWords('traits.points', { points: deps.formatScore(info.pts) }),
            pointsTip: itemWords('traits.pointsTip'),
        };
    });
}

/** The editable trait row an added mod landed on (the same trait is one row), or undefined. */
export function ItemTraitRowFor(entry, mod, deps = DefaultItemDeps)
{
    const key = String(mod).split(MOD_SEPARATOR)[FIRST_NUMBER];
    return ItemTraitRows(entry, deps).find((row) => row.key === key);
}

/** What + Add offers: the quick traits, then each field the scoring weighs, at the default. */
export function ItemTraitChoices(deps = DefaultItemDeps)
{
    const quick = deps.quickTraits().map((trait) => (
        {
            value: trait.mod,
            label: trait.label,
            tip: trait.mod,
        }
    ));
    const fields = Object.entries(deps.gearFields()).map(([key, field]) => (
        {
            value: formatModString(
                `${editTable.defaultTraitSelector}.${key}`,
                editTable.fallbacks.traitAmount,
            ),
            label: `${field.label || key} (${deps.formatScore(field.weight)})`,
            tip: key,
        }
    ));
    return [...quick, ...fields];
}

function rankChoices(deps)
{
    const named = numberChoices(deps.maxRank()).map((choice) => (
        {
            value: choice.value,
            label: deps.rankNameOf(choice.value),
        }
    ));
    return [{ value: null, label: itemWords('override.auto') }, ...named];
}

function overrideRow(key, values)
{
    return {
        id: key,
        label: itemWords(`override.${key}`),
        tip: itemWords(`override.${key}Tip`),
        typeNumber: itemWords('override.typeNumber'),
        ...values,
        action: OVERRIDE_ACTION,
        args: [key],
        changed: 'override.changed',
    };
}

/** The override switch and, while it is on, the rank and CP it fixes. */
export function ItemOverrideRows(entry, deps = DefaultItemDeps)
{
    const override = deps.overrideOf(entry);
    const onText = itemWords('override.on');
    const offText = itemWords('override.off');
    const switchRow = overrideRow('enabled', {
        text: override
            ? onText
            : offText,
        value: Boolean(override),
        choices: [
            { value: true, label: onText },
            { value: false, label: offText },
        ],
    });
    if (!override)
    {
        return [switchRow];
    }
    const rank = Number.isInteger(override.rank)
        ? override.rank
        : null;
    const cp = Number.isFinite(override.cp)
        ? override.cp
        : null;
    const autoText = itemWords('override.auto');
    return [
        switchRow,
        overrideRow('rank', {
            text: rank === null
                ? autoText
                : deps.rankNameOf(rank),
            value: rank,
            choices: rankChoices(deps),
        }),
        overrideRow('cp', {
            text: cp === null
                ? autoText
                : String(cp),
            value: cp,
            choices: [{ value: null, label: autoText }],
            allowNumber: true,
        }),
    ];
}

function conventionTip(convention)
{
    const dropped = convention.dropped?.length
        ? StudioText(CONVENTION_TRIMMED_TEXT, {
            names: convention.dropped.join(StudioText(LIST_SEPARATOR_TEXT)),
        })
        : '';
    return `${itemWords('parts.conventionTip')}${dropped}`;
}

function roundedPoints(value)
{
    return Math.round(value * item.pointsRounding) / item.pointsRounding;
}

/** The CP, rank and convention name, then each part of the score that is not zero. */
export function ItemPartRows(entry, deps = DefaultItemDeps)
{
    const score = deps.scoreOf(entry);
    const zero = deps.formatScore(FIRST_NUMBER);
    const parts = Object.entries(score.parts || {})
        .map(([key, value]) => [key, roundedPoints(value)])
        .filter(([, value]) => deps.formatScore(value) !== zero)
        .sort(([, first], [, second]) => Math.abs(second) - Math.abs(first));
    return [
        {
            id: PartId.cp,
            label: itemWords('parts.cp'),
            tip: itemWords('parts.cpTip'),
            text: String(Math.round(score.cp)),
        },
        {
            id: PartId.rank,
            label: itemWords('parts.rank'),
            tip: itemWords('parts.rankTip'),
            text: deps.rankNameOf(score.rank),
        },
        {
            id: PartId.convention,
            label: itemWords('parts.convention'),
            tip: conventionTip(score.convention),
            text: score.convention.name,
        },
        ...parts.map(([key, value]) => (
            {
                id: `${PART_ID_PREFIX}${key}`,
                label: key,
                tip: key,
                text: deps.formatScore(value),
            }
        )),
    ];
}
