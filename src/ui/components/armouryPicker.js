// src/ui/components/armouryPicker.js — the Armoury's equip picker, extracted from
// mountEquipment (screens/equipment.js) so it can be built and tested alone.
// While a position is picked: the candidates as an Item / Status / Actions
// table. Behaviour and rendered DOM are unchanged.
import { armourMenuAsset } from '../../model/paintedOutfitArt.js';
import { armamentIconAsset } from '../../model/equipmentArt.js';
import { assetUrl } from '../assetmap.js';
import { equipPickerTableRows, sortEquipPickerRows } from '../../model/equipPickerTable.js';
import { refuses } from './refusal.js';
import { UI_COMPONENTS as UI } from '../models/UiComponentId.js';
import { t } from '../strings.js';
import { el, flavour, pill, button } from '../kit/index.js';

const ARMOR_KIND = 'armor';
const SORT_ASCENDING = 'asc';
const SORT_DESCENDING = 'desc';
const ARIA_SORT_ASCENDING = 'ascending';
const ARIA_SORT_DESCENDING = 'descending';
const ARIA_SORT_NONE = 'none';
const SORT_COLUMNS = {
    name: 'name',
    status: 'status',
};
const ROW_STATUS = {
    noFit: 'nofit',
    elsewhere: 'elsewhere',
};
const NO_FIT_KIND_REASON = 'kind';
const UNEQUIP_KIND = 'unequip';
const DANGER_WEIGHT = 'danger';
const PRIMARY_WEIGHT = 'primary';
const ONLY_COPY_COUNT = 1;
const META_SEPARATOR = ' · ';
const STATE_CLASS_PREFIX = 'is-';
const CLASSES = {
    root: 'equip-picker',
    filter: 'equip-picker-filter',
    hint: 'ep-hint',
    sort: 'equip-picker-sort',
    srOnly: 'sr-only',
    thumb: 'equip-picker-thumb',
    pill: 'equip-picker-pill',
    item: 'equip-picker-item',
    name: 'equip-picker-name',
    meta: 'equip-picker-meta',
    inlineStatus: 'equip-picker-inline-status',
    status: 'equip-picker-status',
    inspect: 'equip-picker-inspect',
    act: 'equip-picker-act',
    actions: 'equip-picker-actions',
    row: 'equip-picker-row',
    table: 'equip-picker-table',
};
const FILTER_SELECTOR = `.${CLASSES.filter}`;
const TEXT_IDS = {
    fitsOnly: 'armoury.picker.fitsOnly',
    showAll: 'armoury.picker.showAll',
    noneFits: 'armoury.picker.noneFits',
    columnItem: 'armoury.picker.col.item',
    columnStatus: 'armoury.picker.col.status',
    columnActions: 'armoury.picker.col.actions',
    reasonKind: 'armoury.picker.reason.kind',
    reasonHand: 'armoury.picker.reason.hand',
    onlyCopy: 'armoury.picker.onlyCopy',
    statusElsewhere: 'armoury.picker.status.elsewhere',
    statusPrefix: 'armoury.picker.status.',
    actPrefix: 'armoury.picker.act.',
    inspect: 'armoury.action.inspect',
    caption: 'armoury.picker.caption',
};
const ROLES = {
    columnHeader: 'columnheader',
    rowGroup: 'rowgroup',
    row: 'row',
    cell: 'cell',
    table: 'table',
};

function sortSelector(key)
{
    return `.${CLASSES.sort}[data-sort="${key}"]`;
}

function nextSort(current, key)
{
    if (current.column !== key)
    {
        return {
            column: key,
            direction: SORT_ASCENDING,
        };
    }
    const direction = current.direction === SORT_ASCENDING
        ? SORT_DESCENDING
        : SORT_ASCENDING;
    return {
        column: key,
        direction,
    };
}

function ariaSort(pickerSort, key)
{
    if (pickerSort.column !== key)
    {
        return ARIA_SORT_NONE;
    }
    return pickerSort.direction === SORT_ASCENDING
        ? ARIA_SORT_ASCENDING
        : ARIA_SORT_DESCENDING;
}

function buildFilter(view)
{
    const filterLabel = view.pickerShowAll
        ? t(TEXT_IDS.fitsOnly)
        : t(TEXT_IDS.showAll);
    const filter = button({
        label: filterLabel,
        className: CLASSES.filter,
        attrs: {
            'aria-pressed': String(view.pickerShowAll),
        },
    });
    filter.addEventListener('click', () =>
    {
        const { setPickerShowAll, getPickerShowAll } = view.pickerContext;
        setPickerShowAll(!getPickerShowAll());
        view.redrawFocus(FILTER_SELECTOR);
    });
    return filter;
}

function buildSortHead(
    view,
    key,
    label,
)
{
    const sortButton = el(
        'button',
        {
            type: 'button',
            class: CLASSES.sort,
            dataset: {
                sort: key,
            },
        },
        [label],
    );
    sortButton.addEventListener('click', () =>
    {
        // A redraw makes a fresh table, so read the current sort at the click.
        const current = view.pickerContext.getPickerSort();
        view.pickerContext.setPickerSort(nextSort(current, key));
        view.redrawFocus(sortSelector(key));
    });
    return el(
        'th',
        {
            role: ROLES.columnHeader,
            'aria-sort': ariaSort(view.pickerSort, key),
        },
        [sortButton],
    );
}

function buildHead(view)
{
    const actionsLabel = el(
        'span',
        { class: CLASSES.srOnly },
        [t(TEXT_IDS.columnActions)],
    );
    const headRow = el(
        'tr',
        { role: ROLES.row },
        [
            buildSortHead(
                view,
                SORT_COLUMNS.name,
                t(TEXT_IDS.columnItem),
            ),
            buildSortHead(
                view,
                SORT_COLUMNS.status,
                t(TEXT_IDS.columnStatus),
            ),
            el(
                'th',
                { role: ROLES.columnHeader },
                [actionsLabel],
            ),
        ],
    );
    return el(
        'thead',
        { role: ROLES.rowGroup },
        [headRow],
    );
}

function positionTokens(view, position)
{
    return {
        slot: view.slotLabel(position.slotId),
        n: position.setIndex + 1,
    };
}

function rowMetaText(view, pickerRow)
{
    const metaBits = [pickerRow.category];
    if (pickerRow.status === ROW_STATUS.noFit)
    {
        const reasonId = pickerRow.reason === NO_FIT_KIND_REASON
            ? TEXT_IDS.reasonKind
            : TEXT_IDS.reasonHand;
        metaBits.push(t(reasonId, { slot: view.selectedSlot.label }));
    }
    const isOnlyCopy = pickerRow.row.count === ONLY_COPY_COUNT;
    if (pickerRow.status === ROW_STATUS.elsewhere && isOnlyCopy)
    {
        metaBits.push(t(TEXT_IDS.onlyCopy, positionTokens(view, pickerRow.elsewhere[0])));
    }
    return metaBits.join(META_SEPARATOR);
}

function rowStatusLabel(view, pickerRow)
{
    if (pickerRow.status === ROW_STATUS.elsewhere)
    {
        return t(TEXT_IDS.statusElsewhere, positionTokens(view, pickerRow.elsewhere[0]));
    }
    return t(`${TEXT_IDS.statusPrefix}${pickerRow.status}`, {});
}

function buildThumb(pickerRow)
{
    return el(
        'img',
        {
            class: CLASSES.thumb,
            src: ThumbSrc(pickerRow.row.item),
            alt: '',
            loading: 'lazy',
            decoding: 'async',
        },
    );
}

// The cell stays a table cell; its flex layout lives on an inner wrapper.
// Phones drop the Status column, so the pill also rides under the name.
function buildItemCell(
    pickerRow,
    metaText,
    statusPill,
)
{
    const thumb = buildThumb(pickerRow);
    const words = el(
        'div',
        {},
        [
            el(
                'strong',
                { class: CLASSES.name },
                [pickerRow.name],
            ),
            el(
                'span',
                { class: CLASSES.meta },
                [metaText],
            ),
            el(
                'span',
                { class: CLASSES.inlineStatus },
                [statusPill()],
            ),
        ],
    );
    const item = el(
        'div',
        { class: CLASSES.item },
        [thumb, words],
    );
    return el(
        'td',
        { role: ROLES.cell },
        [item],
    );
}

function buildInspectButton(view, pickerRow)
{
    const inspect = button({
        label: t(TEXT_IDS.inspect),
        className: CLASSES.inspect,
        attrs: {
            'aria-haspopup': 'dialog',
        },
    });
    inspect.addEventListener('click', () =>
    {
        const {
            item,
            category,
            count,
        } = pickerRow.row;
        const inspection = {
            owned: count,
            opener: inspect,
        };
        view.pickerContext.openItemInspection(
            item,
            category,
            inspection,
        );
    });
    return inspect;
}

function blockAct(act, readReason)
{
    act.disabled = true;
    refuses(act, readReason);
    return act;
}

// The row already names the slot, so its button is the short verb;
// the full destination stays in the accessible name.
function buildActButton(view, parts)
{
    const target = parts.target;
    const weight = target.kind === UNEQUIP_KIND
        ? DANGER_WEIGHT
        : PRIMARY_WEIGHT;
    const act = button({
        label: t(`${TEXT_IDS.actPrefix}${target.kind}`),
        weight,
        className: CLASSES.act,
        attrs: {
            'aria-label': parts.actionLabel,
            title: parts.actionLabel,
        },
    });
    act.dataset.act = target.kind;
    if (!parts.seal.ok)
    {
        return blockAct(act, () => parts.seal.reason);
    }
    if (!parts.transition.ok)
    {
        return blockAct(act, () => parts.transition.reason);
    }
    act.addEventListener('click', () =>
    {
        const { requestEquip } = view.pickerContext;
        requestEquip(
            target.slot.id,
            target.setIndex,
            target.pieceId,
            parts.actionLabel,
        );
    });
    return act;
}

function buildActionsCell(view, pickerRow)
{
    const parts = view.pickerParts.get(pickerRow.key);
    const actions = [buildInspectButton(view, pickerRow)];
    if (pickerRow.fits && parts?.target)
    {
        actions.push(buildActButton(view, parts));
    }
    const actionsCell = el(
        'td',
        { role: ROLES.cell },
        [el(
            'div',
            { class: CLASSES.actions },
            actions,
        )],
    );
    // Buttons are taps, not drag handles: keep the row's pointer capture off them.
    actionsCell.addEventListener('pointerdown', (event) => event.stopPropagation());
    return actionsCell;
}

function buildTableRow(
    pickerRow,
    stateClass,
    cells,
)
{
    return el(
        'tr',
        {
            role: ROLES.row,
            class: `${CLASSES.row} ${stateClass}`,
            dataset: {
                itemId: pickerRow.id,
                rowKey: pickerRow.key,
                status: pickerRow.status,
            },
        },
        cells,
    );
}

function buildPickerRow(view, pickerRow)
{
    const metaText = rowMetaText(view, pickerRow);
    const statusLabel = rowStatusLabel(view, pickerRow);
    const stateClass = `${STATE_CLASS_PREFIX}${pickerRow.status}`;
    const statusPill = () =>
        pill({
            label: statusLabel,
            attrs: {
                class: `${CLASSES.pill} ${stateClass}`,
            },
        });
    const itemCell = buildItemCell(
        pickerRow,
        metaText,
        statusPill,
    );
    const statusCell = el(
        'td',
        { role: ROLES.cell, class: CLASSES.status },
        [statusPill()],
    );
    const actionsCell = buildActionsCell(view, pickerRow);
    const tableRow = buildTableRow(
        pickerRow,
        stateClass,
        [
            itemCell,
            statusCell,
            actionsCell,
        ],
    );
    // Mouse and pen users can still drag a row onto any named position.
    const draggableRow = view.draggableRows.get(pickerRow.key);
    if (draggableRow)
    {
        view.attachInventoryDrag(tableRow, draggableRow);
    }
    return tableRow;
}

function buildTable(view, shownRows)
{
    const head = buildHead(view);
    const body = el('tbody', { role: ROLES.rowGroup });
    for (const pickerRow of shownRows)
    {
        body.append(buildPickerRow(view, pickerRow));
    }
    view.pickerContext.setFooterPrimary(null);
    const captionSlot = `${view.selectedSlot.label}${META_SEPARATOR}${view.picking.setIndex + 1}`;
    const captionText = t(TEXT_IDS.caption, { slot: captionSlot });
    const caption = el(
        'caption',
        { class: CLASSES.srOnly },
        [captionText],
    );
    return el(
        'table',
        { role: ROLES.table, class: CLASSES.table },
        [
            caption,
            head,
            body,
        ],
    );
}

function slotLabelReader(equipment)
{
    return (slotId) => (equipment.slots || []).find((slot) => slot.id === slotId)?.label || slotId;
}

// Read live: the closure's cells change between draws, never within this call.
function createView(
    pickerContext,
    {
        selectedSlot,
        pickerParts,
        draggableRows,
        attachInventoryDrag,
    },
)
{
    const {
        draw,
        wrap,
        eq,
    } = pickerContext;
    return {
        pickerContext,
        selectedSlot,
        pickerParts,
        draggableRows,
        attachInventoryDrag,
        picking: pickerContext.getPicking(),
        pickerSort: pickerContext.getPickerSort(),
        pickerShowAll: pickerContext.getPickerShowAll(),
        // A redraw replaces every control; put keyboard focus back on the one pressed.
        redrawFocus: (selector) =>
        {
            draw();
            wrap.querySelector(selector)?.focus({ preventScroll: true });
        },
        slotLabel: slotLabelReader(eq),
    };
}

function pickerRows(view, allRows)
{
    const rowOptions = {
        setIndex: view.picking.setIndex,
        loadout: view.pickerContext.run.loadout,
    };
    const tableRows = equipPickerTableRows(
        allRows,
        view.selectedSlot,
        rowOptions,
    );
    const sortedRows = sortEquipPickerRows(tableRows, view.pickerSort);
    return view.pickerShowAll
        ? sortedRows
        : sortedRows.filter((pickerRow) => pickerRow.fits);
}

/**
 * A piece's thumbnail. Armaments have a tight icon render; an armour set's
 * "icon" is the set itself — the body in its own palette — because there is no
 * separate object to photograph.
 */
export function ThumbSrc(piece)
{
    return piece.kind === ARMOR_KIND
        ? assetUrl(armourMenuAsset(piece.classId, piece.id))
        : assetUrl(armamentIconAsset(piece));
}

/**
 * @typedef {object} ArmouryPickerContext
 * @property {object} run  The run (`run.loadout` is read at draw time).
 * @property {object} eq  `registries.equipment` (its slots name the destinations).
 * @property {HTMLElement} wrap  The Armoury overlay (a redraw's focus is put back inside it).
 * @property {() => void} draw  Redraws the Armoury.
 * @property {(plan: object|null) => void} setFooterPrimary  Fills the footer's primary slot.
 * @property {Function} openItemInspection  (item, category, inspection) opens an item's card.
 * @property {Function} requestEquip  (slotId, setIndex, pieceId, label) starts an equip.
 * @property {() => {slotId: string, setIndex: number}} getPicking  The position being picked.
 * @property {() => {column: string, direction: string}} getPickerSort  The table's sort.
 * @property {(sort: {column: string, direction: string}) => void} setPickerSort
 * @property {() => boolean} getPickerShowAll  Whether rows that do not fit are listed.
 * @property {(showAll: boolean) => void} setPickerShowAll
 */

/**
 * @param {ArmouryPickerContext} pickerContext
 * @param {{selectedSlot: object, allRows: Array, pickerParts: Map, footerPlans: *,
 *   draggableRows: Map, attachInventoryDrag: Function}} tableParts
 */
export function ArmouryPickerTable(pickerContext, tableParts)
{
    const view = createView(pickerContext, tableParts);
    const shownRows = pickerRows(view, tableParts.allRows);
    const root = el(
        'div',
        {
            class: CLASSES.root,
            dataset: {
                component: UI.armouryEquipPickerTable,
            },
        },
    );
    root.append(buildFilter(view));
    if (!shownRows.length)
    {
        const hint = t(TEXT_IDS.noneFits, { slot: view.selectedSlot.label });
        root.append(flavour(hint, { class: CLASSES.hint }));
        pickerContext.setFooterPrimary(null);
        return root;
    }
    root.append(buildTable(view, shownRows));
    return root;
}
