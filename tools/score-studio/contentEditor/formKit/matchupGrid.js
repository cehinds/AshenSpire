// `matchupGrid`: a stance-by-stance table. A checked cell means the row stance beats the column
// stance; it shows the winner's bonus and an optional loser penalty. Edits go through
// ApplyMatchupCell, so the triangle's stances list and outcomes maps stay the one store.
import {
    ApplyMatchupCell,
    GridStances,
    MatchupPairKey,
    ReadMatchupCell,
} from '../../../../src/model/stanceMatchupGrid.js';
import {
    BONUS_SIDE,
    EFFECT_STACKS,
    OutcomeSideKeys,
    PENALTY_SIDE,
} from '../../../../src/model/stanceTriangle.js';
import {
    Button,
    El,
    Option,
} from '../dom.js';
import { ARIA_LABEL, FieldRenderer } from '../fieldRenderer.js';
import { KitText } from './fieldChecks.js';

const CHECKBOX_TYPE = 'checkbox';
const NUMBER_TYPE = 'number';
const STEP_ANY = 'any';
const CHANGE_EVENT = 'change';
const ARIA_EXPANDED = 'aria-expanded';
const NO_TEXT = '';
const CLASS_SEPARATOR = ' ';
const DATA_PREFIX = 'data-matchup-';
const DATA_BEATS = `${DATA_PREFIX}beats`;
const TITLE_ATTRIBUTE = 'title';
const DATA_PAIR = `${DATA_PREFIX}pair`;
const DATA_LOSER_TOGGLE = `${DATA_PREFIX}loser-toggle`;
const PART_TYPE = 'type';
const PART_AMOUNT = 'amount';
const PART_STATUS = 'status';

function readPath(root, path)
{
    if (!root || !path)
    {
        return root;
    }
    return path.split('.').reduce((node, part) => node?.[part], root);
}

function baseTriangleOf(field, context)
{
    const source = field.defaultFrom;
    if (!source?.file || !context.root)
    {
        return null;
    }
    return readPath(context.root(source.file), source.path);
}

function dataAttribute(side, part)
{
    return `${DATA_PREFIX}${side}-${part}`;
}

function selectControl({ options, value, className, label, attribute, pairKey, onChange })
{
    const control = El(
        'select',
        {
            className,
            attributes: {
                [ARIA_LABEL]: label,
                [attribute]: pairKey,
            },
            on: { [CHANGE_EVENT]: () => onChange(control.value) },
        },
        options.map((item) => Option(item.text, item.value)),
    );
    control.value = value ?? NO_TEXT;
    return control;
}

function amountControl({ value, className, label, attribute, pairKey, onChange })
{
    const control = El('input', {
        className,
        attributes: {
            type: NUMBER_TYPE,
            step: STEP_ANY,
            [ARIA_LABEL]: label,
            [attribute]: pairKey,
        },
        on: { [CHANGE_EVENT]: () => onChange(Number(control.value)) },
    });
    control.value = value ?? NO_TEXT;
    return control;
}

function plainOptions(values)
{
    return values.map((value) => ({
        text: value,
        value,
    }));
}

export class MatchupGridRenderer extends FieldRenderer
{
    constructor(ui, registry)
    {
        super(ui, registry);
        this.expandedLosers = new Set();
    }

    Control(field, value, context)
    {
        const triangle = value && typeof value === 'object'
            ? value
            : {};
        const base = baseTriangleOf(field, context);
        const setup = {
            ...context.kit.matchupGrid,
            triangle,
            base,
            context,
            typeOptions: plainOptions(field.bonusTypes || []),
            statusOptions: [
                {
                    text: KitText(context.kit, context.kit.matchupGrid.text.emptyChoice),
                    value: NO_TEXT,
                },
                ...plainOptions(field.from
                    ? context.options(field.from)
                    : []),
            ],
        };
        const stances = GridStances(triangle, base);
        const table = El('table', { className: setup.classes.table }, [
            this.HeaderRow(stances, setup),
            El('tbody', {}, stances.map((row) => this.BodyRow(row, stances, setup))),
        ]);
        return El('div', { className: setup.classes.wrap }, [table]);
    }

    Word(setup, key, words = {})
    {
        return KitText(setup.context.kit, setup.text[key], words);
    }

    HeaderRow(stances, setup)
    {
        const { classes } = setup;
        const cells = [
            El('th', {
                className: classes.corner,
                text: this.Word(setup, 'corner'),
            }),
            ...stances.map((column) => El('th', {
                className: classes.colHead,
                text: column.name,
            })),
        ];
        return El('thead', {}, [El('tr', {}, cells)]);
    }

    BodyRow(row, stances, setup)
    {
        const cells = [
            El('th', {
                className: setup.classes.rowHead,
                text: row.name,
            }),
            ...stances.map((column) => this.GridCell(row, column, setup)),
        ];
        return El('tr', {}, cells);
    }

    GridCell(row, column, setup)
    {
        const { classes, triangle, base } = setup;
        if (row.id === column.id)
        {
            return El('td', {
                className: classes.diagonal,
                text: this.Word(setup, 'diagonal'),
            });
        }
        const pairKey = MatchupPairKey(row.id, column.id);
        const cell = ReadMatchupCell(triangle, row.id, column.id, base);
        const commit = (patch) =>
        {
            const updated = ApplyMatchupCell(
                triangle,
                row.id,
                column.id,
                {
                    ...cell,
                    ...patch,
                },
                base,
            );
            setup.context.onChange(updated);
            setup.context.refresh();
        };
        const children = [this.BeatsLabel(row, column, pairKey, cell, setup, commit)];
        if (cell.beats)
        {
            children.push(...this.OutcomeBlocks({
                cell,
                pairKey,
                setup,
                commit,
            }));
        }
        const cellClass = cell.beats
            ? [classes.cell, classes.active].join(CLASS_SEPARATOR)
            : classes.cell;
        return El(
            'td',
            {
                className: cellClass,
                attributes: { [DATA_PAIR]: pairKey },
            },
            children,
        );
    }

    OutcomeBlocks(shared)
    {
        return [
            this.SideControls(BONUS_SIDE, shared),
            this.PenaltyBlock(shared),
        ];
    }

    BeatsLabel(row, column, pairKey, cell, setup, commit)
    {
        const label = [
            row.name,
            this.Word(setup, 'beats'),
            column.name,
        ].join(CLASS_SEPARATOR);
        const box = El('input', {
            className: setup.classes.check,
            attributes: {
                type: CHECKBOX_TYPE,
                [ARIA_LABEL]: label,
                [DATA_BEATS]: pairKey,
            },
            on: { [CHANGE_EVENT]: () => commit({ beats: box.checked }) },
        });
        box.checked = Boolean(cell.beats);
        // Checkbox only, full sentence on hover: keeps every stance column inside the inspector.
        return El(
            'label',
            {
                className: setup.classes.beatsLabel,
                attributes: { [TITLE_ATTRIBUTE]: label },
            },
            [box],
        );
    }

    // The type, amount and (for stacks) status controls of one side of a matchup.
    SideControls(side, { cell, pairKey, setup, commit })
    {
        const { classes, typeOptions, statusOptions } = setup;
        const keys = OutcomeSideKeys(side);
        const current = {
            type: cell[keys.type],
            amount: cell[keys.amount],
            status: cell[keys.status],
        };
        const update = (patch) => commit({
            ...(side === PENALTY_SIDE
                ? { hasPenalty: true }
                : {}),
            [keys.type]: patch.type ?? current.type,
            [keys.amount]: patch.amount ?? current.amount,
            [keys.status]: patch.status ?? current.status,
        });
        const parts = [
            selectControl({
                options: typeOptions,
                value: current.type,
                className: classes.select,
                label: this.Word(setup, 'typeLabel'),
                attribute: dataAttribute(side, PART_TYPE),
                pairKey,
                onChange: (type) => update({ type }),
            }),
            amountControl({
                value: current.amount,
                className: classes.amount,
                label: this.Word(setup, 'amountLabel'),
                attribute: dataAttribute(side, PART_AMOUNT),
                pairKey,
                onChange: (amount) => update({ amount }),
            }),
        ];
        if (current.type === EFFECT_STACKS)
        {
            parts.push(selectControl({
                options: statusOptions,
                value: current.status,
                className: classes.select,
                label: this.Word(setup, 'statusLabel'),
                attribute: dataAttribute(side, PART_STATUS),
                pairKey,
                onChange: (status) => update({ status }),
            }));
        }
        return El('div', { className: classes.controls }, parts);
    }

    PenaltyBlock({ cell, pairKey, setup, commit })
    {
        const expanded = cell.hasPenalty || this.expandedLosers.has(pairKey);
        const toggle = Button(
            this.Word(setup, 'loserToggle'),
            setup.classes.loserToggle,
            () => this.TogglePenalty(pairKey, expanded, commit),
        );
        toggle.setAttribute(DATA_LOSER_TOGGLE, pairKey);
        toggle.setAttribute(ARIA_EXPANDED, String(expanded));
        const parts = [toggle];
        if (expanded)
        {
            parts.push(this.SideControls(PENALTY_SIDE, {
                cell,
                pairKey,
                setup,
                commit,
            }));
        }
        return El('div', { className: setup.classes.loserBlock }, parts);
    }

    TogglePenalty(pairKey, wasExpanded, commit)
    {
        if (wasExpanded)
        {
            this.expandedLosers.delete(pairKey);
        }
        else
        {
            this.expandedLosers.add(pairKey);
        }
        commit({ hasPenalty: !wasExpanded });
    }
}
