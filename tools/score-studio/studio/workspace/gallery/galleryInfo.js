// What the Boxes and List views print about a row, as plain text. Pure: a row carries its facts
// (typeText, cls, rarity, costOf(), effectOf()), config/galleryViews.json says which and where.
//
// API
//   CostText(costs)               "3 SP", "2 SP · 1 MP" or "1 MP" for { stamina, mana }; "" for none
//   BoxInfo(row)                  { cost, name, details, effect, tip } for a box's info strip
//   ListColumnsFor(kinds)         the list columns the kinds use, in order
//   ListCellsOf(row, columns)     one { column, text } per column; "" where the row's kind has none
import galleryViews from '../config/galleryViews.json' with { type: 'json' };
import chargedCosts from '../../chargedCosts.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';

const { box, list } = galleryViews;
const BOX_TEXT = 'workspaceGallery.box';
const NEWLINE = '\n';

// An X cost spends the whole pool, so it counts as a cost that is there.
function hasAmount(amount)
{
    return amount === chargedCosts.xCost || Number(amount) > 0;
}

function costKey(stamina, mana)
{
    if (hasAmount(stamina) && hasAmount(mana))
    {
        return 'costBoth';
    }
    return hasAmount(mana) && !hasAmount(stamina)
        ? 'costMana'
        : 'costStamina';
}

/** The SP and MP words for { stamina, mana }, or '' when the row has no cost. */
export function CostText(costs)
{
    if (!costs)
    {
        return '';
    }
    const { stamina, mana } = costs;
    return StudioText(`${BOX_TEXT}.${costKey(stamina, mana)}`, {
        stamina,
        mana,
    });
}

function detailsOf(row)
{
    const separator = StudioText(`${BOX_TEXT}.detailSeparator`);
    return box.detailParts
        .map(part => row[part])
        .filter(Boolean)
        .join(separator);
}

/** The cost, name, muted line, effect line and full tip of a row's box. */
export function BoxInfo(row)
{
    const cost = CostText(row.costOf());
    const details = detailsOf(row);
    const effect = row.effectOf();
    return {
        cost,
        name: row.name,
        details,
        effect,
        tip: [row.name, cost, details, effect].filter(Boolean).join(NEWLINE),
    };
}

/** The list columns the kinds use, in the list's column order. */
export function ListColumnsFor(kinds)
{
    return list.order.filter(column => kinds.some(kind => list.kindColumns[kind].includes(column)));
}

function cellValues(row)
{
    return {
        cost: CostText(row.costOf()),
        name: row.name,
        type: row.typeText,
        class: row.cls,
        rarity: row.rarity,
        effect: row.effectOf(),
    };
}

/** One { column, text } per column; a column the row's kind does not use has no text. */
export function ListCellsOf(row, columns)
{
    const values = cellValues(row);
    const used = list.kindColumns[row.kind];
    return columns.map(column => (
        {
            column,
            text: used.includes(column)
                ? values[column] ?? ''
                : '',
        }
    ));
}
